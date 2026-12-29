import fs from "node:fs";
import path from "node:path";
import pino from "pino";
import makeWASocket, {
  DisconnectReason,
  useMultiFileAuthState,
  type WASocket
} from "@whiskeysockets/baileys";
import { Boom } from "@hapi/boom";
import type { RelayConfig } from "./config.js";
import type { RelayStore } from "./store.js";
import type { MonitorHub } from "./monitorHub.js";
import { GeminiClient } from "./gemini.js";

export type WhatsAppState = "disconnected" | "qr_ready" | "connecting" | "connected" | "error";

export interface WhatsAppStatusSnapshot {
  state: WhatsAppState;
  qr: string | null;
  phone: string | null;
  lastError: string | null;
}

export class WhatsAppService {
  private sock: WASocket | null = null;
  private state: WhatsAppState = "disconnected";
  private qr: string | null = null;
  private phone: string | null = null;
  private lastError: string | null = null;
  private readonly authDir: string;
  private sendTimestamps: number[] = [];

  constructor(
    private readonly config: RelayConfig,
    private readonly store: RelayStore,
    private readonly gemini: GeminiClient,
    private readonly monitor: MonitorHub
  ) {
    this.authDir = path.join(config.dataDir, "whatsapp-auth");
  }

  getStatus(): WhatsAppStatusSnapshot {
    return {
      state: this.state,
      qr: this.qr,
      phone: this.phone,
      lastError: this.lastError
    };
  }

  private emitStatus(): void {
    this.monitor.broadcast("whatsapp_status", this.getStatus());
  }

  async connect(): Promise<WhatsAppStatusSnapshot> {
    if (this.state === "connected" || this.state === "connecting") {
      return this.getStatus();
    }

    fs.mkdirSync(this.authDir, { recursive: true });
    this.state = "connecting";
    this.lastError = null;
    this.emitStatus();

    const { state, saveCreds } = await useMultiFileAuthState(this.authDir);
    const sock = makeWASocket({
      auth: state,
      logger: pino({ level: "silent" }),
      printQRInTerminal: false,
      browser: ["Mitra Personal", "iPhone Companion", "1.0.0"]
    });
    this.sock = sock;

    sock.ev.on("creds.update", saveCreds);

    sock.ev.on("connection.update", (update) => {
      const { connection, lastDisconnect, qr } = update;
      if (qr) {
        this.qr = qr;
        this.state = "qr_ready";
        this.emitStatus();
      }
      if (connection === "open") {
        this.qr = null;
        this.state = "connected";
        this.phone = sock.user?.id?.split(":")[0] ?? null;
        this.lastError = null;
        this.emitStatus();
      }
      if (connection === "close") {
        const statusCode = (lastDisconnect?.error as Boom | undefined)?.output?.statusCode;
        const shouldReconnect = statusCode !== DisconnectReason.loggedOut;
        this.sock = null;
        this.qr = null;
        if (shouldReconnect) {
          this.state = "disconnected";
          this.lastError = "Connection dropped — reconnecting shortly";
          this.emitStatus();
          setTimeout(() => {
            void this.connect();
          }, 3000).unref();
        } else {
          this.state = "disconnected";
          this.phone = null;
          this.lastError = "Logged out from WhatsApp";
          this.emitStatus();
        }
      }
    });

    sock.ev.on("messages.upsert", async ({ messages, type }) => {
      if (type !== "notify") return;
      for (const msg of messages) {
        if (!msg.message || msg.key.fromMe) continue;
        const remoteJid = msg.key.remoteJid ?? "";
        const isGroup = remoteJid.endsWith("@g.us");
        const senderDigits = remoteJid.split("@")[0]?.replace(/\D/g, "") ?? "";
        const incomingText =
          msg.message.conversation ??
          msg.message.extendedTextMessage?.text ??
          "";
        if (!incomingText.trim()) continue;

        const senderName = msg.pushName || senderDigits || "Contact";
        const inboundLog = this.store.appendWhatsAppLog({
          direction: "inbound",
          phone: senderDigits,
          name: senderName,
          text: incomingText,
          isVoiceNote: false,
          languageCode: this.store.getAway().defaultLanguageCode,
          status: "received"
        });
        this.monitor.broadcast("whatsapp_log", inboundLog);

        const away = this.store.getAway();
        if (!away.enabled) continue;
        if (isGroup && !away.replyToGroups) continue;

        const normalizedBlocked = away.blockedNumbers.map((n) => n.replace(/\D/g, ""));
        if (normalizedBlocked.includes(senderDigits)) continue;

        const normalizedAllowed = away.allowedNumbers.map((n) => n.replace(/\D/g, "")).filter(Boolean);
        if (normalizedAllowed.length > 0 && !normalizedAllowed.includes(senderDigits)) continue;

        if (!this.canSendNow()) continue;

        const reply = await this.gemini.generateWhatsAppAwayReply({
          ownerName: this.config.ownerName,
          senderName,
          incomingText,
          customStatus: away.customStatus,
          defaultLanguageCode: away.defaultLanguageCode,
          discloseAI: away.discloseAI
        });

        await sock.sendMessage(remoteJid, { text: reply });
        this.recordSend();
        const autoLog = this.store.appendWhatsAppLog({
          direction: "auto_reply",
          phone: senderDigits,
          name: senderName,
          text: reply,
          isVoiceNote: false,
          languageCode: away.defaultLanguageCode,
          status: "sent"
        });
        this.monitor.broadcast("whatsapp_log", autoLog);
      }
    });

    return this.getStatus();
  }

