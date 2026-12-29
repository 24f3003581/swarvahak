from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path
from dotenv import load_dotenv

load_dotenv()


@dataclass
class HFPConfig:
    host: str = "0.0.0.0"
    port: int = 8791
    relay_api_key: str = ""
    data_dir: Path = field(default_factory=lambda: Path("./data").resolve())
    owner_name: str = "Ankit Gupta"

    backend: str = "simulator"  # "simulator" | "ofono"
    bluetooth_phone_mac: str = ""
    sco_input_device: str = "bluez_input"
    sco_output_device: str = "bluez_output"
    sco_sample_rate: int = 16000  # 16000 for mSBC wideband, 8000 for CVSD narrowband

    gemini_api_key: str = ""
    gemini_live_model: str = "gemini-live-1"
    gemini_live_voice: str = "Aoede"

    @classmethod
    def from_env(cls, **overrides) -> "HFPConfig":
        cfg = cls(
            host=os.getenv("HFP_HOST", "0.0.0.0"),
            port=int(os.getenv("HFP_PORT", "8791")),
            relay_api_key=os.getenv("RELAY_API_KEY", "").strip(),
            data_dir=Path(os.getenv("DATA_DIR", "./data")).resolve(),
            owner_name=os.getenv("OWNER_NAME", "Ankit Gupta").strip(),
            backend=os.getenv("HFP_BACKEND", "simulator").strip().lower(),
            bluetooth_phone_mac=os.getenv("BLUETOOTH_PHONE_MAC", "").strip().upper(),
            sco_input_device=os.getenv("HFP_SCO_INPUT_DEVICE", "bluez_input").strip(),
            sco_output_device=os.getenv("HFP_SCO_OUTPUT_DEVICE", "bluez_output").strip(),
            sco_sample_rate=int(os.getenv("HFP_SCO_SAMPLE_RATE", "16000")),
            gemini_api_key=os.getenv("GEMINI_API_KEY", "").strip(),
            gemini_live_model=os.getenv("GEMINI_LIVE_MODEL", "gemini-live-1").strip(),
            gemini_live_voice=os.getenv("GEMINI_LIVE_VOICE", "Aoede").strip(),
        )
        for k, v in overrides.items():
            setattr(cfg, k, v)
        return cfg
