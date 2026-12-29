export type TaskChannel = "call" | "whatsapp" | "call_then_whatsapp";
export type TaskStatus = "scheduled" | "in_progress" | "completed" | "failed" | "cancelled";

export interface Recipient {
  name: string;
  phone: string;
}

export interface RelayTask {
  id: string;
  clientId?: string;
  ownerName: string;
  callerId?: string;
  title: string;
  instruction: string;
  script: string;
  whatsappMessage: string;
  recipients: Recipient[];
  languageCode: string;
  channel: TaskChannel;
  scheduledFor: string; // ISO-8601
  discloseAI: boolean;
  sendFollowUpOnWhatsApp: boolean;
  status: TaskStatus;
  createdAt: string;
  executedAt?: string;
  lastError?: string;
}

export interface TranscriptEntry {
  speaker: "assistant" | "recipient" | "whisper" | "system";
  text: string;
  timestamp: string;
}

export interface ActiveCallSession {
  id: string;
  taskId?: string;
  providerCallId?: string;
  ownerName: string;
  recipientName: string;
  recipientPhone: string;
  languageCode: string;
  script: string;
  instruction: string;
  status: "initiated" | "ringing" | "live" | "completed" | "failed";
  transcript: TranscriptEntry[];
  pendingWhisper?: string;
  startedAt: string;
  endedAt?: string;
  summary?: string;
  followUpSent?: boolean;
  sendFollowUpOnWhatsApp?: boolean;
  whatsappMessage?: string;
}

export interface AwaySettings {
  enabled: boolean;
  customStatus: string;
  defaultLanguageCode: string;
  discloseAI: boolean;
  replyToGroups: boolean;
  allowedNumbers: string[];
  blockedNumbers: string[];
}

export interface WhatsAppLogEntry {
  id: string;
  direction: "outbound" | "inbound" | "auto_reply";
  phone: string;
  name: string;
  text: string;
  isVoiceNote: boolean;
  languageCode: string;
  timestamp: string;
  status: string;
}

export interface StoreSchema {
  tasks: RelayTask[];
  calls: ActiveCallSession[];
  whatsappLogs: WhatsAppLogEntry[];
  away: AwaySettings;
}
