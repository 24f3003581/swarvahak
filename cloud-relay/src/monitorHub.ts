import type { WebSocket } from "ws";

export interface MonitorEvent {
  type: "call_update" | "transcript" | "whatsapp_status" | "whatsapp_log" | "task_update";
  payload: unknown;
  timestamp: string;
}

export class MonitorHub {
  private readonly clients = new Set<WebSocket>();

  add(ws: WebSocket): void {
    this.clients.add(ws);
    ws.on("close", () => this.clients.delete(ws));
    ws.on("error", () => this.clients.delete(ws));
  }

  broadcast(type: MonitorEvent["type"], payload: unknown): void {
    if (this.clients.size === 0) return;
    const msg = JSON.stringify({
      type,
      payload,
      timestamp: new Date().toISOString()
    } satisfies MonitorEvent);

    for (const ws of this.clients) {
      if (ws.readyState === ws.OPEN) {
        ws.send(msg);
      }
    }
  }

  get clientCount(): number {
    return this.clients.size;
  }
}
