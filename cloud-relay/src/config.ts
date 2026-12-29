import "dotenv/config";
import path from "node:path";

export type TelephonyProviderKind = "simulator" | "twilio" | "plivo";
export type TwilioCallMode = "say_gather" | "gemini_live";

export interface RelayConfig {
  port: number;
  publicBaseUrl: string;
  relayApiKey: string;
  dataDir: string;
  ownerName: string;
  defaultCallerId: string;
  geminiApiKey: string;
  geminiModel: string;
  geminiLiveModel: string;
  geminiLiveVoice: string;
  telephonyProvider: TelephonyProviderKind;
  twilioCallMode: TwilioCallMode;
  twilioAccountSid: string;
  twilioAuthToken: string;
  twilioFromNumber: string;
  plivoAuthId: string;
  plivoAuthToken: string;
  plivoFromNumber: string;
  whatsappAutoInit: boolean;
  whatsappRateLimitPerMin: number;
}

export function loadConfig(overrides: Partial<RelayConfig> = {}): RelayConfig {
  const providerRaw = (process.env.TELEPHONY_PROVIDER ?? "simulator").toLowerCase();
  const provider: TelephonyProviderKind =
    providerRaw === "twilio" || providerRaw === "plivo" ? providerRaw : "simulator";

  const modeRaw = (process.env.TWILIO_CALL_MODE ?? "gemini_live").toLowerCase();
  const callMode: TwilioCallMode = modeRaw === "say_gather" ? "say_gather" : "gemini_live";

  const base: RelayConfig = {
    port: Number(process.env.PORT ?? 8787),
    publicBaseUrl: (process.env.PUBLIC_BASE_URL ?? "http://localhost:8787").replace(/\/+$/, ""),
    relayApiKey: (process.env.RELAY_API_KEY ?? "").trim(),
    dataDir: path.resolve(process.env.DATA_DIR ?? "./data"),
    ownerName: process.env.OWNER_NAME ?? "Ankit Gupta",
    defaultCallerId: (process.env.DEFAULT_CALLER_ID ?? "").trim(),
    geminiApiKey: (process.env.GEMINI_API_KEY ?? "").trim(),
    geminiModel: (process.env.GEMINI_MODEL ?? "gemini-2.5-flash").trim(),
    geminiLiveModel: (process.env.GEMINI_LIVE_MODEL ?? "gemini-live-1").trim(),
    geminiLiveVoice: (process.env.GEMINI_LIVE_VOICE ?? "Aoede").trim(),
    telephonyProvider: provider,
    twilioCallMode: callMode,
    twilioAccountSid: (process.env.TWILIO_ACCOUNT_SID ?? "").trim(),
    twilioAuthToken: (process.env.TWILIO_AUTH_TOKEN ?? "").trim(),
    twilioFromNumber: (process.env.TWILIO_FROM_NUMBER ?? "").trim(),
    plivoAuthId: (process.env.PLIVO_AUTH_ID ?? "").trim(),
    plivoAuthToken: (process.env.PLIVO_AUTH_TOKEN ?? "").trim(),
    plivoFromNumber: (process.env.PLIVO_FROM_NUMBER ?? "").trim(),
    whatsappAutoInit: process.env.WHATSAPP_AUTO_INIT === "true",
    whatsappRateLimitPerMin: Math.max(1, Number(process.env.WHATSAPP_RATE_LIMIT_PER_MIN ?? 10))
  };

  return { ...base, ...overrides };
}
