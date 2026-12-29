import type { RelayConfig } from "../config.js";
import type { ActiveCallSession } from "../types.js";
import { escapeXml, mapTwilioLanguage, type PlaceCallResult, type TelephonyProvider } from "./types.js";

export class TwilioProvider implements TelephonyProvider {
  readonly kind = "twilio" as const;

  constructor(private readonly config: RelayConfig) {}

  isConfigured(): boolean {
    return Boolean(
      this.config.twilioAccountSid &&
      this.config.twilioAuthToken &&
      this.config.twilioFromNumber
    );
  }

  private authHeader(): string {
    const creds = Buffer.from(`${this.config.twilioAccountSid}:${this.config.twilioAuthToken}`).toString("base64");
    return `Basic ${creds}`;
  }

  async placeOutboundCall(session: ActiveCallSession, callerIdOverride?: string): Promise<PlaceCallResult> {
    if (!this.isConfigured()) {
      throw new Error("Twilio credentials (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER) not set");
    }

    const from = callerIdOverride?.trim() || this.config.defaultCallerId || this.config.twilioFromNumber;
    const answerUrl = `${this.config.publicBaseUrl}/webhooks/twilio/answer?callId=${encodeURIComponent(session.id)}`;
    const statusUrl = `${this.config.publicBaseUrl}/webhooks/twilio/status?callId=${encodeURIComponent(session.id)}`;

    const params = new URLSearchParams({
      To: session.recipientPhone,
      From: from,
      Url: answerUrl,
      StatusCallback: statusUrl,
      StatusCallbackEvent: "initiated ringing answered completed"
    });

    const apiUrl = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(this.config.twilioAccountSid)}/Calls.json`;
    const resp = await fetch(apiUrl, {
      method: "POST",
      headers: {
        Authorization: this.authHeader(),
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: params.toString()
    });

    const bodyText = await resp.text();
    if (!resp.ok) {
      throw new Error(`Twilio call failed (${resp.status}): ${bodyText.slice(0, 260)}`);
    }
    const json = JSON.parse(bodyText) as { sid: string; status: string };
    return {
      providerCallId: json.sid,
      mode: "twilio",
      status: json.status
    };
  }

  async hangupCall(providerCallId: string): Promise<void> {
    if (!this.isConfigured() || !providerCallId) return;
    const apiUrl = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(this.config.twilioAccountSid)}/Calls/${encodeURIComponent(providerCallId)}.json`;
    await fetch(apiUrl, {
      method: "POST",
      headers: {
        Authorization: this.authHeader(),
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: new URLSearchParams({ Status: "completed" }).toString()
    });
  }

  buildAnswerTwiML(session: ActiveCallSession, useGeminiLiveStream: boolean): string {
    if (useGeminiLiveStream && this.config.geminiApiKey) {
      const wsBase = this.config.publicBaseUrl.replace(/^http/, "ws");
      const streamUrl = `${wsBase}/ws/twilio-media?callId=${encodeURIComponent(session.id)}`;
      return [
        `<?xml version="1.0" encoding="UTF-8"?>`,
        `<Response>`,
        `  <Connect>`,
        `    <Stream url="${escapeXml(streamUrl)}">`,
        `      <Parameter name="callId" value="${escapeXml(session.id)}" />`,
        `    </Stream>`,
        `  </Connect>`,
        `</Response>`
      ].join("\n");
    }

    const lang = mapTwilioLanguage(session.languageCode);
    const gatherUrl = `${this.config.publicBaseUrl}/webhooks/twilio/gather?callId=${encodeURIComponent(session.id)}`;
    return [
      `<?xml version="1.0" encoding="UTF-8"?>`,
      `<Response>`,
      `  <Say language="${escapeXml(lang)}">${escapeXml(session.script)}</Say>`,
      `  <Gather input="speech" language="${escapeXml(lang)}" speechTimeout="auto" action="${escapeXml(gatherUrl)}" method="POST" />`,
      `  <Say language="${escapeXml(lang)}">I didn't hear a response. I will follow up on WhatsApp. Goodbye!</Say>`,
      `</Response>`
    ].join("\n");
  }

  buildReplyTwiML(session: ActiveCallSession, replyText: string, endCall: boolean): string {
    const lang = mapTwilioLanguage(session.languageCode);
    if (endCall) {
      return [
        `<?xml version="1.0" encoding="UTF-8"?>`,
        `<Response>`,
        `  <Say language="${escapeXml(lang)}">${escapeXml(replyText)}</Say>`,
        `  <Hangup />`,
        `</Response>`
      ].join("\n");
    }
    const gatherUrl = `${this.config.publicBaseUrl}/webhooks/twilio/gather?callId=${encodeURIComponent(session.id)}`;
    return [
      `<?xml version="1.0" encoding="UTF-8"?>`,
      `<Response>`,
      `  <Say language="${escapeXml(lang)}">${escapeXml(replyText)}</Say>`,
      `  <Gather input="speech" language="${escapeXml(lang)}" speechTimeout="auto" action="${escapeXml(gatherUrl)}" method="POST" />`,
      `</Response>`
    ].join("\n");
  }
}
