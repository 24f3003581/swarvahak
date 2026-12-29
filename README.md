# Mitra Personal (iPhone 13 + Optional Free-Tier Cloud Relay)

Your personal **Mitra-inspired AI Call & WhatsApp Assistant** built specifically for your **iPhone 13** using **native SwiftUI**, **free built-in iOS Text-to-Speech**, **Gemini Live API**, and an **optional free-tier Cloud Relay** (so you do **not** need your Mac running!).

---

## Honest Truth: How Original Mitra (`getmitra.com`) Worked

- **Original Mitra did NOT inject AI audio into a normal cellular SIM call on your iPhone.** Apple's iOS strictly blocks every third-party app (including CallKit apps) from reading or injecting audio into a cellular carrier call.
- Mitra placed/answered calls on **their cloud telephony servers** using Verified Caller ID / conditional call forwarding, charging per minute (`1 credit = 1 min of call`). The "free" part was just their **7-day free trial**.
- Similarly, a **QR-linked personal WhatsApp** session (Baileys / WhatsApp Web protocol) requires a persistent background connection. iOS suspends apps after ~30 seconds, so a pure-iPhone app cannot keep a QR WhatsApp bot awake when locked.

---

## Two Ways to Run This App

### 1. **100% Standalone on iPhone 13 (No Mac, No Server, ₹0 Cost)**
Works right after installing from Xcode:
- **Natural-language Smart Scheduler:** Type or dictate *"Tell tomorrow morning 10am Rahul to come to meeting at 6pm at Starbucks"* (English, Hindi, Hinglish, Tamil, Telugu, Marathi, Bengali, Spanish, French, etc.).
- **Free On-Device TTS (`AVSpeechSynthesizer`):** Speaks your call script in any supported iOS voice with customizable speed/pitch, AND exports shareable audio notes (`.caf`) for WhatsApp.
- **Interactive AI Call Simulator:** Test full calls with live transcript, AI follow-up replies (offline fallback or Gemini Flash free tier), silent **Whisper** instructions, call summary, and 1-tap **WhatsApp Follow-up**.
- **Gemini Live Voice Studio:** Direct real-time voice chat over WebSocket from your iPhone using a free Google AI Studio key (`gemini-live-1`).
- **Contacts Picker & Scheduled Notifications:** Picks one or multiple contacts and fires interactive notifications with **Run AI Assistant**, **Call Now (SIM `tel://`)**, and **Open WhatsApp (`whatsapp://`)** buttons.

### 2. **Optional Free-Tier Cloud Relay (No Mac Running — 24/7 Cloud)**
Deploy the `cloud-relay/` folder once to a free/low-cost cloud container (Render, Fly.io, or Oracle Cloud Always Free) to unlock:
- **Unattended Scheduled Phone Calls:** Twilio (free trial gives ~$15.50 credit) or Plivo adapter, supporting both **Gemini Live Media Streams** (natural full-duplex audio) and **Twilio `<Say>/<Gather>`** fallback.
- **Verified Caller ID:** Pass your own phone number in Settings where supported by your carrier/region.
- **Personal WhatsApp Linked Device (QR Code):** Scan the QR code right inside the **WhatsApp** tab on your iPhone (`@whiskeysockets/baileys`) to send scheduled WhatsApp messages, send post-call follow-ups, and run **Away Auto-Reply** in any language while your iPhone is asleep!

> **Important caveats:**
> - **India (+91) & Twilio:** Twilio cannot provision domestic +91 outbound numbers, and India TRAI/DLT restricts arbitrary CLI spoofing and undeclared automated/AI calls. Always use consented personal contacts and declare AI identity (toggle is ON by default). Plivo/Exotel adapters are included for India-friendly telephony.
> - **WhatsApp QR Link (Baileys):** Uses the unofficial WhatsApp Web protocol. Keep usage low-volume for personal messages/auto-replies; never use it for bulk messaging.

---

## Project Structure

```
mitra-ai-assistant/
├── ios/
│   ├── project.yml                # XcodeGen spec (iOS 17.0+, iPhone 13 ready)
│   ├── MitraPersonal.xcodeproj    # Open directly in Xcode
│   └── MitraPersonal/             # Native SwiftUI app source, assets & Keychain
├── bridges/
│   ├── mac-continuity/            # OPTION 1: $0 iPhone SIM calls via macOS Continuity + BlackHole + Gemini Live / macOS TTS
│   └── bluetooth-hfp-linux/       # OPTION 2: $0 iPhone & Android SIM calls via Linux/Raspberry Pi Bluetooth HFP (BlueZ + oFono)
└── cloud-relay/
    ├── Dockerfile                 # Includes ffmpeg for WhatsApp voice notes
    ├── render.yaml                # 1-click Render Blueprint
    ├── fly.toml                   # Fly.io deployment config
    ├── .env.example
    ├── src/                       # Express + WS + Twilio + Plivo + Gemini Live + Baileys + Scheduler
    └── tests/relay.test.ts        # Unit & integration tests
```

