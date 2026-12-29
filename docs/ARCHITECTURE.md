# SwarVahak Architecture & Documentation

**SwarVahak** ("Voice Carrier") is a zero-subscription, bring-your-own-SIM AI call and WhatsApp assistant built with **native SwiftUI (iOS)**, **100% native Kotlin (Android)**, and **two zero-Twilio local bridges**.

## Modes at a Glance

| Mode | Calls Via | Cost | OS Support |
| --- | --- | --- | --- |
| **Standalone Free Mode** | On-device TTS (`AVSpeechSynthesizer` / Android `TextToSpeech`), Call Simulator, local notifications, 1-tap `tel:` & `whatsapp://` | ₹0 | iOS 17–27 & Android 8–16 |
| **Mac Continuity Bridge** (`bridges/mac-continuity/`) | `/System/Applications/Phone.app` + native Swift CoreAudio Process Tap (`phone-tap`) + single `BlackHole 2ch` | ₹0 (uses your SIM + free Gemini Live or offline macOS `say`) | macOS 14.2+ (tested on 27.3.1) |
| **Classic ESP32 HFP Bridge** (`bridges/esp32-hfp/`) | Bluetooth Classic Hands-Free Profile (`esp_hf_client_api.h`) over ~₹400 `ESP32-WROOM-32` / `WROVER` | ₹0 (uses your SIM) | iPhone & Android |
| **Linux / Raspberry Pi HFP** (`bridges/bluetooth-hfp-linux/`) | BlueZ + oFono + PipeWire SCO (`8kHz` CVSD / `16kHz` mSBC) | ₹0 (uses your SIM) | iPhone & Android |
| **Optional Cloud Relay** (`cloud-relay/`) | Baileys QR-linked WhatsApp Away Auto-Reply + pluggable Plivo/Twilio adapter | Free-tier host / trial credits | iOS & Android |

## Critical Hardware Notes
- **ESP32-S3 / C3 / C6 / S2 do NOT support Bluetooth Classic (BR/EDR)** and cannot run HFP. Always buy an original **Classic ESP32 (`ESP32-WROOM-32`, `ESP32-WROVER`, or `ESP32-A1S`)**.
- **Single-driver macOS setup:** `bridges/mac-continuity/native/phone-tap` uses `AudioHardwareCreateProcessTap` to capture `Phone.app`'s output directly, leaving your existing `BlackHole 2ch` exclusively for `Phone.app`'s microphone input.

## Shared Bridge REST API
Every bridge (`mac-continuity`, `bluetooth-hfp-linux`, `cloud-relay`) speaks the same contract so both the SwiftUI and Kotlin apps connect seamlessly:
- `GET /api/health`
- `GET /api/tasks`, `POST /api/tasks`, `DELETE /api/tasks/:id`
- `GET /api/calls`, `POST /api/calls/start`, `POST /api/calls/:id/whisper`, `POST /api/calls/:id/end`
- `GET /api/whatsapp/status`, `PUT /api/whatsapp/away`
- `WS /ws/monitor?token=<RELAY_API_KEY>`
