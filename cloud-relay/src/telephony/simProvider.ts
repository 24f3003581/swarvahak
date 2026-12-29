import crypto from "node:crypto";
import type { ActiveCallSession } from "../types.js";
import type { PlaceCallResult, TelephonyProvider } from "./types.js";

/**
 * Zero-cost call simulator for local & staging tests without spending Twilio/Plivo credits.
 */
export class SimulatorProvider implements TelephonyProvider {
  readonly kind = "simulator" as const;

  isConfigured(): boolean {
    return true;
  }

  async placeOutboundCall(_session: ActiveCallSession): Promise<PlaceCallResult> {
    return {
      providerCallId: `sim_${crypto.randomUUID().slice(0, 12)}`,
      mode: "simulator",
      status: "ringing"
    };
  }

  async hangupCall(_providerCallId: string): Promise<void> {
    // no-op
  }
}
