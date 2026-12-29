# SwarVahak Classic ESP32 Bluetooth HFP Firmware (~₹400 Board)

Turns a standard **Classic ESP32** board into a wireless Bluetooth Hands-Free bridge for **both iPhone 13 & Android** — zero Twilio, zero SIM modifications, shows your real phone number.

> **IMPORTANT:** Buy/use a **Classic ESP32** (`ESP32-WROOM-32`, `ESP32-WROVER`, or `ESP32-A1S`).
> **Do NOT use ESP32-S3, ESP32-C3, ESP32-C6, or ESP32-S2** — those chips lack Bluetooth Classic (BR/EDR) radio hardware and cannot run HFP.

## Build & Flash (ESP-IDF v5.x)
```bash
cd bridges/esp32-hfp
idf.py set-target esp32
idf.py build
idf.py -p /dev/cu.usbserial-* flash monitor
```
*(Or push to GitHub to let `.github/workflows/build-esp32.yml` automatically build the `.bin` files for Chrome ESP Web Tools one-click flashing!)*

## Pair With iPhone 13 or Android
1. Open **Settings → Bluetooth** on your phone.
2. Tap **`SwarVahak Bridge`** and confirm the numeric pairing code.
3. The board emits `{"event":"slc_connected","detail":"ready_to_dial"}` over USB Serial and accepts `DIAL +91...`, `ANSWER`, `HANGUP`, and `STATUS`.
