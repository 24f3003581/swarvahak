from __future__ import annotations

import shutil
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

import numpy as np
from fastapi.testclient import TestClient

from src.audio_devices import AudioDeviceInfo, find_device_index
from src.config import BridgeConfig
from src.continuity import sanitize_phone_number
from src.gemini_live import build_gemini_live_url
from src.server import create_app
from src.tts_fallback import normalize_speech_text, pick_macos_voice, resample_pcm16, synthesize_to_pcm16


class MacContinuityBridgeTests(unittest.TestCase):
    def test_phone_sanitization(self) -> None:
        self.assertEqual(sanitize_phone_number("+91 98765-43210"), "+919876543210")
        self.assertEqual(sanitize_phone_number("9876543210"), "9876543210")
        with self.assertRaises(ValueError):
            sanitize_phone_number("123")

    def test_audio_device_lookup_and_separation(self) -> None:
        devs = [
            AudioDeviceInfo(0, "MacBook Air Speakers", 0, 2, 48000),
            AudioDeviceInfo(1, "BlackHole 2ch", 2, 2, 48000),
            AudioDeviceInfo(2, "BlackHole 16ch", 16, 16, 48000),
        ]
        self.assertEqual(find_device_index(devs, "BlackHole 2ch", require_input=True), 1)
        self.assertEqual(find_device_index(devs, "BlackHole 16ch", require_output=True), 2)
        self.assertIsNone(find_device_index(devs, "MacBook Air Speakers", require_input=True))

    def test_voice_picker_and_resampler(self) -> None:
        available = {"Aman", "Lekha", "Samantha"}
        self.assertEqual(pick_macos_voice("hi-IN", available), "Lekha")
        self.assertEqual(pick_macos_voice("en-IN", available), "Samantha")
        self.assertEqual(pick_macos_voice("en-IN", {"Tara", "Aman", "Samantha"}), "Tara")
        self.assertEqual(pick_macos_voice("en-US", available), "Samantha")
        self.assertEqual(
            normalize_speech_text("Hello! I am Rohan's AI call assistant at 6pm.", "en-IN"),
            "Hello! I am Rohan's, A. I. call assistant at 6 PM.",
        )
        self.assertEqual(normalize_speech_text("मैं रोहन का AI असिस्टेंट हूँ", "hi-IN"), "मैं रोहन का ए आई असिस्टेंट हूँ")

        t = np.linspace(0, 1, 8000, endpoint=False)
        wave = (np.sin(2 * np.pi * 440 * t) * 10000).astype(np.int16)
        up = resample_pcm16(wave, 8000, 16000)
        self.assertEqual(up.size, 16000)
        self.assertEqual(up.dtype, np.int16)

    def test_gemini_live_url_encodes_key(self) -> None:
        url = build_gemini_live_url("AIzaTest Key+1")
        self.assertIn("BidiGenerateContent?key=AIzaTest%20Key%2B1", url)

    @unittest.skipUnless(shutil.which("say") and shutil.which("ffmpeg"), "macOS say + ffmpeg required")
    def test_real_offline_macos_tts_synthesis(self) -> None:
        pcm = synthesize_to_pcm16("Hello, I am Ankit Gupta's AI call assistant.", language_code="en-IN", sample_rate=24000)
        self.assertGreater(pcm.size, 12000)
        self.assertEqual(pcm.dtype, np.int16)

    def test_server_auth_tasks_preflight_and_whisper(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            cfg = BridgeConfig(
                data_dir=Path(tmp),
                relay_api_key="mac-secret",
                call_mode="simulator",
                ai_voice_engine="macos_tts",
            )
            app = create_app(cfg)
            client = TestClient(app)
            auth = {"Authorization": "Bearer mac-secret"}

            h = client.get("/api/health").json()
            self.assertTrue(h["ok"])
            self.assertEqual(h["telephonyProvider"], "mac_continuity_simulator")

            self.assertEqual(client.get("/api/tasks").status_code, 401)
            self.assertEqual(client.get("/api/preflight", headers=auth).status_code, 200)

            due = (datetime.now(timezone.utc) - timedelta(seconds=5)).isoformat()
            created = client.post(
                "/api/tasks",
                headers=auth,
                json={
                    "title": "Starbucks Reminder",
                    "script": "Hello, I am Ankit Gupta's AI call assistant.",
                    "recipients": [{"name": "Rahul", "phone": "+919876543210"}],
                    "languageCode": "en-IN",
                    "channel": "call",
                    "scheduledFor": due,
                },
            )
            self.assertEqual(created.status_code, 201)

            call = client.post(
                "/api/calls/start",
                headers=auth,
                json={
                    "recipientName": "Rahul",
                    "recipientPhone": "+919876543210",
                    "languageCode": "en-IN",
                    "script": "Please join at Starbucks at 6pm.",
                },
            )
            self.assertEqual(call.status_code, 201)
            call_id = call.json()["id"]

            w = client.post(
                f"/api/calls/{call_id}/whisper",
                headers=auth,
                json={"instruction": "Say 6:15pm works too"},
            )
            self.assertEqual(w.status_code, 200)
            self.assertTrue(w.json()["ok"])


if __name__ == "__main__":
    unittest.main()
