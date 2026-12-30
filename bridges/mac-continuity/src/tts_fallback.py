from __future__ import annotations

import os
import re
import shutil
import subprocess
import tempfile
import numpy as np


# Preferred free offline macOS voices (verified with `say -v '?'`)
DEFAULT_MACOS_VOICE_MAP: dict[str, list[str]] = {
    "hi-IN": ["Lekha"],
    "hi-Latn": ["Tara", "Samantha", "Aman", "Rishi", "Lekha"],
    "en-IN": ["Tara", "Samantha", "Aman", "Rishi"],
    "en-US": ["Samantha", "Alex"],
    "en-GB": ["Daniel", "Serena", "Samantha"],
    "ta-IN": ["Vani"],
    "es-ES": ["Monica", "Paulina"],
    "fr-FR": ["Thomas", "Amelie"],
    "de-DE": ["Anna"],
}


def normalize_speech_text(text: str, language_code: str = "en-IN") -> str:
    """Keep spoken 'AI' crisp (prevents compact macOS voices from slurring ''s AI' into 'HI')."""
    out = re.sub(r"\b(\d{1,2})\s*pm\b", r"\1 PM", text, flags=re.IGNORECASE)
    out = re.sub(r"\b(\d{1,2})\s*am\b", r"\1 AM", out, flags=re.IGNORECASE)
    if language_code == "hi-IN":
        out = re.sub(r"\bAI\b", "ए आई", out)
    elif language_code == "es-ES":
        out = re.sub(r"\bIA\b", "I. A.", out)
    else:
        out = re.sub(r"'s\s+AI\b", "'s, A. I.", out)
        out = re.sub(r"\bAI\b", "A. I.", out)
    return out


def installed_macos_voices() -> set[str]:
    if shutil.which("say") is None:
        return set()
    proc = subprocess.run(["say", "-v", "?"], capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        return set()
    names: set[str] = set()
    for line in proc.stdout.splitlines():
        parts = line.split()
        if parts:
            names.add(parts[0])
    return names


def pick_macos_voice(language_code: str, available: set[str] | None = None) -> str | None:
    voices = available if available is not None else installed_macos_voices()
    candidates = DEFAULT_MACOS_VOICE_MAP.get(language_code, [])
    if not candidates and language_code.startswith("hi"):
        candidates = DEFAULT_MACOS_VOICE_MAP["hi-IN"]
    elif not candidates and language_code.startswith("en"):
        candidates = DEFAULT_MACOS_VOICE_MAP["en-IN"]
    for name in candidates:
        if name in voices:
            return name
    return None


def resample_pcm16(samples: np.ndarray, from_rate: int, to_rate: int) -> np.ndarray:
    """Pure numpy linear resampler for mono int16 PCM audio."""
    if from_rate == to_rate or samples.size == 0:
        return samples.astype(np.int16, copy=False)
    out_len = max(1, int(round(samples.size * to_rate / from_rate)))
    x_old = np.linspace(0.0, 1.0, num=samples.size, endpoint=False)
    x_new = np.linspace(0.0, 1.0, num=out_len, endpoint=False)
    resampled = np.interp(x_new, x_old, samples.astype(np.float32))
    return np.clip(np.round(resampled), -32768, 32767).astype(np.int16)


def synthesize_to_pcm16(
    text: str,
    language_code: str = "en-IN",
    sample_rate: int = 24000,
    rate_wpm: int = 175,
) -> np.ndarray:
    """
    Renders text using 100% free offline macOS `say` + `ffmpeg` into mono int16 PCM.
    """
    if shutil.which("say") is None or shutil.which("ffmpeg") is None:
        raise RuntimeError("Both macOS 'say' and 'ffmpeg' are required for offline TTS synthesis.")

    voice = pick_macos_voice(language_code)
    with tempfile.TemporaryDirectory(prefix="mitra_tts_") as tmp:
        aiff_path = os.path.join(tmp, "speech.aiff")
        cmd = ["say", "-o", aiff_path, "-r", str(rate_wpm)]
        if voice:
            cmd.extend(["-v", voice])
        cmd.append(normalize_speech_text(text, language_code))
        proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
        if proc.returncode != 0:
            raise RuntimeError(f"macOS say failed: {proc.stderr.strip()}")

        ff = subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-i",
                aiff_path,
                "-f",
                "s16le",
                "-ac",
                "1",
                "-ar",
                str(sample_rate),
                "pipe:1",
            ],
            capture_output=True,
            check=False,
        )
        if ff.returncode != 0:
            raise RuntimeError(f"ffmpeg decode failed: {ff.stderr.decode(errors='ignore')[:240]}")
        return np.frombuffer(ff.stdout, dtype=np.int16).copy()
