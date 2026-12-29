from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

import numpy as np
from fastapi.testclient import TestClient

from hfp_bridge.at_modem import (
    HFPCallState,
    HFPModemStateMachine,
    cmd_answer,
    cmd_dial,
    cmd_enable_caller_id,
    cmd_hangup,
    cmd_supported_features,
)
from hfp_bridge.audio_bridge import resample_pcm16
from hfp_bridge.config import HFPConfig
from hfp_bridge.server import create_app


class BluetoothHFPTests(unittest.TestCase):
    def test_at_commands(self) -> None:
        self.assertEqual(cmd_dial("+91 98765-43210"), "ATD+919876543210;\r")
        self.assertEqual(cmd_answer(), "ATA\r")
        self.assertEqual(cmd_hangup(), "AT+CHUP\r")
        self.assertEqual(cmd_enable_caller_id(), "AT+CLIP=1\r")
        self.assertTrue(cmd_supported_features().startswith("AT+BRSF="))
        with self.assertRaises(ValueError):
            cmd_dial("12")

    def test_hfp_state_machine(self) -> None:
        sm = HFPModemStateMachine(call_indicator_idx=2, callsetup_indicator_idx=3)
        self.assertEqual(sm.feed_line("RING").call_state, HFPCallState.RINGING)
        self.assertEqual(sm.feed_line('+CLIP: "+919876543210",145').caller_id, "+919876543210")
        self.assertEqual(sm.feed_line("+CIEV: 2,1").call_state, HFPCallState.ACTIVE)
        snap = sm.feed_line("+CIEV: 2,0")
        self.assertEqual(snap.call_state, HFPCallState.IDLE)
        self.assertIsNone(snap.caller_id)

        self.assertEqual(sm.feed_line("+CIEV: 3,2").call_state, HFPCallState.DIALING)
        self.assertEqual(sm.feed_line("+CIEV: 3,0").call_state, HFPCallState.IDLE)

    def test_pcm_resampler_24k_to_16k_and_8k(self) -> None:
        pcm24 = np.zeros(2400, dtype=np.int16)
        self.assertEqual(resample_pcm16(pcm24, 24000, 16000).size, 1600)
        self.assertEqual(resample_pcm16(pcm24, 24000, 8000).size, 800)

    def test_hfp_server_simulator_flow(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            cfg = HFPConfig(data_dir=Path(tmp), relay_api_key="pi-secret", backend="simulator")
            client = TestClient(create_app(cfg))
            auth = {"Authorization": "Bearer pi-secret"}

            self.assertEqual(client.get("/api/health").json()["telephonyProvider"], "bluetooth_hfp_simulator")
            self.assertEqual(client.get("/api/hfp/status").status_code, 401)
            self.assertTrue(client.get("/api/hfp/status", headers=auth).json()["connected"])

            res = client.post(
                "/api/calls/start",
                headers=auth,
                json={
                    "recipientName": "Rahul",
                    "recipientPhone": "+919876543210",
                    "script": "Hello, I am Ankit Gupta's AI call assistant.",
                },
            )
            self.assertEqual(res.status_code, 201)
            call_id = res.json()["id"]
            self.assertTrue(
                client.post(f"/api/calls/{call_id}/whisper", headers=auth, json={"instruction": "Mention 6pm"}).json()["ok"]
            )
            self.assertEqual(client.post(f"/api/calls/{call_id}/end", headers=auth).status_code, 200)


if __name__ == "__main__":
    unittest.main()
