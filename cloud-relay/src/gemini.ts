import type { RelayConfig } from "./config.js";
import type { TranscriptEntry } from "./types.js";

export class GeminiClient {
  constructor(private readonly config: RelayConfig) {}

  get isConfigured(): boolean {
    return this.config.geminiApiKey.length > 0;
  }

  liveWebSocketUrl(): string {
    const key = encodeURIComponent(this.config.geminiApiKey);
    return `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${key}`;
  }

  async generateText(prompt: string, expectJson = false): Promise<string> {
    if (!this.isConfigured) {
      throw new Error("GEMINI_API_KEY not configured");
    }
    const model = this.config.geminiModel || "gemini-2.5-flash";
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(this.config.geminiApiKey)}`;
    const generationConfig: Record<string, unknown> = {
      temperature: 0.4,
      maxOutputTokens: 500
    };
    if (expectJson) generationConfig.responseMimeType = "application/json";

    const resp = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig
      })
    });

    if (!resp.ok) {
      const body = await resp.text();
      throw new Error(`Gemini error ${resp.status}: ${body.slice(0, 200)}`);
    }
    const data = (await resp.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    return data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ?? "";
  }

  async generateCallReply(params: {
    ownerName: string;
    recipientName: string;
    languageCode: string;
    instruction: string;
    transcript: TranscriptEntry[];
    whisperNote?: string;
  }): Promise<string> {
    const last = [...params.transcript].reverse().find((t) => t.speaker === "recipient")?.text ?? "";
    if (!this.isConfigured) {
      if (params.whisperNote) {
        return `Thank you. ${params.ownerName} just shared an update: ${params.whisperNote}. Does that work for you?`;
      }
      if (/yes|ok|sure|confirm|haan|ji/i.test(last)) {
        return `Wonderful! I will confirm that with ${params.ownerName} right away. Have a great day!`;
      }
      return `Thank you for letting me know. I have noted your response for ${params.ownerName}. Have a nice day!`;
    }

    const history = params.transcript
      .slice(-8)
      .map((l) => `${l.speaker}: ${l.text}`)
      .join("\n");
    const whisperLine = params.whisperNote
      ? `\nURGENT silent whisper from ${params.ownerName}: ${params.whisperNote}\n`
      : "";
    const prompt = [
      `You are ${params.ownerName}'s polite AI phone assistant speaking with ${params.recipientName}.`,
      `Respond ONLY in language ${params.languageCode}.`,
      `Goal: ${params.instruction}`,
      whisperLine,
      `Transcript:\n${history}`,
      `Respond with 1-2 short natural spoken sentences only.`
    ].join("\n");

    try {
      const text = await this.generateText(prompt, false);
      return text || `Got it, I will inform ${params.ownerName}. Thank you!`;
    } catch {
      return `Got it, I have noted that for ${params.ownerName}. Thank you!`;
    }
  }

  async generateWhatsAppAwayReply(params: {
    ownerName: string;
    senderName: string;
    incomingText: string;
    customStatus: string;
    defaultLanguageCode: string;
    discloseAI: boolean;
  }): Promise<string> {
    const prefix = params.discloseAI ? `[${params.ownerName}'s AI Assistant] ` : "";
    if (!this.isConfigured) {
      return `${prefix}Hi ${params.senderName}, ${params.customStatus}`;
    }

    const prompt = [
      `You are ${params.ownerName}'s personal WhatsApp assistant replying while ${params.ownerName} is away.`,
      `Owner's away instructions: "${params.customStatus}".`,
      `Incoming message from ${params.senderName}: "${params.incomingText}".`,
      `Reply in the same language as the incoming message (fallback: ${params.defaultLanguageCode}).`,
      params.discloseAI
        ? `Politely mention you are ${params.ownerName}'s AI assistant.`
        : `Keep it warm and concise.`,
      `Reply in 1-2 concise WhatsApp-friendly sentences. Never invent promises or share private info.`
    ].join("\n");

    try {
      const reply = await this.generateText(prompt, false);
      return reply || `${prefix}Hi ${params.senderName}, ${params.customStatus}`;
    } catch {
      return `${prefix}Hi ${params.senderName}, ${params.customStatus}`;
    }
  }

  async summarizeCall(ownerName: string, recipientName: string, transcript: TranscriptEntry[]): Promise<string> {
    const fallback = transcript
      .filter((t) => t.speaker === "recipient")
      .map((t) => t.text)
      .join(" ");
    if (!this.isConfigured || transcript.length === 0) {
      return fallback ? `${recipientName} said: "${fallback}"` : `Delivered message to ${recipientName}.`;
    }
    const text = transcript.map((t) => `${t.speaker}: ${t.text}`).join("\n");
    try {
      return await this.generateText(
        `Summarize this call for ${ownerName} in 1-2 concise sentences:\n${text}`,
        false
      );
    } catch {
      return fallback || `Completed call with ${recipientName}.`;
    }
  }
}
