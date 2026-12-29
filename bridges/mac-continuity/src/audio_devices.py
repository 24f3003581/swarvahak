from __future__ import annotations

import shutil
import subprocess
from contextlib import contextmanager
from dataclasses import dataclass
from typing import Iterator

try:
    import sounddevice as sd
except Exception:  # pragma: no cover - optional when PortAudio missing
    sd = None  # type: ignore[assignment]


@dataclass
class AudioDeviceInfo:
    index: int
    name: str
    max_input_channels: int
    max_output_channels: int
    default_samplerate: float


def list_audio_devices() -> list[AudioDeviceInfo]:
    if sd is None:
        return []
    devices: list[AudioDeviceInfo] = []
    for idx, dev in enumerate(sd.query_devices()):
        devices.append(
            AudioDeviceInfo(
                index=idx,
                name=str(dev["name"]),
                max_input_channels=int(dev["max_input_channels"]),
                max_output_channels=int(dev["max_output_channels"]),
                default_samplerate=float(dev["default_samplerate"]),
            )
        )
    return devices


def find_device_index(
    devices: list[AudioDeviceInfo],
    name_substring: str,
    *,
    require_input: bool = False,
    require_output: bool = False,
) -> int | None:
    target = name_substring.strip().lower()
    if not target:
        return None
    for d in devices:
        if target in d.name.lower():
            if require_input and d.max_input_channels <= 0:
                continue
            if require_output and d.max_output_channels <= 0:
                continue
            return d.index
    return None


def phone_tap_binary() -> str | None:
    from pathlib import Path

    local = Path(__file__).resolve().parent.parent / "native" / "phone-tap"
    return str(local) if local.exists() else None


def preflight_report(
    ft_output_to_ai_input: str = "BlackHole 2ch",
    ai_output_to_ft_mic: str = "BlackHole 16ch",
    monitor_output: str = "MacBook Air Speakers",
) -> dict:
    from pathlib import Path

    devices = list_audio_devices()
    bus_a_in = find_device_index(devices, ft_output_to_ai_input, require_input=True)
    bus_b_out = find_device_index(devices, ai_output_to_ft_mic, require_output=True)
    bus_single_out = find_device_index(devices, ft_output_to_ai_input, require_output=True)
    monitor_out = find_device_index(devices, monitor_output, require_output=True)
    has_switch = shutil.which("SwitchAudioSource") is not None
    has_ffmpeg = shutil.which("ffmpeg") is not None
    has_phone_app = Path("/System/Applications/Phone.app").exists()
    tap_bin = phone_tap_binary()

    dual_bus_ready = bus_a_in is not None and bus_b_out is not None and bus_a_in != bus_b_out
    single_bus_tap_ready = tap_bin is not None and bus_single_out is not None
    warnings: list[str] = []
    if bus_a_in is None:
        warnings.append(f"Missing audio bus '{ft_output_to_ai_input}'. Run: brew install blackhole-2ch")
    if not dual_bus_ready and not single_bus_tap_ready:
        warnings.append(
            f"Build native/phone-tap OR install '{ai_output_to_ft_mic}' for echo-free full-duplex calls."
        )
    if not has_switch:
        warnings.append("Optional: install 'brew install switchaudio-osx' to auto-switch Phone.app mic.")
    if not has_ffmpeg:
        warnings.append("Missing ffmpeg (needed for free macOS TTS -> PCM bridge). Run: brew install ffmpeg")

    return {
        "sounddeviceAvailable": sd is not None,
        "hasPhoneApp": has_phone_app,
        "phoneTapBinary": tap_bin,
        "singleBusProcessTapReady": single_bus_tap_ready,
        "dualBusReady": dual_bus_ready,
        "busA_inputIndex": bus_a_in,
        "busA_outputIndex": bus_single_out,
        "busA_name": ft_output_to_ai_input,
        "busB_outputIndex": bus_b_out,
        "busB_name": ai_output_to_ft_mic,
        "monitorOutputIndex": monitor_out,
        "hasSwitchAudioSource": has_switch,
        "hasFfmpeg": has_ffmpeg,
        "warnings": warnings,
        "devices": [d.__dict__ for d in devices],
    }


def _get_current_switch_device(kind: str) -> str | None:
    if shutil.which("SwitchAudioSource") is None:
        return None
    proc = subprocess.run(
        ["SwitchAudioSource", "-c", "-t", kind],
        capture_output=True,
        text=True,
        check=False,
    )
    return proc.stdout.strip() if proc.returncode == 0 else None


def _set_switch_device(kind: str, device_name: str) -> bool:
    if shutil.which("SwitchAudioSource") is None:
        return False
    proc = subprocess.run(
        ["SwitchAudioSource", "-t", kind, "-s", device_name],
        capture_output=True,
        text=True,
        check=False,
    )
    return proc.returncode == 0


@contextmanager
def temporary_system_audio(
    enabled: bool,
    facetime_output_device: str,
    facetime_input_device: str,
) -> Iterator[bool]:
    """
    Temporarily points macOS default Output -> BlackHole 2ch (so FaceTime caller audio feeds AI input)
    and macOS default Input -> BlackHole 16ch (so AI speech feeds FaceTime mic), then restores on exit.
    """
    if not enabled or shutil.which("SwitchAudioSource") is None:
        yield False
        return

    prev_out = _get_current_switch_device("output")
    prev_in = _get_current_switch_device("input")
    ok_out = _set_switch_device("output", facetime_output_device)
    ok_in = _set_switch_device("input", facetime_input_device)
    try:
        yield (ok_out and ok_in)
    finally:
        if prev_out:
            _set_switch_device("output", prev_out)
        if prev_in:
            _set_switch_device("input", prev_in)


if __name__ == "__main__":
    import json

    print(json.dumps(preflight_report(), indent=2))
