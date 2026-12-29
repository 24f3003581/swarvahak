from __future__ import annotations

import re
from dataclasses import dataclass
from enum import Enum


PHONE_RE = re.compile(r"[^\d+]")
CLIP_RE = re.compile(r'\+CLIP:\s*"([^"]+)"')
CIEV_RE = re.compile(r"\+CIEV:\s*(\d+)\s*,\s*(\d+)")


class HFPCallState(str, Enum):
    IDLE = "idle"
    DIALING = "dialing"
    RINGING = "ringing"
    ACTIVE = "active"


def sanitize_dial_number(phone: str) -> str:
    cleaned = PHONE_RE.sub("", phone.strip())
    if cleaned.count("+") > 1:
        cleaned = ("+" if cleaned.startswith("+") else "") + cleaned.replace("+", "")
    elif "+" in cleaned and not cleaned.startswith("+"):
        cleaned = cleaned.replace("+", "")
    digits = cleaned.replace("+", "")
    if len(digits) < 6 or len(digits) > 16:
        raise ValueError(f"Invalid HFP phone number: {phone!r}")
    return cleaned


def cmd_dial(phone: str) -> str:
    return f"ATD{sanitize_dial_number(phone)};\r"


def cmd_answer() -> str:
    return "ATA\r"


def cmd_hangup() -> str:
    return "AT+CHUP\r"


def cmd_enable_caller_id() -> str:
    return "AT+CLIP=1\r"


def cmd_enable_indicators() -> str:
    return "AT+CMER=3,0,0,1\r"


def cmd_supported_features(bitmask: int = 0x00BF) -> str:
    # Advertises EC/NR, 3-way, CLI, voice recognition, volume, enhanced call status, codec negotiation (mSBC)
    return f"AT+BRSF={bitmask}\r"


@dataclass
class HFPStateSnapshot:
    call_state: HFPCallState = HFPCallState.IDLE
    caller_id: str | None = None
    signal_strength: int | None = None
    last_raw: str = ""


class HFPModemStateMachine:
    """
    Lightweight Bluetooth Hands-Free Profile (HFP 1.7/1.8) AT response parser
    tracking call lifecycle from iPhone/Android Audio Gateway notifications.
    """

    def __init__(self, call_indicator_idx: int = 2, callsetup_indicator_idx: int = 3) -> None:
        self.state = HFPStateSnapshot()
        self.call_idx = call_indicator_idx
        self.callsetup_idx = callsetup_indicator_idx

    def feed_line(self, line: str) -> HFPStateSnapshot:
        clean = line.strip()
        if not clean:
            return self.state
        self.state.last_raw = clean

        if clean == "RING":
            self.state.call_state = HFPCallState.RINGING
            return self.state

        clip_match = CLIP_RE.search(clean)
        if clip_match:
            self.state.caller_id = clip_match.group(1)
            return self.state

        ciev_match = CIEV_RE.search(clean)
        if ciev_match:
            ind = int(ciev_match.group(1))
            val = int(ciev_match.group(2))
            if ind == self.call_idx:
                if val == 1:
                    self.state.call_state = HFPCallState.ACTIVE
                elif val == 0 and self.state.call_state == HFPCallState.ACTIVE:
                    self.state.call_state = HFPCallState.IDLE
                    self.state.caller_id = None
            elif ind == self.callsetup_idx:
                if val == 1:
                    self.state.call_state = HFPCallState.RINGING
                elif val in (2, 3):
                    self.state.call_state = HFPCallState.DIALING
                elif val == 0 and self.state.call_state in (HFPCallState.RINGING, HFPCallState.DIALING):
                    self.state.call_state = HFPCallState.IDLE
        return self.state
