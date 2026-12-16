import { randomUUID } from "node:crypto";

/**
 * Centralized Append-Only Audit Trail Service (V1.3 Section 19 & Annex 03)
 * - Records actor, realm, action, resource_type, resource_id, redacted before/after, reason, trace_id
 * - Automatically redacts secrets, OTPs, tokens, and masks PII phone/email fields
 * - Append-only (frozen records; never mutated or deleted)
 * - Optional async PostgreSQL persistence sink when DATABASE_URL is connected
 */

export type AuditRealm = "staff" | "customer" | "system";

export interface AppendAuditParams {
  actor_id: string;
  actor_realm: AuditRealm;
  action: string;
  resource_type: string;
  resource_id: string;
  reason?: string | null;
  trace_id?: string;
  before?: unknown;
  after?: unknown;
}

export interface AuditEventRecord {
  readonly id: string;
  readonly actor_id: string;
  readonly actor_realm: AuditRealm;
  readonly action: string;
  readonly resource_type: string;
  readonly resource_id: string;
  readonly reason: string | null;
  readonly trace_id: string;
  readonly before_redacted: unknown;
  readonly after_redacted: unknown;
  readonly created_at: string;
}

export interface AuditPersistenceSink {
  insertAuditEvent(event: AuditEventRecord): Promise<void>;
}

const SENSITIVE_KEY_PATTERN =
  /secret|password|token|otp|signature|auth_key|api_key|webhook|cookie|authorization/i;
const PHONE_KEY_PATTERN = /phone|mobile/i;
const EMAIL_KEY_PATTERN = /email/i;

function maskPhone(val: string): string {
  const digits = val.replace(/\D/g, "");
  if (digits.length < 4) return "***";
  return `${digits.slice(0, 2)}******${digits.slice(-2)}`;
}

function maskEmail(val: string): string {
  const at = val.indexOf("@");
  if (at <= 1) return "***@***";
  return `${val[0]}***@${val.slice(at + 1)}`;
}

export function redactForAudit(value: unknown, depth: number = 0): unknown {
  if (value === null || value === undefined) return null;
  if (depth > 5) return "[TRUNCATED_DEPTH]";
  if (typeof value !== "object") return value;
  if (Array.isArray(value)) {
    return value.map((item) => redactForAudit(item, depth + 1));
  }

  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEY_PATTERN.test(k)) {
      out[k] = "[REDACTED]";
    } else if (typeof v === "string" && PHONE_KEY_PATTERN.test(k)) {
      out[k] = maskPhone(v);
    } else if (typeof v === "string" && EMAIL_KEY_PATTERN.test(k)) {
      out[k] = maskEmail(v);
    } else {
      out[k] = redactForAudit(v, depth + 1);
    }
  }
  return out;
}

export class AuditTrailService {
  private readonly events: AuditEventRecord[] = [];
  private sink: AuditPersistenceSink | null = null;

  constructor(sink?: AuditPersistenceSink) {
    this.sink = sink ?? null;
  }

  attachSink(sink: AuditPersistenceSink): void {
    this.sink = sink;
  }

  record(params: AppendAuditParams): AuditEventRecord {
    const record: AuditEventRecord = Object.freeze({
      id: randomUUID(),
      actor_id: params.actor_id,
      actor_realm: params.actor_realm,
      action: params.action,
      resource_type: params.resource_type,
      resource_id: params.resource_id,
      reason: params.reason ?? null,
      trace_id: params.trace_id ?? `trc_${randomUUID().slice(0, 12)}`,
      before_redacted: params.before !== undefined ? redactForAudit(params.before) : null,
      after_redacted: params.after !== undefined ? redactForAudit(params.after) : null,
      created_at: new Date().toISOString(),
    });

    this.events.push(record);
    if (this.sink) {
      void this.sink.insertAuditEvent(record).catch(() => {
        // Non-blocking fallback: in-memory append-only buffer remains intact if DB temporarily drops
      });
    }
    return record;
  }

  list(filter?: {
    resource_type?: string;
    actor_id?: string;
    action_prefix?: string;
    limit?: number;
  }): ReadonlyArray<AuditEventRecord> {
    const limit = Math.min(Math.max(filter?.limit ?? 100, 1), 500);
    let list = [...this.events].reverse();
    if (filter?.resource_type) {
      list = list.filter((e) => e.resource_type === filter.resource_type);
    }
    if (filter?.actor_id) {
      list = list.filter((e) => e.actor_id === filter.actor_id);
    }
    if (filter?.action_prefix) {
      list = list.filter((e) => e.action.startsWith(filter.action_prefix!));
    }
    return list.slice(0, limit);
  }
}