## Zero-Twilio SIM Bridges (Shows Your Real Phone Number, \$0 Telecom Cost)

Both bridges expose the **exact same REST API** (`/api/health`, `/api/tasks`, `/api/calls/start`, `/api/calls/:id/whisper`, `/api/calls/:id/end`) so your **already-installed `Mitra Personal` iPhone 13 app** controls them straight from **Settings → Cloud Relay**.

| Option | Works On | Hardware Needed | Cost | Status |
| --- | --- | --- | --- | --- |
| **Option 1: Mac Continuity Bridge** (`bridges/mac-continuity/`) | iPhone 13 | Your Mac + BlackHole | **₹0** (uses your SIM + free Gemini Live / offline macOS `say` voices like `Aman`/`Lekha`) | Built & tested on this Mac |
| **Option 2: Bluetooth HFP Bridge** (`bridges/bluetooth-hfp-linux/`) | iPhone & Android | Linux laptop / Raspberry Pi | **₹0** (uses your SIM + BlueZ/oFono + PipeWire + Gemini Live) | Built & unit-tested |

### Run Option 1 (Mac Continuity Bridge) Right Now
1. Enable **Settings → Phone → Calls on Other Devices** on your iPhone 13 (same Apple ID & Wi-Fi as your Mac).
2. *(Recommended for zero-echo full-duplex audio)* Install the second virtual bus and audio switcher:
   ```bash
   brew install blackhole-16ch switchaudio-osx
   ```
   *(Your Mac already has `BlackHole 2ch`, `ffmpeg`, and Indian English/Hindi voices `Aman`, `Rishi`, `Tara`, `Lekha`!)*
3. Copy `.env.example` → `.env` in `bridges/mac-continuity/`, set `GEMINI_API_KEY` (optional — offline `macos_tts` works with zero key!), set `CALL_MODE=continuity` when ready for real calls (defaults to safe `simulator` dry-run), and start:
   ```bash
   cd bridges/mac-continuity
   ./setup_mac.sh
   source .venv/bin/activate && python -m src.server
   ```
4. Point **Mitra Personal iPhone app → Settings → Cloud Relay** to `http://<your-mac-ip>:8790`!

> **Mac Continuity heads-up:** Apple's `tel://` handler opens a FaceTime Continuity prompt. Click **Call** once — or grant Accessibility permission to Terminal/Python and set `AUTO_CLICK_FACETIME_CALL=true` to auto-click it. For true two-way audio with zero echo, route FaceTime **Output → BlackHole 2ch** and **Input → BlackHole 16ch** (or set `AUTO_SWITCH_AUDIO=true` once `switchaudio-osx` is installed).

---

## Install on Your iPhone 13 (5 Minutes)

1. Plug your **iPhone 13** into your Mac (or ensure wireless pairing is active).
2. Open `ios/MitraPersonal.xcodeproj` in **Xcode**.
3. Select the **MitraPersonal** target → **Signing & Capabilities** → pick your **Apple ID (Personal Team)**.
4. Select **Ankit’s iPhone** as the run destination and press **▶ Run**.
5. On iPhone: **Settings → General → VPN & Device Management → Trust your developer certificate**.
6. *(Optional)* Get a free API key from **Google AI Studio** and paste it inside the app under **Settings → Gemini AI & Live Voice**.

*(Note: Free Apple ID signing expires every 7 days — just reconnect to Xcode and press Run again to refresh; your saved tasks and Keychain keys stay intact.)*

---

## Deploy the Cloud Relay Free (No Mac Needed)

### Option A: Render (Easiest)
1. Push this repo to a **private** GitHub repository.
2. Go to Render → **New → Blueprint** → select your repo (uses `cloud-relay/render.yaml`).
3. Add environment variables in Render Dashboard:
   - `PUBLIC_BASE_URL` = your Render `https://...onrender.com` URL
   - `GEMINI_API_KEY` = your Google AI Studio free key
   - For real calling: set `TELEPHONY_PROVIDER=twilio`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`
4. Copy the generated `RELAY_API_KEY` and your Render URL into **Mitra Personal iPhone app → Settings → Cloud Relay**.
5. Open the **WhatsApp** tab → tap **Generate Pairing QR** → scan with WhatsApp → **Linked Devices**.

### Option B: Run Tests Locally
```bash
cd cloud-relay
npm install
npm run build
npm test
```

### Option C: Fly.io
```bash
cd cloud-relay
fly launch --copy-config
fly volumes create mitra_data --size 1 --region sin
fly secrets set RELAY_API_KEY="$(openssl rand -hex 24)" GEMINI_API_KEY="your-key"
fly deploy
```
