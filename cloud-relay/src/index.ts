import { loadConfig } from "./config.js";
import { createRelayApp } from "./server.js";

const config = loadConfig();
const relay = createRelayApp(config);

relay.start().then((port) => {
  console.log(`Mitra Personal Cloud Relay listening on http://localhost:${port}`);
  console.log(`Telephony provider: ${config.telephonyProvider} | Twilio mode: ${config.twilioCallMode}`);
  console.log(`Gemini API key configured: ${Boolean(config.geminiApiKey)}`);
  console.log(`Auth token required: ${Boolean(config.relayApiKey)}`);
});
