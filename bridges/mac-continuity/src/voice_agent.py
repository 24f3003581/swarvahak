from __future__ import annotations

import asyncio
import queue
import threading
import time
from typing import Callable, Awaitable

import numpy as np

from .audio_devices import find_device_index, list_audio_devices, temporary_system_audio
from .config import BridgeConfig
from .continuity import dial_via_continuity, hangup_facetime_call
from .gemini_live import GeminiLiveClient
from .tts_fallback import resample_pcm16, synthesize_to_pcm16

try:
    import sounddevice as sd
except Exception:  # pragma: no cover
    sd = None  # type: ignore[assignment]


TranscriptEventFn = Callable[[str, str, str], Awaitable[None]]


class ContinuityVoiceAgent:
    """
    Runs a call through either:
      - simulator mode (local Mac speakers dry-run, never touches SIM)
      - continuity mode (real cellular call through paired iPhone via macOS FaceTime + BlackHole dual-bus)
    And uses either:
      - gemini_live (lowest-latency native speech-to-speech over Google AI Studio free tier)
      - macos_tts (100% offline free macOS `say` voices like Aman / Lekha / Rishi)
    """

    def __init__(self, config: BridgeConfig, on_transcript: TranscriptEventFn) -> None:
        self.config = config
        self.on_transcript = on_transcript
        self._active_gemini: dict[str, GeminiLiveClient] = {}
        self._stop_flags: dict[str, threading.Event] = {}

    def inject_whisper(self, call_id: str, owner_name: str, instruction: str) -> bool:
        client = self._active_gemini.get(call_id)
        if client is None:
            return False
        asyncio.create_task(client.send_whisper(owner_name, instruction))
        return True

    def stop_call(self, call_id: str) -> None:
        ev = self._stop_flags.get(call_id)
        if ev:
            ev.set()
        if self.config.call_mode == "continuity":
            hangup_facetime_call()

    async def run_call(
        self,
        *,
        call_id: str,
        owner_name: str,
        recipient_name: str,
        recipient_phone: str,
        language_code: str,
        script: str,
        instruction: str,
    ) -> str:
        stop_event = threading.Event()
        self._stop_flags[call_id] = stop_event

        use_continuity = self.config.call_mode == "continuity" and bool(recipient_phone.strip())
        devices = list_audio_devices()
        from .audio_devices import phone_tap_binary

        bus_a_in = find_device_index(devices, self.config.ft_output_to_ai_input_device, require_input=True)
        bus_a_out = find_device_index(devices, self.config.ft_output_to_ai_input_device, require_output=True)
        bus_b_out = find_device_index(devices, self.config.ai_output_to_ft_mic_device, require_output=True)
        monitor_out = find_device_index(devices, self.config.monitor_output_device, require_output=True)
        tap_bin = phone_tap_binary()

        # Single-bus Process Tap mode (ONLY BlackHole 2ch needed!) when BlackHole 16ch is absent
        use_process_tap = use_continuity and bus_b_out is None and tap_bin is not None and bus_a_out is not None
        if use_continuity:
            out_idx = bus_b_out if bus_b_out is not None else bus_a_out
            in_idx = None if use_process_tap else bus_a_in
        else:
            out_idx = monitor_out if monitor_out is not None else bus_b_out
            in_idx = None

        switch_enabled = use_continuity and self.config.auto_switch_audio and bus_a_in is not None and bus_b_out is not None

        with temporary_system_audio(
            switch_enabled,
            self.config.ft_output_to_ai_input_device,
            self.config.ai_output_to_ft_mic_device,
        ):
            if use_continuity:
                dial = dial_via_continuity(
                    recipient_phone,
                    auto_click_call_button=self.config.auto_click_facetime_call,
                )
                await self.on_transcript(call_id, "system", dial.note)
                if not dial.ok:
                    return f"Dial failed: {dial.note}"
                await asyncio.sleep(3.5)

            use_gemini = self.config.ai_voice_engine == "gemini_live" and bool(self.config.gemini_api_key)
            if use_gemini:
                result = await self._run_gemini_live_bridge(
                    call_id=call_id,
                    owner_name=owner_name,
                    recipient_name=recipient_name,
                    language_code=language_code,
                    script=script,
                    instruction=instruction,
                    in_idx=in_idx,
                    out_idx=out_idx,
                    stop_event=stop_event,
                    process_tap_bin=tap_bin if use_process_tap else None,
                )
            else:
                result = await self._run_offline_tts(
                    call_id=call_id,
                    language_code=language_code,
                    script=script,
                    out_idx=out_idx,
                )

        self._stop_flags.pop(call_id, None)
        return result

    async def _run_offline_tts(
        self,
        *,
        call_id: str,
        language_code: str,
        script: str,
        out_idx: int | None,
    ) -> str:
        await self.on_transcript(call_id, "assistant", script)
        try:
            pcm24 = synthesize_to_pcm16(script, language_code=language_code, sample_rate=24000)
            if sd is not None and out_idx is not None:
                audio_f32 = pcm24.astype(np.float32) / 32768.0
                await asyncio.to_thread(self._play_blocking, audio_f32, 24000, out_idx)
                return "Delivered message via free offline macOS TTS."
            return "Synthesized script via free offline macOS TTS (no playback device selected)."
        except Exception as exc:
            await self.on_transcript(call_id, "system", f"TTS playback note: {exc}")
            return f"Script logged (TTS error: {exc})"

    @staticmethod
    def _play_blocking(audio_f32: np.ndarray, sample_rate: int, device_index: int) -> None:
        sd.play(audio_f32, samplerate=sample_rate, device=device_index, blocking=True)

    async def _run_gemini_live_bridge(
        self,
        *,
        call_id: str,
        owner_name: str,
        recipient_name: str,
        language_code: str,
        script: str,
        instruction: str,
        in_idx: int | None,
        out_idx: int | None,
        stop_event: threading.Event,
        process_tap_bin: str | None = None,
    ) -> str:
        import subprocess

        play_queue: queue.Queue[np.ndarray] = queue.Queue()
        tap_proc: subprocess.Popen | None = None

        async def handle_audio(pcm24_bytes: bytes) -> None:
            samples = np.frombuffer(pcm24_bytes, dtype=np.int16).copy()
            play_queue.put(samples)

        async def handle_transcript(speaker: str, text: str) -> None:
            await self.on_transcript(call_id, speaker, text)

        system_prompt = (
            f"You are {owner_name}'s warm, concise AI phone assistant speaking with {recipient_name}. "
            f"Speak ONLY in language {language_code}. "
            f"Start immediately by delivering: \"{script}\". "
            f"Goal: {instruction}. Confirm key details clearly and wrap up politely."
        )

        client = GeminiLiveClient(
            api_key=self.config.gemini_api_key,
            model=self.config.gemini_live_model,
            voice_name=self.config.gemini_live_voice,
            system_instruction=system_prompt,
            on_audio=handle_audio,
            on_transcript=handle_transcript,
        )
        self._active_gemini[call_id] = client
        loop = asyncio.get_running_loop()

        try:
            await client.connect(opening_trigger="The call has connected. Deliver the opening message now.")

            def player_worker() -> None:
                if sd is None or out_idx is None:
                    return
                with sd.OutputStream(samplerate=24000, channels=1, dtype="int16", device=out_idx) as stream:
                    while not stop_event.is_set():
                        try:
                            chunk = play_queue.get(timeout=0.1)
                            stream.write(chunk.reshape(-1, 1))
                        except queue.Empty:
                            continue

            def capture_worker() -> None:
                if sd is None or in_idx is None:
                    return
                with sd.InputStream(samplerate=16000, channels=1, dtype="int16", blocksize=1600, device=in_idx) as stream:
                    while not stop_event.is_set():
                        data, _ = stream.read(1600)
                        mono = data[:, 0]
                        pcm16 = resample_pcm16(mono, 16000, 16000)
                        rms = float(np.sqrt(np.mean(pcm16.astype(np.float32) ** 2)))
                        if rms > 120.0:
                            asyncio.run_coroutine_threadsafe(client.send_pcm16(pcm16.tobytes()), loop)

            def process_tap_worker() -> None:
                nonlocal tap_proc
                if not process_tap_bin:
                    return
                tap_proc = subprocess.Popen(
                    [process_tap_bin, "--bundle", "com.apple.mobilephone", "--bundle", "com.apple.FaceTime"],
                    stdout=subprocess.PIPE,
                    stderr=subprocess.PIPE,
                )
                assert tap_proc.stdout is not None
                chunk_bytes = 3200  # 100ms of 16kHz mono int16 PCM
                while not stop_event.is_set():
                    raw = tap_proc.stdout.read(chunk_bytes)
                    if not raw:
                        break
                    pcm16 = np.frombuffer(raw, dtype=np.int16)
                    if pcm16.size > 0:
                        rms = float(np.sqrt(np.mean(pcm16.astype(np.float32) ** 2)))
                        if rms > 120.0:
                            asyncio.run_coroutine_threadsafe(client.send_pcm16(raw), loop)

            threads = [threading.Thread(target=player_worker, daemon=True)]
            if process_tap_bin:
                threads.append(threading.Thread(target=process_tap_worker, daemon=True))
            elif in_idx is not None:
                threads.append(threading.Thread(target=capture_worker, daemon=True))
            for t in threads:
                t.start()

            deadline = time.monotonic() + 180.0
            while not stop_event.is_set() and time.monotonic() < deadline:
                await asyncio.sleep(0.25)

            return "Completed live Gemini voice session."
        finally:
            stop_event.set()
            if tap_proc is not None:
                try:
                    tap_proc.terminate()
                except Exception:
                    pass
            await client.close()
            self._active_gemini.pop(call_id, None)
