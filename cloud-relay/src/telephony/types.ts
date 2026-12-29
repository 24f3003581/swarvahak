import type { ActiveCallSession } from "../types.js";

export interface PlaceCallResult {
  providerCallId: string;
  mode: "simulator" | "twilio" | "plivo";
  status: string;
}

export interface TelephonyProvider {
  readonly kind: "simulator" | "twilio" | "plivo";
  isConfigured(): boolean;
  placeOutboundCall(session: ActiveCallSession, callerIdOverride?: string): Promise<PlaceCallResult>;
  hangupCall(providerCallId: string): Promise<void>;
}

export function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function mapTwilioLanguage(languageCode: string): string {
  if (languageCode === "hi-Latn") return "hi-IN";
  return languageCode || "en-IN";
}