  async sendText(phone: string, name: string, text: string, languageCode = "en-IN"): Promise<boolean> {
    if (!this.sock || this.state !== "connected") {
      throw new Error("WhatsApp is not linked yet. Scan the QR code first.");
    }
    if (!this.canSendNow()) {
      throw new Error("WhatsApp rate limit reached — wait a moment before sending again.");
    }
    const digits = phone.replace(/\D/g, "");
    if (!digits) {
      throw new Error("Invalid WhatsApp phone number");
    }
    const jid = `${digits}@s.whatsapp.net`;
    await this.sock.sendMessage(jid, { text });
    this.recordSend();

    const log = this.store.appendWhatsAppLog({
      direction: "outbound",
      phone: digits,
      name: name || digits,
      text,
      isVoiceNote: false,
      languageCode,
      status: "sent"
    });
    this.monitor.broadcast("whatsapp_log", log);
    return true;
  }

  async sendVoiceNote(phone: string, name: string, oggOpusBuffer: Buffer, languageCode = "en-IN"): Promise<boolean> {
    if (!this.sock || this.state !== "connected") {
      throw new Error("WhatsApp is not linked yet.");
    }
    const digits = phone.replace(/\D/g, "");
    const jid = `${digits}@s.whatsapp.net`;
    await this.sock.sendMessage(jid, {
      audio: oggOpusBuffer,
      mimetype: "audio/ogg; codecs=opus",
      ptt: true
    });
    this.recordSend();

    const log = this.store.appendWhatsAppLog({
      direction: "outbound",
      phone: digits,
      name: name || digits,
      text: "[Voice note sent]",
      isVoiceNote: true,
      languageCode,
      status: "sent"
    });
    this.monitor.broadcast("whatsapp_log", log);
    return true;
  }

  async logout(): Promise<void> {
    try {
      await this.sock?.logout();
    } catch {
      // ignore
    }
    this.sock = null;
    this.state = "disconnected";
    this.qr = null;
    this.phone = null;
    fs.rmSync(this.authDir, { recursive: true, force: true });
    this.emitStatus();
  }

  private canSendNow(): boolean {
    const cutoff = Date.now() - 60_000;
    this.sendTimestamps = this.sendTimestamps.filter((ts) => ts >= cutoff);
    return this.sendTimestamps.length < this.config.whatsappRateLimitPerMin;
  }

  private recordSend(): void {
    this.sendTimestamps.push(Date.now());
  }
}
