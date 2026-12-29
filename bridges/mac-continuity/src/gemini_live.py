from __future__ import annotations

import asyncio
import base64
import json
from typing import Callable, Awaitable
from urllib.parse import quote

import websockets


TranscriptCallback = Callable[[str, str], Awaitable[None]]
AudioCallback = Callable[[bytes], Awaitable[None]]


def build_gemini_live_url(api_key: str) -> str:
    return (
        "wss://generativelanguage.googleapis.com/ws/"
        "google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent"
        f"?key={quote(api_key.strip(), safe='')}"
    )


class GeminiLiveClient:
    """
    Async Gemini Live API client (BidiGenerateContent):
      - Send mono 16-bit PCM @ 16kHz via send_pcm16()
      - Receive mono 16-bit PCM @ 24kHz via on_audio callback
      - Supports mid-call silent Whisper injection via send_whisper()
    """

    def __init__(
        self,
        *,
        api_key: str,
        model: str = "gemini-live-1",
        voice_name: str = "Aoede",
        system_instruction: str,
        on_audio: AudioCallback,
        on_transcript: TranscriptCallback,
    ) -> None:
        self.api_key = api_key.strip()
        self.model = model if model.startswith("models/") else f"models/{model}"
        self.voice_name = voice_name or "Aoede"
        self.system_instruction = system_instruction
        self.on_audio = on_audio
        self.on_transcript = on_transcript
        self._ws = None
        self._ready = asyncio.Event()
        self._closed = False

    async def connect(self, opening_trigger: str | None = None) -> None:
        if not self.api_key:
            raise ValueError("GEMINI_API_KEY is required for Gemini Live mode.")
        url = build_gemini_live_url(self.api_key)
        self._ws = await websockets.connect(url, max_size=8 * 1024 * 1024)

        setup = {
            "setup": {
                "model": self.model,
                "generationConfig": {
                    "responseModalities": ["AUDIO"],
                    "speechConfig": {
                        "voiceConfig": {
                            "prebuiltVoiceConfig": {"voiceName": self.voice_name}
                        }
                    },
                },
                "systemInstruction": {"parts": [{"text": self.system_instruction}]},
            }
        }
        await self._ws.send(json.dumps(setup))
        self._recv_task = asyncio.create_task(self._receive_loop(opening_trigger))
        await asyncio.wait_for(self._ready.wait(), timeout=15.0)

    async def _receive_loop(self, opening_trigger: str | None) -> None:
        assert self._ws is not None
        try:
            async for raw in self._ws:
                msg = json.loads(raw)
                if "setupComplete" in msg:
                    self._ready.set()
                    if opening_trigger:
                        await self.send_text_turn(opening_trigger)
                    continue

                content = msg.get("serverContent")
                if not isinstance(content, dict):
                    continue

                model_turn = content.get("modelTurn") or {}
                for part in model_turn.get("parts") or []:
                    text = part.get("text")
                    if isinstance(text, str) and text.strip():
                        await self.on_transcript("assistant", text.strip())
                    inline = part.get("inlineData") or {}
                    mime = str(inline.get("mimeType", ""))
                    b64 = inline.get("data")
                    if "audio/pcm" in mime and b64:
                        await self.on_audio(base64.b64decode(b64))

                out_tr = content.get("outputTranscription") or {}
                if out_tr.get("text"):
                    await self.on_transcript("assistant", str(out_tr["text"]).strip())

                in_tr = content.get("inputTranscription") or {}
                if in_tr.get("text"):
                    await self.on_transcript("recipient", str(in_tr["text"]).strip())
        except Exception:
            pass
        finally:
            self._ready.set()

    async def send_pcm16(self, pcm16k_bytes: bytes) -> None:
        if self._ws is None or self._closed or not self._ready.is_set():
            return
        payload = {
            "realtimeInput": {
                "mediaChunks": [
                    {
                        "mimeType": "audio/pcm;rate=16000",
                        "data": base64.b64encode(pcm16k_bytes).decode("ascii"),
                    }
                ]
            }
        }
        await self._ws.send(json.dumps(payload))

    async def send_text_turn(self, text: str) -> None:
        if self._ws is None or self._closed:
            return
        payload = {
            "clientContent": {
                "turns": [{"role": "user", "parts": [{"text": text}]}],
                "turnComplete": True,
            }
        }
        await self._ws.send(json.dumps(payload))

    async def send_whisper(self, owner_name: str, instruction: str) -> None:
        note = (
            f"[PRIVATE WHISPER FROM {owner_name} — incorporate naturally without saying it is a whisper]: "
            f"{instruction}"
        )
        await self.send_text_turn(note)

    async def close(self) -> None:
        self._closed = True
        if self._ws is not None:
            try:
                await self._ws.close()
            except Exception:
                pass
            self._ws = None
