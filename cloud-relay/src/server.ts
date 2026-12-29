import http from "node:http";
import express from "express";
import cors from "cors";
import { WebSocketServer } from "ws";
import type { RelayConfig } from "./config.js";
import { RelayStore } from "./store.js";
import { bearerAuth, verifyQueryToken } from "./auth.js";
import { GeminiClient } from "./gemini.js";
import { MonitorHub } from "./monitorHub.js";
import { TwilioProvider } from "./telephony/twilioProvider.js";
import { PlivoProvider } from "./telephony/plivoProvider.js";
import { SimulatorProvider } from "./telephony/simProvider.js";
import type { TelephonyProvider } from "./telephony/types.js";
import { LiveBridgeManager } from "./liveBridge.js";
import { WhatsAppService } from "./whatsapp.js";
import { TaskScheduler } from "./scheduler.js";
import type { ActiveCallSession, RelayTask } from "./types.js";

export interface RelayApp {
  app: express.Express;
  server: http.Server;
  store: RelayStore;
  whatsapp: WhatsAppService;
  scheduler: TaskScheduler;
  start: () => Promise<number>;
  stop: () => Promise<void>;
}

export function createRelayApp(config: RelayConfig): RelayApp {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "2mb" }));
  app.use(express.urlencoded({ extended: false }));

  const store = new RelayStore(config.dataDir);
  const gemini = new GeminiClient(config);
  const monitor = new MonitorHub();
  const whatsapp = new WhatsAppService(config, store, gemini, monitor);

  const twilioProvider = new TwilioProvider(config);
  const plivoProvider = new PlivoProvider(config);
  const simProvider = new SimulatorProvider();

  const provider: TelephonyProvider =
    config.telephonyProvider === "twilio" && twilioProvider.isConfigured()
      ? twilioProvider
      : config.telephonyProvider === "plivo" && plivoProvider.isConfigured()
      ? plivoProvider
      : simProvider;

  const finalizeCall = async (callId: string) => {
    const call = store.getCall(callId);
    if (!call || call.status === "completed") return;
    const summary = await gemini.summarizeCall(call.ownerName, call.recipientName, call.transcript);
    const updated = store.updateCall(callId, {
      status: "completed",
      endedAt: new Date().toISOString(),
      summary
    });
    monitor.broadcast("call_update", updated);

    if (call.sendFollowUpOnWhatsApp && call.whatsappMessage && !call.followUpSent && whatsapp.getStatus().state === "connected") {
      try {
        await whatsapp.sendText(
          call.recipientPhone,
          call.recipientName,
          call.whatsappMessage,
          call.languageCode
        );
        store.updateCall(callId, { followUpSent: true });
      } catch {
        // Non-fatal follow-up error
      }
    }
  };

  const liveBridge = new LiveBridgeManager(config, store, gemini, monitor, finalizeCall);

  const placeCallForRecipient = async (params: {
    taskId?: string;
    ownerName: string;
    callerId?: string;
    recipientName: string;
    recipientPhone: string;
    languageCode: string;
    script: string;
    instruction: string;
    sendFollowUpOnWhatsApp?: boolean;
    whatsappMessage?: string;
  }): Promise<ActiveCallSession> => {
    const session = store.createCall({
      taskId: params.taskId,
      ownerName: params.ownerName,
      recipientName: params.recipientName,
      recipientPhone: params.recipientPhone,
      languageCode: params.languageCode,
      script: params.script,
      instruction: params.instruction,
      status: "initiated",
      sendFollowUpOnWhatsApp: params.sendFollowUpOnWhatsApp,
      whatsappMessage: params.whatsappMessage
    });

    const result = await provider.placeOutboundCall(session, params.callerId);
    const updated = store.updateCall(session.id, {
      providerCallId: result.providerCallId,
      status: result.mode === "simulator" ? "live" : "ringing"
    })!;

    if (result.mode === "simulator") {
      const opener = store.appendTranscript(session.id, {
        speaker: "assistant",
        text: session.script
      });
      monitor.broadcast("transcript", { callId: session.id, entry: opener });
    }
    monitor.broadcast("call_update", updated);
    return store.getCall(session.id)!;
  };

  const executeTask = async (task: RelayTask) => {
    const recipients = task.recipients.length > 0 ? task.recipients : [];
    for (const r of recipients) {
      if (task.channel === "whatsapp") {
        if (whatsapp.getStatus().state === "connected") {
          await whatsapp.sendText(r.phone, r.name, task.whatsappMessage, task.languageCode);
        } else {
          store.appendWhatsAppLog({
            direction: "outbound",
            phone: r.phone.replace(/\D/g, ""),
            name: r.name,
            text: task.whatsappMessage,
            isVoiceNote: false,
            languageCode: task.languageCode,
            status: "queued_wa_unlinked"
          });
        }
      } else {
        await placeCallForRecipient({
          taskId: task.id,
          ownerName: task.ownerName || config.ownerName,
          callerId: task.callerId,
          recipientName: r.name,
          recipientPhone: r.phone,
          languageCode: task.languageCode,
          script: task.script,
          instruction: task.instruction,
          sendFollowUpOnWhatsApp: task.channel === "call_then_whatsapp" || task.sendFollowUpOnWhatsApp,
          whatsappMessage: task.whatsappMessage
        });
      }
    }
    const done = store.updateTask(task.id, {
      status: "completed",
      executedAt: new Date().toISOString()
    });
    monitor.broadcast("task_update", done);
  };

  const scheduler = new TaskScheduler(store, executeTask);

  // Simple HTML status page
  app.get("/", (_req, res) => {
    const wa = whatsapp.getStatus();
    res.type("html").send(`<!doctype html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Mitra Personal Cloud Relay</title>
<style>
  body { font-family: -apple-system, system-ui, sans-serif; background: #0a1412; color: #f3f7f5; max-width: 680px; margin: 48px auto; padding: 0 20px; line-height: 1.5; }
  .card { background: #12211e; border: 1px solid #1f3b34; border-radius: 16px; padding: 22px; margin-bottom: 16px; }
  .pill { display:inline-block; padding: 4px 10px; border-radius: 999px; background: rgba(36,197,139,0.18); color: #24c58b; font-size: 12px; font-weight: 600; }
  code { background: rgba(255,255,255,0.08); padding: 2px 6px; border-radius: 6px; }
</style></head>
<body>
  <div class="card">
    <span class="pill">ONLINE</span>
    <h1 style="margin:12px 0 4px;">Mitra Personal Cloud Relay</h1>
    <p style="color:#9eb5ae;margin:0;">Autonomous calls + QR-linked personal WhatsApp backend (no Mac required).</p>
  </div>
  <div class="card">
    <p><strong>Telephony Provider:</strong> <code>${provider.kind}</code> (${config.twilioCallMode})</p>
    <p><strong>Gemini AI Configured:</strong> <code>${gemini.isConfigured}</code></p>
    <p><strong>WhatsApp State:</strong> <code>${wa.state}</code></p>
    <p><strong>Scheduled Tasks:</strong> <code>${store.listTasks().length}</code></p>
  </div>
</body></html>`);
  });

  // Public health check
  app.get("/api/health", (_req, res) => {
    const wa = whatsapp.getStatus();
    res.json({
      ok: true,
      telephonyProvider: provider.kind,
      whatsappState: wa.state,
      whatsappPhone: wa.phone,
      hasGeminiKey: gemini.isConfigured,
      uptimeSeconds: process.uptime()
    });
  });

  // Protected API routes
  const api = express.Router();
  api.use(bearerAuth(config.relayApiKey));

  api.get("/tasks", (_req, res) => {
    res.json({ tasks: store.listTasks() });
  });

  api.post("/tasks", (req, res) => {
    const body = req.body ?? {};
    const recipients = Array.isArray(body.recipients) ? body.recipients : [];
    const script = String(body.script ?? "").trim();
    const whatsappMessage = String(body.whatsappMessage ?? script).trim();
    if (!script && !whatsappMessage) {
      res.status(400).json({ error: "Provide script or whatsappMessage" });
      return;
    }

    const task = store.createTask({
      clientId: body.clientId ? String(body.clientId) : undefined,
      ownerName: String(body.ownerName ?? config.ownerName),
      callerId: body.callerId ? String(body.callerId) : undefined,
      title: String(body.title ?? "Scheduled AI Task"),
      instruction: String(body.instruction ?? script),
      script,
      whatsappMessage,
      recipients: recipients.map((r: any) => ({
        name: String(r?.name ?? r?.phone ?? "Contact"),
        phone: String(r?.phone ?? "")
      })),
      languageCode: String(body.languageCode ?? "en-IN"),
      channel: ["call", "whatsapp", "call_then_whatsapp"].includes(body.channel)
        ? body.channel
        : "call_then_whatsapp",
      scheduledFor: body.scheduledFor ? String(body.scheduledFor) : new Date().toISOString(),
      discloseAI: body.discloseAI !== false,
      sendFollowUpOnWhatsApp: body.sendFollowUpOnWhatsApp !== false
    });
    monitor.broadcast("task_update", task);
    res.status(201).json(task);
  });

  api.delete("/tasks/:id", (req, res) => {
    const ok = store.deleteTask(req.params.id);
    if (!ok) {
      res.status(404).json({ error: "Task not found" });
      return;
    }
    res.json({ ok: true });
  });

  api.get("/calls", (_req, res) => {
    res.json({ calls: store.listCalls() });
  });

  api.post("/calls/start", async (req, res) => {
    try {
      const body = req.body ?? {};
      const call = await placeCallForRecipient({
        ownerName: String(body.ownerName ?? config.ownerName),
        callerId: body.callerId ? String(body.callerId) : undefined,
        recipientName: String(body.recipientName ?? "Contact"),
        recipientPhone: String(body.recipientPhone ?? ""),
        languageCode: String(body.languageCode ?? "en-IN"),
        script: String(body.script ?? ""),
        instruction: String(body.instruction ?? body.script ?? ""),
        sendFollowUpOnWhatsApp: Boolean(body.sendFollowUpOnWhatsApp),
        whatsappMessage: body.whatsappMessage ? String(body.whatsappMessage) : undefined
      });
      res.status(201).json(call);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  api.post("/calls/:id/whisper", (req, res) => {
    const call = store.getCall(req.params.id);
    if (!call) {
      res.status(404).json({ error: "Call not found" });
      return;
    }
    const instruction = String(req.body?.instruction ?? "").trim();
    if (!instruction) {
      res.status(400).json({ error: "instruction is required" });
      return;
    }
    const entry = store.appendTranscript(call.id, { speaker: "whisper", text: instruction });
    const injectedLive = liveBridge.injectWhisper(call.id, instruction);
    if (!injectedLive) {
      store.updateCall(call.id, { pendingWhisper: instruction });
    }
    monitor.broadcast("transcript", { callId: call.id, entry });
    res.json({ ok: true, injectedLive });
  });

  api.post("/calls/:id/simulate-reply", async (req, res) => {
    const call = store.getCall(req.params.id);
    if (!call) {
      res.status(404).json({ error: "Call not found" });
      return;
    }
    const speech = String(req.body?.text ?? "").trim();
    if (!speech) {
      res.status(400).json({ error: "text is required" });
      return;
    }
    const userEntry = store.appendTranscript(call.id, { speaker: "recipient", text: speech });
    monitor.broadcast("transcript", { callId: call.id, entry: userEntry });

    const whisper = call.pendingWhisper;
    if (whisper) store.updateCall(call.id, { pendingWhisper: undefined });

    const reply = await gemini.generateCallReply({
      ownerName: call.ownerName,
      recipientName: call.recipientName,
      languageCode: call.languageCode,
      instruction: call.instruction,
      transcript: store.getCall(call.id)?.transcript ?? [],
      whisperNote: whisper
    });
    const aiEntry = store.appendTranscript(call.id, { speaker: "assistant", text: reply });
    monitor.broadcast("transcript", { callId: call.id, entry: aiEntry });
    res.json({ reply, call: store.getCall(call.id) });
  });

  api.post("/calls/:id/end", async (req, res) => {
    const call = store.getCall(req.params.id);
    if (!call) {
      res.status(404).json({ error: "Call not found" });
      return;
    }
    if (call.providerCallId) {
      try {
        await provider.hangupCall(call.providerCallId);
      } catch {
        // ignore hangup race
      }
    }
    await finalizeCall(call.id);
    res.json(store.getCall(call.id));
  });

  // WhatsApp endpoints
  api.get("/whatsapp/status", (_req, res) => {
    res.json(whatsapp.getStatus());
  });

  api.post("/whatsapp/connect", async (_req, res) => {
    try {
      const status = await whatsapp.connect();
      res.json(status);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  api.post("/whatsapp/logout", async (_req, res) => {
    await whatsapp.logout();
    res.json({ ok: true });
  });

  api.post("/whatsapp/send", async (req, res) => {
    try {
      const { phone, name, text, languageCode } = req.body ?? {};
      await whatsapp.sendText(String(phone ?? ""), String(name ?? ""), String(text ?? ""), String(languageCode ?? "en-IN"));
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  api.get("/whatsapp/logs", (_req, res) => {
    res.json({ logs: store.listWhatsAppLogs() });
  });

  api.get("/whatsapp/away", (_req, res) => {
    res.json(store.getAway());
  });

  api.put("/whatsapp/away", (req, res) => {
    const body = req.body ?? {};
    const updated = store.updateAway({
      enabled: typeof body.enabled === "boolean" ? body.enabled : undefined,
      customStatus: typeof body.customStatus === "string" ? body.customStatus : undefined,
      defaultLanguageCode: typeof body.defaultLanguageCode === "string" ? body.defaultLanguageCode : undefined,
      discloseAI: typeof body.discloseAI === "boolean" ? body.discloseAI : undefined,
      replyToGroups: typeof body.replyToGroups === "boolean" ? body.replyToGroups : undefined,
      allowedNumbers: Array.isArray(body.allowedNumbers) ? body.allowedNumbers.map(String) : undefined,
      blockedNumbers: Array.isArray(body.blockedNumbers) ? body.blockedNumbers.map(String) : undefined
    });
    res.json(updated);
  });

  app.use("/api", api);

  // Twilio Webhooks
  app.post("/webhooks/twilio/answer", (req, res) => {
    const callId = String(req.query.callId ?? "");
    const session = store.getCall(callId);
    if (!session) {
      res.type("text/xml").send(`<Response><Say>Call session not found.</Say><Hangup/></Response>`);
      return;
    }
    store.updateCall(callId, { status: "live" });
    store.appendTranscript(callId, { speaker: "assistant", text: session.script });
    const useStream = config.twilioCallMode === "gemini_live" && gemini.isConfigured;
    res.type("text/xml").send(twilioProvider.buildAnswerTwiML(session, useStream));
  });

  app.post("/webhooks/twilio/gather", async (req, res) => {
    const callId = String(req.query.callId ?? "");
    const session = store.getCall(callId);
    if (!session) {
      res.type("text/xml").send(`<Response><Hangup/></Response>`);
      return;
    }
    const speechResult = String(req.body?.SpeechResult ?? "").trim();
    if (speechResult) {
      const entry = store.appendTranscript(callId, { speaker: "recipient", text: speechResult });
      monitor.broadcast("transcript", { callId, entry });
    }
    const whisper = session.pendingWhisper;
    if (whisper) store.updateCall(callId, { pendingWhisper: undefined });

    const reply = await gemini.generateCallReply({
      ownerName: session.ownerName,
      recipientName: session.recipientName,
      languageCode: session.languageCode,
      instruction: session.instruction,
      transcript: store.getCall(callId)?.transcript ?? [],
      whisperNote: whisper
    });
    const aiEntry = store.appendTranscript(callId, { speaker: "assistant", text: reply });
    monitor.broadcast("transcript", { callId, entry: aiEntry });
    const turns = (store.getCall(callId)?.transcript.filter((t) => t.speaker === "recipient").length) ?? 0;
    const endCall = turns >= 3 || /bye|thank you|goodbye/i.test(speechResult);
    res.type("text/xml").send(twilioProvider.buildReplyTwiML(session, reply, endCall));
  });

  app.post("/webhooks/twilio/status", async (req, res) => {
    const callId = String(req.query.callId ?? "");
    const status = String(req.body?.CallStatus ?? "");
    if (callId && ["completed", "busy", "no-answer", "failed", "canceled"].includes(status)) {
      await finalizeCall(callId);
    }
    res.sendStatus(204);
  });

  // Plivo Webhooks
  app.post("/webhooks/plivo/answer", (req, res) => {
    const callId = String(req.query.callId ?? "");
    const session = store.getCall(callId);
    if (!session) {
      res.type("text/xml").send(`<Response><Hangup/></Response>`);
      return;
    }
    store.updateCall(callId, { status: "live" });
    res.type("text/xml").send(plivoProvider.buildAnswerXML(session));
  });

  app.post("/webhooks/plivo/input", async (req, res) => {
    const callId = String(req.query.callId ?? "");
    const session = store.getCall(callId);
    if (!session) {
      res.type("text/xml").send(`<Response><Hangup/></Response>`);
      return;
    }
    const speech = String(req.body?.Speech ?? "").trim();
    if (speech) {
      store.appendTranscript(callId, { speaker: "recipient", text: speech });
    }
    const reply = await gemini.generateCallReply({
      ownerName: session.ownerName,
      recipientName: session.recipientName,
      languageCode: session.languageCode,
      instruction: session.instruction,
      transcript: store.getCall(callId)?.transcript ?? []
    });
    store.appendTranscript(callId, { speaker: "assistant", text: reply });
    res.type("text/xml").send(`<Response><Speak>${reply.replace(/[<>&]/g, "")}</Speak><Hangup/></Response>`);
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
    if (url.pathname === "/ws/twilio-media") {
      wss.handleUpgrade(req, socket, head, (ws) => {
        liveBridge.handleTwilioStream(ws, url.searchParams.get("callId") ?? undefined);
      });
      return;
    }
    if (url.pathname === "/ws/monitor") {
      if (!verifyQueryToken(config.relayApiKey, url.searchParams.get("token"))) {
        socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
        socket.destroy();
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => {
        monitor.add(ws);
      });
      return;
    }
    socket.destroy();
  });

  const start = async (): Promise<number> => {
    scheduler.start();
    if (config.whatsappAutoInit) {
      void whatsapp.connect().catch(() => {});
    }
    return new Promise((resolve) => {
      server.listen(config.port, () => {
        const addr = server.address();
        resolve(typeof addr === "object" && addr ? addr.port : config.port);
      });
    });
  };

  const stop = async (): Promise<void> => {
    scheduler.stop();
    wss.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  };

  return { app, server, store, whatsapp, scheduler, start, stop };
}
