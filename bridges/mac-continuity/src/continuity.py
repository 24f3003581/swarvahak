from __future__ import annotations

import re
import subprocess
import time
from dataclasses import dataclass


PHONE_SANITIZE_RE = re.compile(r"[^\d+]")


def sanitize_phone_number(raw: str) -> str:
    cleaned = PHONE_SANITIZE_RE.sub("", raw.strip())
    if cleaned.count("+") > 1:
        cleaned = ("+" if cleaned.startswith("+") else "") + cleaned.replace("+", "")
    elif "+" in cleaned and not cleaned.startswith("+"):
        cleaned = cleaned.replace("+", "")
    digits = cleaned.replace("+", "")
    if len(digits) < 6 or len(digits) > 16:
        raise ValueError(f"Invalid phone number: {raw!r}")
    return cleaned


@dataclass
class DialResult:
    ok: bool
    mode: str
    sanitized_phone: str
    tel_url: str
    auto_clicked: bool
    note: str


def dial_via_continuity(
    phone: str,
    *,
    auto_click_call_button: bool = False,
) -> DialResult:
    """
    Initiates a normal cellular call through your paired iPhone using macOS Continuity:
    prefers /System/Applications/Phone.app (macOS 26/27+) and falls back to FaceTime.app.
    """
    import os

    clean = sanitize_phone_number(phone)
    tel_url = f"tel://{clean}"
    has_phone_app = os.path.exists("/System/Applications/Phone.app")

    if has_phone_app:
        subprocess.run(["open", "-a", "/System/Applications/Phone.app", tel_url], capture_output=True, text=True, check=False)
        proc = subprocess.CompletedProcess(args=["open", tel_url], returncode=0, stdout="", stderr="")
    else:
        proc = subprocess.run(["open", tel_url], capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        return DialResult(
            ok=False,
            mode="continuity",
            sanitized_phone=clean,
            tel_url=tel_url,
            auto_clicked=False,
            note=f"Failed to open {tel_url}: {proc.stderr.strip()}",
        )

    clicked = False
    if auto_click_call_button:
        time.sleep(1.0)
        clicked = _try_click_call_button("Phone" if has_phone_app else "FaceTime")

    target_app = "Phone.app" if has_phone_app else "FaceTime"
    note = (
        f"Continuity call placed via {target_app} (auto-clicked Call)."
        if clicked
        else f"Opened Continuity prompt in {target_app} — click 'Call' once if macOS asks (or enable AUTO_CLICK_FACETIME_CALL=true with Accessibility access)."
    )
    return DialResult(
        ok=True,
        mode="continuity",
        sanitized_phone=clean,
        tel_url=tel_url,
        auto_clicked=clicked,
        note=note,
    )


def _try_click_call_button(app_name: str = "Phone") -> bool:
    script = f'''
    tell application "System Events"
        repeat with procName in {{"{app_name}", "FaceTime"}}
            if exists process procName then
                tell process procName
                    repeat with w in windows
                        try
                            click (first button of w whose name is "Call")
                            return "clicked"
                        end try
                    end repeat
                end tell
            end if
        end repeat
    end tell
    return "not_found"
    '''
    proc = subprocess.run(["osascript", "-e", script], capture_output=True, text=True, check=False)
    return proc.returncode == 0 and "clicked" in proc.stdout


def hangup_facetime_call() -> bool:
    """Best-effort hangup by clicking End/Hang Up in Phone.app or FaceTime.app."""
    script = '''
    tell application "System Events"
        repeat with procName in {"Phone", "FaceTime"}
            if exists process procName then
                tell process procName
                    repeat with w in windows
                        try
                            click (first button of w whose name contains "End" or name contains "Leave")
                            return "ended"
                        end try
                    end repeat
                end tell
            end if
        end repeat
    end tell
    return "not_found"
    '''
    proc = subprocess.run(["osascript", "-e", script], capture_output=True, text=True, check=False)
    return proc.returncode == 0 and "ended" in proc.stdout
