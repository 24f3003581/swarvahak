import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import type {
  ActiveCallSession,
  AwaySettings,
  RelayTask,
  StoreSchema,
  TranscriptEntry,
  WhatsAppLogEntry
} from "./types.js";

const DEFAULT_AWAY: AwaySettings = {
  enabled: false,
  customStatus: "I am currently away in a meeting. Please leave your message here.",
  defaultLanguageCode: "en-IN",
  discloseAI: true,
  replyToGroups: false,
  allowedNumbers: [],
  blockedNumbers: []
};

export class RelayStore {
  private readonly filePath: string;
  private data: StoreSchema;

  constructor(dataDir: string) {
    fs.mkdirSync(dataDir, { recursive: true });
    this.filePath = path.join(dataDir, "store.json");
    this.data = this.readFromDisk();
  }

  private readFromDisk(): StoreSchema {
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, "utf8");
        const parsed = JSON.parse(raw) as Partial<StoreSchema>;
        return {
          tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
          calls: Array.isArray(parsed.calls) ? parsed.calls : [],
          whatsappLogs: Array.isArray(parsed.whatsappLogs) ? parsed.whatsappLogs : [],
          away: { ...DEFAULT_AWAY, ...(parsed.away ?? {}) }
        };
      }
    } catch {
      // Fall back to clean store if corrupt
    }
    return { tasks: [], calls: [], whatsappLogs: [], away: { ...DEFAULT_AWAY } };
  }

  private save(): void {
    const tmp = `${this.filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), "utf8");
    fs.renameSync(tmp, this.filePath);
  }

  listTasks(): RelayTask[] {
    return [...this.data.tasks].sort((a, b) => a.scheduledFor.localeCompare(b.scheduledFor));
  }

  getTask(id: string): RelayTask | undefined {
    return this.data.tasks.find((t) => t.id === id);
  }

  createTask(input: Omit<RelayTask, "id" | "status" | "createdAt">): RelayTask {
    const task: RelayTask = {
      ...input,
      id: crypto.randomUUID(),
      status: "scheduled",
      createdAt: new Date().toISOString()
    };
    this.data.tasks.unshift(task);
    this.save();
    return task;
  }

  updateTask(id: string, patch: Partial<RelayTask>): RelayTask | undefined {
    const idx = this.data.tasks.findIndex((t) => t.id === id);
    if (idx === -1) return undefined;
    this.data.tasks[idx] = { ...this.data.tasks[idx], ...patch };
    this.save();
    return this.data.tasks[idx];
  }

  deleteTask(id: string): boolean {
    const prev = this.data.tasks.length;
    this.data.tasks = this.data.tasks.filter((t) => t.id !== id);
    if (this.data.tasks.length !== prev) {
      this.save();
      return true;
    }
    return false;
  }

  getDueTasks(now: Date = new Date()): RelayTask[] {
    const nowMs = now.getTime();
    return this.data.tasks.filter((t) => {
      if (t.status !== "scheduled") return false;
      const tMs = Date.parse(t.scheduledFor);
      return Number.isFinite(tMs) && tMs <= nowMs;
    });
  }

  listCalls(): ActiveCallSession[] {
    return [...this.data.calls].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }

  getCall(id: string): ActiveCallSession | undefined {
    return this.data.calls.find((c) => c.id === id);
  }

  findCallByProviderId(providerCallId: string): ActiveCallSession | undefined {
    return this.data.calls.find((c) => c.providerCallId === providerCallId);
  }

  createCall(input: Omit<ActiveCallSession, "id" | "transcript" | "startedAt">): ActiveCallSession {
    const call: ActiveCallSession = {
      ...input,
      id: crypto.randomUUID(),
      transcript: [],
      startedAt: new Date().toISOString()
    };
    this.data.calls.unshift(call);
    if (this.data.calls.length > 200) this.data.calls.length = 200;
    this.save();
    return call;
  }

  updateCall(id: string, patch: Partial<ActiveCallSession>): ActiveCallSession | undefined {
    const idx = this.data.calls.findIndex((c) => c.id === id);
    if (idx === -1) return undefined;
    this.data.calls[idx] = { ...this.data.calls[idx], ...patch };
    this.save();
    return this.data.calls[idx];
  }

  appendTranscript(callId: string, entry: Omit<TranscriptEntry, "timestamp">): TranscriptEntry | undefined {
    const call = this.getCall(callId);
    if (!call) return undefined;
    const item: TranscriptEntry = { ...entry, timestamp: new Date().toISOString() };
    call.transcript.push(item);
    this.save();
    return item;
  }

  listWhatsAppLogs(): WhatsAppLogEntry[] {
    return [...this.data.whatsappLogs].slice(0, 200);
  }

  appendWhatsAppLog(entry: Omit<WhatsAppLogEntry, "id" | "timestamp">): WhatsAppLogEntry {
    const item: WhatsAppLogEntry = {
      ...entry,
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString()
    };
    this.data.whatsappLogs.unshift(item);
    if (this.data.whatsappLogs.length > 300) this.data.whatsappLogs.length = 300;
    this.save();
    return item;
  }

  getAway(): AwaySettings {
    return { ...this.data.away };
  }

  updateAway(patch: Partial<AwaySettings>): AwaySettings {
    this.data.away = { ...this.data.away, ...patch };
    this.save();
    return { ...this.data.away };
  }
}
