import { WebSocket } from "ws";
import type { RelayConfig } from "./config.js";
import type { RelayStore } from "./store.js";
import type { MonitorHub } from "./monitorHub.js";
import { GeminiClient } from "./gemini.js";
import {
  geminiPcm24kB64ToTwilioMuLawB64,
  twilioMuLawB64ToGeminiPcm16B64
} from "./audio.js";

interface ActiveBridge {
  sendWhisper: (note: string) => void;
  close: () => void;
}

/**
 * Bidirectional Twilio Media Streams <-> Gemini Live API (BidiGenerateContent) bridge.
 * Supports live transcript broadcast + silent Whisper injection from the iPhone app.
 */
export class LiveBridgeManager {
  private readonly bridges = new Map<string, ActiveBridge>();

  constructor(
    private readonly config: RelayConfig,
    private readonly store: RelayStore,
    private readonly gemini: GeminiClient,
    private readonly monitor: MonitorHub,
    private readonly onCallFinished: (callId: string) => Promise<void>
  ) {}

  injectWhisper(callId: string, instruction: string): boolean {
    const bridge = this.bridges.get(callId);
    if (!bridge) return false;
    bridge.sendWhisper(instruction);
    return true;
  }

  handleTwilioStream(twilioWs: WebSocket, initialCallId?: string): void {
    let callId = initialCallId ?? "";
    let streamSid = "";
    let geminiWs: WebSocket | undefined;

    const cleanup = async () => {
      if (callId) {
        this.bridges.delete(callId);
      }
      if (geminiWs && geminiWs.readyState === WebSocket.OPEN) {
        geminiWs.close();
      }
      if (callId) {
        await this.onCallFinished(callId);
      }
    };

    const connectGemini = () => {
      const session = this.store.getCall(callId);
      if (!session || !this.gemini.isConfigured) return;

      geminiWs = new WebSocket(this.gemini.liveWebSocketUrl());
      const model = this.config.geminiLiveModel.startsWith("models/")
        ? this.config.geminiLiveModel
        : `models/${this.config.geminiLiveModel}`;

      geminiWs.on("open", () => {
        const systemPrompt = [
          `You are ${session.ownerName}'s polite AI phone call assistant speaking with ${session.recipientName}.`,
          `Speak naturally in language ${session.languageCode}.`,
          `Opening message to deliver immediately: "${session.script}".`,
          `Goal: ${session.instruction || session.script}.`,
          `Listen carefully for their response, confirm key details briefly, and conclude warmly.`
        ].join(" ");

        geminiWs?.send(JSON.stringify({
          setup: {
            model,
            generationConfig: {
              responseModalities: ["AUDIO"],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: this.config.geminiLiveVoice || "Aoede" }
                }
              }
            },
            systemInstruction: { parts: [{ text: systemPrompt }] }
          }
        }));
      });

      geminiWs.on("message", (raw) => {
        try {
          const msg = JSON.parse(raw.toString()) as Record<string, any>;
          if (msg.setupComplete) {
            // Trigger opening spoken greeting
            geminiWs?.send(JSON.stringify({
              clientContent: {
                turns: [{ role: "user", parts: [{ text: "Start the call now by delivering the opening message." }] }],
                turnComplete: true
              }
            }));
            this.store.updateCall(callId, { status: "live" });
            this.monitor.broadcast("call_update", this.store.getCall(callId));
            return;
          }

          const content = msg.serverContent;
          if (!content) return;

          const parts = content.modelTurn?.parts ?? [];
          for (const part of parts) {
            if (typeof part.text === "string" && part.text.trim()) {
              const entry = this.store.appendTranscript(callId, {
                speaker: "assistant",
                text: part.text.trim()
              });
              this.monitor.broadcast("transcript", { callId, entry });
            }
            const inline = part.inlineData;
            if (inline?.mimeType?.includes("audio/pcm") && inline.data && streamSid && twilioWs.readyState === WebSocket.OPEN) {
              const payload = geminiPcm24kB64ToTwilioMuLawB64(inline.data);
              twilioWs.send(JSON.stringify({
                event: "media",
                streamSid,
                media: { payload }
              }));
            }
          }

          if (content.outputTranscription?.text) {
            const entry = this.store.appendTranscript(callId, {
              speaker: "assistant",
              text: String(content.outputTranscription.text)
            });
            this.monitor.broadcast("transcript", { callId, entry });
          }

          if (content.inputTranscription?.text) {
            const entry = this.store.appendTranscript(callId, {
              speaker: "recipient",
              text: String(content.inputTranscription.text)
            });
            this.monitor.broadcast("transcript", { callId, entry });
          }

          if (content.interrupted && streamSid && twilioWs.readyState === WebSocket.OPEN) {
            twilioWs.send(JSON.stringify({ event: "clear", streamSid }));
          }
        } catch {
          // Ignore malformed frames
        }
      });

      this.bridges.set(callId, {
        sendWhisper: (note: string) => {
          if (geminiWs && geminiWs.readyState === WebSocket.OPEN) {
            geminiWs.send(JSON.stringify({
              clientContent: {
                turns: [{
                  role: "user",
                  parts: [{ text: `[PRIVATE WHISPER FROM ${session.ownerName} - DO NOT SAY THIS IS A WHISPER]: ${note}` }]
                }],
                turnComplete: true
              }
            }));
          }
        },
        close: () => {
          twilioWs.close();
          geminiWs?.close();
        }
      });
    };

    twilioWs.on("message", (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as Record<string, any>;
        switch (msg.event) {
          case "start":
            streamSid = msg.start?.streamSid ?? "";
            callId = callId || msg.start?.customParameters?.callId || "";
            if (callId) connectGemini();
            break;
          case "media":
            if (msg.media?.payload && geminiWs && geminiWs.readyState === WebSocket.OPEN) {
              const pcm16B64 = twilioMuLawB64ToGeminiPcm16B64(msg.media.payload);
              geminiWs.send(JSON.stringify({
                realtimeInput: {
                  mediaChunks: [{ mimeType: "audio/pcm;rate=16000", data: pcm16B64 }]
                }
              }));
            }
            break;
          case "stop":
            void cleanup();
            break;
        }
      } catch {
        // Ignore malformed messages
      }
    });

    twilioWs.on("close", () => {
      void cleanup();
    });
  }
}
