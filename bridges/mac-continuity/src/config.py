from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path
from dotenv import load_dotenv

load_dotenv()


@dataclass
class BridgeConfig:
    host: str = "0.0.0.0"
    port: int = 8790
    relay_api_key: str = ""
    data_dir: Path = field(default_factory=lambda: Path("./data").resolve())
    owner_name: str = "Ankit Gupta"

    # Audio devices
    ft_output_to_ai_input_device: str = "BlackHole 2ch"
    ai_output_to_ft_mic_device: str = "BlackHole 16ch"
    monitor_output_device: str = "MacBook Air Speakers"

    # Call control
    call_mode: str = "simulator"  # "simulator" | "continuity"
    auto_click_facetime_call: bool = False
    auto_switch_audio: bool = False

    # AI stack
    ai_voice_engine: str = "macos_tts"  # "gemini_live" | "macos_tts"
    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"
    gemini_live_model: str = "gemini-live-1"
    gemini_live_voice: str = "Aoede"

    # Optional WhatsApp Baileys pass-through
    whatsapp_relay_url: str = ""
    whatsapp_relay_token: str = ""

    @classmethod
    def from_env(cls, **overrides) -> "BridgeConfig":
        cfg = cls(
            host=os.getenv("BRIDGE_HOST", "0.0.0.0"),
            port=int(os.getenv("BRIDGE_PORT", "8790")),
            relay_api_key=os.getenv("RELAY_API_KEY", "").strip(),
            data_dir=Path(os.getenv("DATA_DIR", "./data")).resolve(),
            owner_name=os.getenv("OWNER_NAME", "Ankit Gupta").strip(),
            ft_output_to_ai_input_device=os.getenv("FT_OUTPUT_TO_AI_INPUT_DEVICE", "BlackHole 2ch").strip(),
            ai_output_to_ft_mic_device=os.getenv("AI_OUTPUT_TO_FT_MIC_DEVICE", "BlackHole 16ch").strip(),
            monitor_output_device=os.getenv("MONITOR_OUTPUT_DEVICE", "MacBook Air Speakers").strip(),
            call_mode=os.getenv("CALL_MODE", "simulator").strip().lower(),
            auto_click_facetime_call=os.getenv("AUTO_CLICK_FACETIME_CALL", "false").lower() == "true",
            auto_switch_audio=os.getenv("AUTO_SWITCH_AUDIO", "false").lower() == "true",
            ai_voice_engine=os.getenv("AI_VOICE_ENGINE", "macos_tts").strip().lower(),
            gemini_api_key=os.getenv("GEMINI_API_KEY", "").strip(),
            gemini_model=os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip(),
            gemini_live_model=os.getenv("GEMINI_LIVE_MODEL", "gemini-live-1").strip(),
            gemini_live_voice=os.getenv("GEMINI_LIVE_VOICE", "Aoede").strip(),
            whatsapp_relay_url=os.getenv("WHATSAPP_RELAY_URL", "").rstrip("/"),
            whatsapp_relay_token=os.getenv("WHATSAPP_RELAY_TOKEN", "").strip(),
        )
        for k, v in overrides.items():
            setattr(cfg, k, v)
        return cfg
