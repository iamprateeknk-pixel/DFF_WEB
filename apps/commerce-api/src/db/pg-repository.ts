import pg from "pg";
import type { CourierPolicyRule } from "@dff/contracts";
import type { AuditEventRecord, AuditPersistenceSink } from "../modules/audit/audit-service.js";
import type { SqlQueryable, SqlQueryResult } from "./migration-runner.js";

/**
 * PostgreSQL Repository Adapter for DFF Extension Tables (V1.3 Sections 15, 16, 19 & Annex 03).
 * - Uses pg.Pool with strictly parameterized SQL ($1..$n) — zero SQL string interpolation.
 * - Implements AuditPersistenceSink for append-only dff_audit_event writes.
 * - Provides health probe, courier policy sync, quote/attempt/invoice/outbox/loyalty persistence.
 */

const { Pool } = pg;

export function createPgPoolFromEnv(databaseUrl?: string): pg.Pool | null {
  const url = databaseUrl ?? process.env.DATABASE_URL;
  if (!url || !url.trim()) return null;
  return new Pool({
    connectionString: url,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 2_500,
  });
}

export class DffPostgresRepository implements AuditPersistenceSink {
  constructor(private readonly db: SqlQueryable) {}

  async ping(): Promise<boolean> {
    try {
      await this.db.query("SELECT 1 AS ok");
      return true;
    } catch {
      return false;
    }
  }

  async insertAuditEvent(event: AuditEventRecord): Promise<void> {
    await this.db.query(
      `INSERT INTO dff_audit_event
        (id, actor_id, actor_realm, action, resource_type, resource_id, reason, trace_id, before_json, after_json, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb, $11::timestamptz)
       ON CONFLICT (id) DO NOTHING`,
      [
        event.id,
        event.actor_id,
        event.actor_realm,
        event.action,
        event.resource_type,
        event.resource_id,
        event.reason,
        event.trace_id,
        JSON.stringify(event.before_redacted),
        JSON.stringify(event.after_redacted),
        event.created_at,
      ],
    );
  }

  async upsertCourierPolicy(rule: CourierPolicyRule): Promise<void> {
    await this.db.query(
      `INSERT INTO dff_courier_service
        (provider, provider_service_id, service_name, enabled, priority, cod_allowed, max_weight_g, max_freight_paise, excluded_states, excluded_pins, version, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW())
       ON CONFLICT (provider, provider_service_id)
       DO UPDATE SET
         service_name = EXCLUDED.service_name,
         enabled = EXCLUDED.enabled,
         priority = EXCLUDED.priority,
         cod_allowed = EXCLUDED.cod_allowed,
         max_weight_g = EXCLUDED.max_weight_g,
         max_freight_paise = EXCLUDED.max_freight_paise,
         excluded_states = EXCLUDED.excluded_states,
         excluded_pins = EXCLUDED.excluded_pins,
         version = EXCLUDED.version,
         updated_at = NOW()`,
      [
        rule.provider,
        rule.provider_service_id,
        rule.service_name,
        rule.enabled,
        rule.priority,
        rule.cod_allowed,
        rule.max_weight_g,
        rule.max_freight_paise,
        rule.excluded_states,
        rule.excluded_pins,
        rule.version,
      ],
    );
  }

  async listCourierPolicies(): Promise<CourierPolicyRule[]> {
    const res: SqlQueryResult<{
      provider: CourierPolicyRule["provider"];
      provider_service_id: string;
      service_name: string;
      enabled: boolean;
      priority: number;
      cod_allowed: boolean;
      max_weight_g: number | null;
      max_freight_paise: string | number | null;
      excluded_states: string[];
      excluded_pins: string[];
      version: string | number;
    }> = await this.db.query(
      `SELECT provider, provider_service_id, service_name, enabled, priority, cod_allowed,
              max_weight_g, max_freight_paise, excluded_states, excluded_pins, version
       FROM dff_courier_service
       ORDER BY priority ASC`,
    );

    return res.rows.map((r) => ({
      provider: r.provider,
      provider_service_id: r.provider_service_id,
      service_name: r.service_name,
      enabled: r.enabled,
      priority: Number(r.priority),
      cod_allowed: r.cod_allowed,
      max_weight_g: r.max_weight_g === null ? null : Number(r.max_weight_g),
      max_freight_paise: r.max_freight_paise === null ? null : Number(r.max_freight_paise),
      excluded_states: r.excluded_states ?? [],
      excluded_pins: r.excluded_pins ?? [],
      version: Number(r.version),
    }));
  }

  async insertOutboxEvent(params: {
    id: string;
    event_type: string;
    correlation_id: string;
    payload: unknown;
  }): Promise<void> {
    await this.db.query(
      `INSERT INTO dff_outbox_event (id, event_type, correlation_id, payload_json, state, attempt_count, next_attempt_at)
       VALUES ($1, $2, $3, $4::jsonb, 'pending', 0, NOW())
       ON CONFLICT (id) DO NOTHING`,
      [params.id, params.event_type, params.correlation_id, JSON.stringify(params.payload)],
    );
  }

  async insertInvoiceSnapshot(params: {
    id: string;
    order_id: string;
    fiscal_year: string;
    sequence_number: number;
    invoice_number: string;
    grand_total_paise: number;
    snapshot: unknown;
    issued_at: string;
  }): Promise<void> {
    await this.db.query(
      `INSERT INTO dff_invoice
        (id, order_id, fiscal_year, series_code, sequence_number, invoice_number, grand_total_paise, snapshot_json, issued_at)
       VALUES ($1, $2, $3, 'INV', $4, $5, $6, $7::jsonb, $8::timestamptz)
       ON CONFLICT (invoice_number) DO NOTHING`,
      [
        params.id,
        params.order_id,
        params.fiscal_year,
        params.sequence_number,
        params.invoice_number,
        params.grand_total_paise,
        JSON.stringify(params.snapshot),
        params.issued_at,
      ],
    );
  }

  async insertLoyaltyEntry(params: {
    id: string;
    customer_id: string;
    entry_type: "earn" | "redeem" | "reverse" | "expire";
    delta_points: number;
    reference_key: string;
    created_at: string;
  }): Promise<void> {
    await this.db.query(
      `INSERT INTO dff_loyalty_ledger (id, customer_id, entry_type, delta_points, reference_key, created_at)
       VALUES ($1, $2, $3, $4, $5, $6::timestamptz)
       ON CONFLICT (reference_key) DO NOTHING`,
      [
        params.id,
        params.customer_id,
        params.entry_type,
        params.delta_points,
        params.reference_key,
        params.created_at,
      ],
    );
  }
}
