import type { RelayConfig } from "../config.js";
import type { ActiveCallSession } from "../types.js";
import { escapeXml, mapTwilioLanguage, type PlaceCallResult, type TelephonyProvider } from "./types.js";

/**
 * Plivo adapter — great alternative for India (+91) compliant telephony.
 */
export class PlivoProvider implements TelephonyProvider {
  readonly kind = "plivo" as const;

  constructor(private readonly config: RelayConfig) {}

  isConfigured(): boolean {
    return Boolean(
      this.config.plivoAuthId &&
      this.config.plivoAuthToken &&
      this.config.plivoFromNumber
    );
  }

  private authHeader(): string {
    return `Basic ${Buffer.from(`${this.config.plivoAuthId}:${this.config.plivoAuthToken}`).toString("base64")}`;
  }

  async placeOutboundCall(session: ActiveCallSession, callerIdOverride?: string): Promise<PlaceCallResult> {
    if (!this.isConfigured()) {
      throw new Error("Plivo credentials (PLIVO_AUTH_ID, PLIVO_AUTH_TOKEN, PLIVO_FROM_NUMBER) not set");
    }
    const from = callerIdOverride?.trim() || this.config.defaultCallerId || this.config.plivoFromNumber;
    const answerUrl = `${this.config.publicBaseUrl}/webhooks/plivo/answer?callId=${encodeURIComponent(session.id)}`;

    const apiUrl = `https://api.plivo.com/v1/Account/${encodeURIComponent(this.config.plivoAuthId)}/Call/`;
    const resp = await fetch(apiUrl, {
      method: "POST",
      headers: {
        Authorization: this.authHeader(),
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        from,
        to: session.recipientPhone,
        answer_url: answerUrl,
        answer_method: "POST"
      })
    });

    const text = await resp.text();
    if (!resp.ok) {
      throw new Error(`Plivo call failed (${resp.status}): ${text.slice(0, 260)}`);
    }
    const json = JSON.parse(text) as { request_uuid: string; message: string };
    return {
      providerCallId: json.request_uuid,
      mode: "plivo",
      status: "initiated"
    };
  }

  async hangupCall(providerCallId: string): Promise<void> {
    if (!this.isConfigured() || !providerCallId) return;
    const apiUrl = `https://api.plivo.com/v1/Account/${encodeURIComponent(this.config.plivoAuthId)}/Call/${encodeURIComponent(providerCallId)}/`;
    await fetch(apiUrl, {
      method: "DELETE",
      headers: { Authorization: this.authHeader() }
    });
  }

  buildAnswerXML(session: ActiveCallSession): string {
    const lang = mapTwilioLanguage(session.languageCode);
    const inputUrl = `${this.config.publicBaseUrl}/webhooks/plivo/input?callId=${encodeURIComponent(session.id)}`;
    return [
      `<?xml version="1.0" encoding="UTF-8"?>`,
      `<Response>`,
      `  <GetInput action="${escapeXml(inputUrl)}" method="POST" inputType="speech" language="${escapeXml(lang)}">`,
      `    <Speak language="${escapeXml(lang)}">${escapeXml(session.script)}</Speak>`,
      `  </GetInput>`,
      `</Response>`
    ].join("\n");
  }
}
