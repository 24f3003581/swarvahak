# Option 2: Bluetooth HFP Bridge (Linux / Raspberry Pi)

Uses your **iPhone 13 or Android** phone as a wireless Bluetooth headset target — **zero Twilio, zero VoIP fees, shows your real SIM number**.

> **Why Linux / Raspberry Pi?** macOS locks down its Bluetooth Hands-Free Profile (HFP) stack so third-party scripts cannot register custom HFP modems directly on a Mac. On a Mac, use **Option 1 (`bridges/mac-continuity/`)**. On Linux or a Raspberry Pi (even a Pi Zero 2 W / Pi 4 / Ubuntu laptop), **BlueZ + oFono + PipeWire** natively gives you full HFP AT call control (`Dial`, `Answer`, `Hangup`, Caller ID) AND two-way Bluetooth SCO audio (`mSBC` 16kHz wideband or `CVSD` 8kHz).

## Quick Setup (Raspberry Pi OS / Ubuntu)
```bash
cd bridges/bluetooth-hfp-linux
chmod +x setup_linux.sh
./setup_linux.sh
```

## Pair Your iPhone 13 or Android
```bash
bluetoothctl
power on
agent on
default-agent
scan on
pair AA:BB:CC:DD:EE:FF
trust AA:BB:CC:DD:EE:FF
connect AA:BB:CC:DD:EE:FF
```
Then confirm the prompt on your phone, and verify oFono sees it:
```bash
busctl tree org.ofono
```

## Start & Connect to Your Mitra Personal iPhone App
```bash
source .venv/bin/activate
export GEMINI_API_KEY="AIza..."
export HFP_BACKEND=ofono
python -m hfp_bridge.server
```
Paste `http://<raspberry-pi-ip>:8791` and your `RELAY_API_KEY` into **Mitra Personal iPhone app → Settings → Cloud Relay**.
To run 24/7 headless on boot, install `systemd/mitra-hfp.service`.
