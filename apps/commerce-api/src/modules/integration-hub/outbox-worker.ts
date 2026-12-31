import { randomUUID } from "node:crypto";

/**
 * Durable Outbox Worker with Bounded Exponential Backoff, Dead-Letter Queue (DLQ),
 * and Controlled Replay (V1.3 Section 18 & Annex 08).
 */

export type OutboxState = "pending" | "dispatched" | "dead_letter";

export interface OutboxEventRecord {
  id: string;
  event_type: string;
  correlation_id: string;
  payload: unknown;
  state: OutboxState;
  attempt_count: number;
  max_attempts: number;
  next_attempt_at_ms: number;
  last_error: string | null;
  created_at_ms: number;
}

export type OutboxHandler = (event: OutboxEventRecord) => Promise<void>;

export class DurableOutboxWorker {
  private events = new Map<string, OutboxEventRecord>();
  private readonly baseBackoffMs: number;
  private readonly maxBackoffMs: number;

  constructor(options?: { baseBackoffMs?: number; maxBackoffMs?: number }) {
    this.baseBackoffMs = options?.baseBackoffMs ?? 1_000;
    this.maxBackoffMs = options?.maxBackoffMs ?? 60_000;
  }

  enqueue(params: {
    event_type: string;
    correlation_id: string;
    payload: unknown;
    max_attempts?: number;
    now_ms?: number;
  }): OutboxEventRecord {
    const now = params.now_ms ?? Date.now();
    const record: OutboxEventRecord = {
      id: randomUUID(),
      event_type: params.event_type,
      correlation_id: params.correlation_id,
      payload: structuredClone(params.payload),
      state: "pending",
      attempt_count: 0,
      max_attempts: params.max_attempts ?? 5,
      next_attempt_at_ms: now,
      last_error: null,
      created_at_ms: now,
    };
    this.events.set(record.id, record);
    return structuredClone(record);
  }

  /** Computes bounded exponential backoff with deterministic optional jitter factor [0, 0.25]. */
  computeBackoffMs(attemptCount: number, jitterFactor: number = 0): number {
    const exp = this.baseBackoffMs * Math.pow(2, Math.max(0, attemptCount - 1));
    const bounded = Math.min(this.maxBackoffMs, exp);
    const safeJitter = Math.max(0, Math.min(0.25, jitterFactor));
    return Math.round(bounded * (1 + safeJitter));
  }

  async processDue(
    handler: OutboxHandler,
    nowMs: number = Date.now(),
    jitterFactor: number = 0,
  ): Promise<{ dispatched: number; retried: number; deadLettered: number }> {
    let dispatched = 0;
    let retried = 0;
    let deadLettered = 0;

    for (const event of this.events.values()) {
      if (event.state !== "pending" || event.next_attempt_at_ms > nowMs) {
        continue;
      }

      event.attempt_count += 1;
      try {
        await handler(structuredClone(event));
        event.state = "dispatched";
        event.last_error = null;
        dispatched += 1;
      } catch (err) {
        event.last_error = err instanceof Error ? err.message : "UNKNOWN_DISPATCH_ERROR";
        if (event.attempt_count >= event.max_attempts) {
          event.state = "dead_letter";
          deadLettered += 1;
        } else {
          event.next_attempt_at_ms = nowMs + this.computeBackoffMs(event.attempt_count, jitterFactor);
          retried += 1;
        }
      }
    }

    return { dispatched, retried, deadLettered };
  }

  /** Controlled operator replay of a dead-lettered event (Annex 08). */
  replayDeadLetter(eventId: string, nowMs: number = Date.now()): boolean {
    const event = this.events.get(eventId);
    if (!event || event.state !== "dead_letter") return false;
    event.state = "pending";
    event.attempt_count = 0;
    event.next_attempt_at_ms = nowMs;
    event.last_error = null;
    return true;
  }

  /** Directly marks an event as dead-lettered (e.g., after an external retry window expires). */
  markDeadLetter(eventId: string, errorMessage: string): boolean {
    const event = this.events.get(eventId);
    if (!event) return false;
    event.state = "dead_letter";
    event.attempt_count = Math.max(event.attempt_count + 1, event.max_attempts);
    event.last_error = errorMessage;
    return true;
  }

  getDeadLetterEvents(): OutboxEventRecord[] {
    return this.listByState("dead_letter");
  }

  getEvent(eventId: string): OutboxEventRecord | null {
    const ev = this.events.get(eventId);
    return ev ? structuredClone(ev) : null;
  }

  listByState(state: OutboxState): OutboxEventRecord[] {
    return [...this.events.values()]
      .filter((e) => e.state === state)
      .map((e) => structuredClone(e));
  }
}
