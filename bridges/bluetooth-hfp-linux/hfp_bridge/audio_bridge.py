from __future__ import annotations

import asyncio
import base64
import json
import queue
import threading
import time
from typing import Awaitable, Callable
from urllib.parse import quote

import numpy as np
import websockets

from .config import HFPConfig

try:
    import sounddevice as sd
except Exception:  # pragma: no cover
    sd = None  # type: ignore[assignment]


TranscriptCb = Callable[[str, str], Awaitable[None]]


def resample_pcm16(samples: np.ndarray, from_rate: int, to_rate: int) -> np.ndarray:
    if from_rate == to_rate or samples.size == 0:
        return samples.astype(np.int16, copy=False)
    out_len = max(1, int(round(samples.size * to_rate / from_rate)))
    x_old = np.linspace(0.0, 1.0, num=samples.size, endpoint=False)
    x_new = np.linspace(0.0, 1.0, num=out_len, endpoint=False)
    return np.clip(np.round(np.interp(x_new, x_old, samples.astype(np.float32))), -32768, 32767).astype(np.int16)


def find_bt_device(substring: str, *, require_input: bool = False, require_output: bool = False) -> int | None:
    if sd is None or not substring:
        return None
    target = substring.lower()
    for idx, dev in enumerate(sd.query_devices()):
        if target in str(dev["name"]).lower():
            if require_input and int(dev["max_input_channels"]) <= 0:
                continue
            if require_output and int(dev["max_output_channels"]) <= 0:
                continue
            return idx
    return None


class HFPGeminiAudioBridge:
    """
    Bridges Bluetooth HFP SCO audio (PipeWire/PulseAudio bluez_input / bluez_output,
    8kHz CVSD or 16kHz mSBC) directly into Gemini Live API (16kHz PCM16 in / 24kHz PCM16 out).
    """

    def __init__(self, config: HFPConfig) -> None:
        self.config = config
        self._stop = threading.Event()
        self._ws = None

    def stop(self) -> None:
        self._stop.set()

    async def inject_whisper(self, owner_name: str, instruction: str) -> bool:
        if self._ws is None:
            return False
        payload = {
            "clientContent": {
                "turns": [{
                    "role": "user",
                    "parts": [{"text": f"[PRIVATE WHISPER FROM {owner_name}]: {instruction}"}],
                }],
                "turnComplete": True,
            }
        }
        await self._ws.send(json.dumps(payload))
        return True

    async def run(
        self,
        *,
        owner_name: str,
        recipient_name: str,
        language_code: str,
        script: str,
        instruction: str,
        on_transcript: TranscriptCb,
    ) -> str:
        self._stop.clear()
        if not self.config.gemini_api_key:
            await on_transcript("assistant", script)
            return "Delivered script log (add GEMINI_API_KEY for full-duplex Gemini Live HFP voice)."

        in_idx = find_bt_device(self.config.sco_input_device, require_input=True)
        out_idx = find_bt_device(self.config.sco_output_device, require_output=True)
        sco_rate = self.config.sco_sample_rate

        model = self.config.gemini_live_model
        if not model.startswith("models/"):
            model = f"models/{model}"
        url = (
            "wss://generativelanguage.googleapis.com/ws/"
            "google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent"
            f"?key={quote(self.config.gemini_api_key, safe='')}"
        )

        play_q: queue.Queue[np.ndarray] = queue.Queue()
        ready = asyncio.Event()
        loop = asyncio.get_running_loop()

        self._ws = await websockets.connect(url, max_size=8 * 1024 * 1024)
        await self._ws.send(json.dumps({
            "setup": {
                "model": model,
                "generationConfig": {
                    "responseModalities": ["AUDIO"],
                    "speechConfig": {
                        "voiceConfig": {
                            "prebuiltVoiceConfig": {"voiceName": self.config.gemini_live_voice}
                        }
                    },
                },
                "systemInstruction": {
                    "parts": [{
                        "text": (
                            f"You are {owner_name}'s AI call assistant speaking with {recipient_name} "
                            f"in {language_code}. Immediately say: \"{script}\". Goal: {instruction}."
                        )
                    }]
                },
            }
        }))

        async def recv_loop() -> None:
            async for raw in self._ws:
                msg = json.loads(raw)
                if "setupComplete" in msg:
                    ready.set()
                    await self._ws.send(json.dumps({
                        "clientContent": {
                            "turns": [{"role": "user", "parts": [{"text": "Begin the call now."}]}],
                            "turnComplete": True,
                        }
                    }))
                    continue
                content = msg.get("serverContent") or {}
                for part in (content.get("modelTurn") or {}).get("parts") or []:
                    if part.get("text"):
                        await on_transcript("assistant", str(part["text"]).strip())
                    inline = part.get("inlineData") or {}
                    if "audio/pcm" in str(inline.get("mimeType", "")) and inline.get("data"):
                        pcm24 = np.frombuffer(base64.b64decode(inline["data"]), dtype=np.int16)
                        play_q.put(resample_pcm16(pcm24, 24000, sco_rate))
                if (content.get("outputTranscription") or {}).get("text"):
                    await on_transcript("assistant", str(content["outputTranscription"]["text"]).strip())
                if (content.get("inputTranscription") or {}).get("text"):
                    await on_transcript("recipient", str(content["inputTranscription"]["text"]).strip())

        recv_task = asyncio.create_task(recv_loop())
        await asyncio.wait_for(ready.wait(), timeout=15.0)

        def player() -> None:
            if sd is None or out_idx is None:
                return
            with sd.OutputStream(samplerate=sco_rate, channels=1, dtype="int16", device=out_idx) as s:
                while not self._stop.is_set():
                    try:
                        chunk = play_q.get(timeout=0.1)
                        s.write(chunk.reshape(-1, 1))
                    except queue.Empty:
                        continue

        def capturer() -> None:
            if sd is None or in_idx is None:
                return
            block = max(160, sco_rate // 10)
            with sd.InputStream(samplerate=sco_rate, channels=1, dtype="int16", blocksize=block, device=in_idx) as s:
                while not self._stop.is_set():
                    data, _ = s.read(block)
                    pcm16k = resample_pcm16(data[:, 0], sco_rate, 16000)
                    rms = float(np.sqrt(np.mean(pcm16k.astype(np.float32) ** 2)))
                    if rms > 120.0:
                        payload = json.dumps({
                            "realtimeInput": {
                                "mediaChunks": [{
                                    "mimeType": "audio/pcm;rate=16000",
                                    "data": base64.b64encode(pcm16k.tobytes()).decode("ascii"),
                                }]
                            }
                        })
                        asyncio.run_coroutine_threadsafe(self._ws.send(payload), loop)

        if in_idx is not None:
            threading.Thread(target=capturer, daemon=True).start()
        if out_idx is not None:
            threading.Thread(target=player, daemon=True).start()

        try:
            deadline = time.monotonic() + 180.0
            while not self._stop.is_set() and time.monotonic() < deadline:
                await asyncio.sleep(0.25)
            return "Completed Bluetooth HFP Gemini Live call."
        finally:
            self._stop.set()
            recv_task.cancel()
            if self._ws is not None:
                await self._ws.close()
                self._ws = None
