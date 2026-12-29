# Privacy Policy — SwarVahak

_Last updated: December 29, 2026_

SwarVahak is a **local-first, bring-your-own-key** AI call and WhatsApp assistant. We do not operate a central advertising backend, do not sell personal data, and do not track you across apps.

## 1. Data Stored on Your Device
- Scheduled tasks, scripts, contact selections, call transcripts, summaries, and WhatsApp activity logs are stored locally on your iPhone, Android device, or self-hosted bridge folder (`data/`).
- API keys (Google Gemini API key, bridge Bearer tokens) are encrypted using **Apple Keychain** (iOS) or **Android Keystore AES-GCM** (Android).

## 2. Third-Party Services You Choose to Connect
When you voluntarily configure optional services, data is sent directly from your device/bridge to those providers under their own privacy policies:
- **Google Gemini API / Gemini Live API** (Google AI Studio) for natural-language parsing, speech-to-speech calling, and summaries.
- **Self-Hosted Bridges** (your own Mac, Linux/Raspberry Pi, or Classic ESP32 hardware) under your exclusive physical control.
- **Optional Cloud Telephony (Plivo / Twilio)** if you choose to enable cloud calling.
- **WhatsApp** via official deep links (`whatsapp://` / `wa.me`) or your self-hosted Baileys linked session.

## 3. Permissions We Request & Why
- **Contacts:** Pick recipients locally; your full address book is never uploaded.
- **Microphone & Speech Recognition:** Voice dictation, simulated call replies, and Gemini Live voice chat.
- **Phone / Telecom / Bluetooth (Android & ESP32):** Dialing, call-state monitoring, and HFP audio routing when enabled.
- **Notifications / Alarms:** Local reminders for scheduled calls and WhatsApp messages.
- **Screen & System Audio Recording (macOS Continuity Bridge only):** Required by Apple for `AudioHardwareCreateProcessTap` to capture `/System/Applications/Phone.app` output locally.

## 4. India DPDP Act 2023 & Recording Consent
Under India's Digital Personal Data Protection (DPDP) Act 2023 and applicable laws worldwide, **you are responsible** for giving notice and obtaining consent from recipients before recording, transcribing, or sending their voice/messages to third-party AI APIs.

## 5. Data Deletion & Contact
Delete local app data anytime by uninstalling the app or removing the `data/` directory on your bridge. For privacy questions, contact the project maintainer via the SwarVahak website or repository.
