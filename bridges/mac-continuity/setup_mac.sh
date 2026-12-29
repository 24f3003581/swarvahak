#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

echo "=== Mitra Personal: Mac Continuity Bridge Setup ==="
echo ""

echo "1) Checking installed audio drivers..."
if ls /Library/Audio/Plug-Ins/HAL/ 2>/dev/null | grep -qi "BlackHole2ch"; then
  echo "   [OK] BlackHole 2ch found (FaceTime Output -> AI Input)"
else
  echo "   [MISSING] BlackHole 2ch. Install with: brew install blackhole-2ch"
fi

if ls /Library/Audio/Plug-Ins/HAL/ 2>/dev/null | grep -qi "BlackHole16ch"; then
  echo "   [OK] BlackHole 16ch found (AI Output -> FaceTime Mic)"
else
  echo "   [RECOMMENDED] BlackHole 16ch not installed yet (needed for full-duplex zero-echo calls)."
  echo "                 Run: brew install blackhole-16ch"
fi

if command -v SwitchAudioSource >/dev/null 2>&1; then
  echo "   [OK] SwitchAudioSource found (auto audio switching supported)"
else
  echo "   [OPTIONAL] SwitchAudioSource not found. Install with: brew install switchaudio-osx"
fi

if command -v ffmpeg >/dev/null 2>&1; then
  echo "   [OK] ffmpeg found"
else
  echo "   [MISSING] ffmpeg. Install with: brew install ffmpeg"
fi

echo ""
echo "2) Creating Python virtual environment (.venv)..."
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip -q
python -m pip install -r requirements.txt -q

if [ ! -f .env ]; then
  cp .env.example .env
  echo "   Created .env from .env.example"
fi

echo ""
echo "3) Checking audio devices visible to Python..."
python -m src.audio_devices || true

echo ""
echo "Setup complete! Start the bridge with:"
echo "  source .venv/bin/activate && python -m src.server"
