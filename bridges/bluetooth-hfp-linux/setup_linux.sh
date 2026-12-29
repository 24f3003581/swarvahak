#!/usr/bin/env bash
set -euo pipefail

echo "=== Mitra Personal: Bluetooth HFP Bridge (Linux / Raspberry Pi) ==="
echo "Installs BlueZ + PipeWire + oFono + PortAudio for hands-free iPhone/Android calling."
echo ""

sudo apt-get update
sudo apt-get install -y --no-install-recommends \
  bluez ofono pipewire pipewire-audio wireplumber \
  libportaudio2 portaudio19-dev ffmpeg python3-venv python3-dbus

echo "Enabling Bluetooth and oFono services..."
sudo systemctl enable --now bluetooth
sudo systemctl enable --now ofono

python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip -q
python -m pip install -r requirements.txt -q
python -m pip install dbus-fast -q || echo "Install dbus-fast manually if using oFono async D-Bus."

if [ ! -f .env ]; then
  cp .env.example .env
fi

echo ""
echo "Next steps:"
echo "  1) Run: bluetoothctl"
echo "     power on -> agent on -> default-agent -> scan on -> pair <PHONE_MAC> -> trust <PHONE_MAC> -> connect <PHONE_MAC>"
echo "  2) On iPhone/Android, confirm the Bluetooth pairing prompt and enable 'Phone Audio' / 'Sync Contacts'."
echo "  3) Check modems: busctl tree org.ofono"
echo "  4) Start bridge: source .venv/bin/activate && python -m hfp_bridge.server"
