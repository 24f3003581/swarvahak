import cron from "node-cron";
import type { RelayStore } from "./store.js";
import type { RelayTask } from "./types.js";

export class TaskScheduler {
  private task: cron.ScheduledTask | null = null;
  private isTicking = false;

  constructor(
    private readonly store: RelayStore,
    private readonly onExecuteTask: (task: RelayTask) => Promise<void>
  ) {}

  start(): void {
    if (this.task) return;
    // Check every 15 seconds for due scheduled calls / WhatsApp tasks
    this.task = cron.schedule("*/15 * * * * *", () => {
      void this.tick();
    });
  }

  stop(): void {
    this.task?.stop();
    this.task = null;
  }

  async tick(now: Date = new Date()): Promise<number> {
    if (this.isTicking) return 0;
    this.isTicking = true;
    let processed = 0;

    try {
      const due = this.store.getDueTasks(now);
      for (const item of due) {
        this.store.updateTask(item.id, { status: "in_progress" });
        try {
          await this.onExecuteTask(item);
          processed += 1;
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          this.store.updateTask(item.id, {
            status: "failed",
            lastError: msg,
            executedAt: new Date().toISOString()
          });
        }
      }
    } finally {
      this.isTicking = false;
    }

    return processed;
  }
}
