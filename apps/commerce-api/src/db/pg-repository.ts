import pg from "pg";
import type { CourierPolicyRule } from "@dff/contracts";
import type { AuditEventRecord, AuditPersistenceSink } from "../modules/audit/audit-service.js";
import type {
  InvexaChannel,
  InvexaParcelBillingRecord,
  InvexaReturnBillingRecord,
} from "../integrations/invexa/types.js";
import type { InvexaPersistenceSink } from "../integrations/invexa/invexa-billing-service.js";
import type { SqlQueryable, SqlQueryResult } from "./migration-runner.js";

/**
 * PostgreSQL Repository Adapter for DFF Extension Tables (V1.3 Sections 15, 16, 19 & Annex 03 + Invexa Guide v2).
 * - Uses pg.Pool with strictly parameterized SQL ($1..$n) — zero SQL string interpolation.
 * - Implements AuditPersistenceSink for append-only dff_audit_event writes.
 * - Implements InvexaPersistenceSink for crash-safe dff_invexa_parcel_billing & dff_invexa_return_billing durability.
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

export class DffPostgresRepository implements AuditPersistenceSink, InvexaPersistenceSink {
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

  async upsertInvexaParcelBilling(rec: InvexaParcelBillingRecord): Promise<void> {
    await this.db.query(
      `INSERT INTO dff_invexa_parcel_billing
        (order_id, parcel_id, channel, channel_order_id, issued_by, billing_status, external_number,
         invoice_date, external_url, taxable_paise, cgst_paise, sgst_paise, igst_paise, total_paise,
         points_used, points_value_paise, to_pay_paise, hold_for, locked_after_billing, delivered,
         undelivered, last_error_code, last_error_message, last_field_errors_json, retry_count,
         next_retry_at, dead_lettered, last_payload_json, bills_json, updated_at)
       VALUES (
         $1, $2, $3, $4, $5, $6, $7,
         $8::date, $9, $10, $11, $12, $13, $14,
         $15, $16, $17, $18, $19, $20,
         $21, $22, $23, $24::jsonb, $25,
         $26::timestamptz, $27, $28::jsonb, $29::jsonb, $30::timestamptz
       )
       ON CONFLICT (order_id, parcel_id)
       DO UPDATE SET
         channel = EXCLUDED.channel,
         channel_order_id = EXCLUDED.channel_order_id,
         issued_by = EXCLUDED.issued_by,
         billing_status = EXCLUDED.billing_status,
         external_number = EXCLUDED.external_number,
         invoice_date = EXCLUDED.invoice_date,
         external_url = EXCLUDED.external_url,
         taxable_paise = EXCLUDED.taxable_paise,
         cgst_paise = EXCLUDED.cgst_paise,
         sgst_paise = EXCLUDED.sgst_paise,
         igst_paise = EXCLUDED.igst_paise,
         total_paise = EXCLUDED.total_paise,
         points_used = EXCLUDED.points_used,
         points_value_paise = EXCLUDED.points_value_paise,
         to_pay_paise = EXCLUDED.to_pay_paise,
         hold_for = EXCLUDED.hold_for,
         locked_after_billing = EXCLUDED.locked_after_billing,
         delivered = EXCLUDED.delivered,
         undelivered = EXCLUDED.undelivered,
         last_error_code = EXCLUDED.last_error_code,
         last_error_message = EXCLUDED.last_error_message,
         last_field_errors_json = EXCLUDED.last_field_errors_json,
         retry_count = EXCLUDED.retry_count,
         next_retry_at = EXCLUDED.next_retry_at,
         dead_lettered = EXCLUDED.dead_lettered,
         last_payload_json = EXCLUDED.last_payload_json,
         bills_json = EXCLUDED.bills_json,
         updated_at = EXCLUDED.updated_at`,
      [
        rec.order_id,
        rec.parcel_id,
        rec.channel,
        rec.channel_order_id,
        rec.issued_by,
        rec.billing_status,
        rec.external_number,
        rec.invoice_date,
        rec.external_url,
        rec.taxable_paise,
        rec.cgst_paise,
        rec.sgst_paise,
        rec.igst_paise,
        rec.total_paise,
        rec.points_used,
        rec.points_value_paise,
        rec.to_pay_paise,
        rec.hold_for,
        rec.locked_after_billing,
        rec.delivered,
        rec.undelivered,
        rec.last_error_code,
        rec.last_error_message,
        JSON.stringify(rec.last_field_errors),
        rec.retry_count,
        rec.next_retry_at,
        rec.dead_lettered,
        rec.last_payload ? JSON.stringify(rec.last_payload) : null,
        JSON.stringify(rec.bills),
        rec.updated_at,
      ],
    );
  }

  async listInvexaParcelBillings(): Promise<InvexaParcelBillingRecord[]> {
    const res: SqlQueryResult<{
      order_id: string;
      parcel_id: string;
      channel: InvexaChannel;
      channel_order_id: string | null;
      issued_by: "invexa" | "website";
      billing_status: InvexaParcelBillingRecord["billing_status"];
      external_number: string | null;
      invoice_date: string | Date | null;
      external_url: string | null;
      taxable_paise: string | number;
      cgst_paise: string | number;
      sgst_paise: string | number;
      igst_paise: string | number;
      total_paise: string | number;
      points_used: number;
      points_value_paise: string | number;
      to_pay_paise: string | number;
      hold_for: InvexaParcelBillingRecord["hold_for"] | null;
      locked_after_billing: boolean;
      delivered: boolean;
      undelivered: boolean;
      last_error_code: string | null;
      last_error_message: string | null;
      last_field_errors_json: InvexaParcelBillingRecord["last_field_errors"] | null;
      retry_count: number;
      next_retry_at: string | Date | null;
      dead_lettered: boolean;
      last_payload_json: InvexaParcelBillingRecord["last_payload"] | null;
      bills_json: InvexaParcelBillingRecord["bills"] | null;
      updated_at: string | Date;
    }> = await this.db.query(
      `SELECT order_id, parcel_id, channel, channel_order_id, issued_by, billing_status, external_number,
              invoice_date, external_url, taxable_paise, cgst_paise, sgst_paise, igst_paise, total_paise,
              points_used, points_value_paise, to_pay_paise, hold_for, locked_after_billing, delivered,
              undelivered, last_error_code, last_error_message, last_field_errors_json, retry_count,
              next_retry_at, dead_lettered, last_payload_json, bills_json, updated_at
       FROM dff_invexa_parcel_billing
       ORDER BY updated_at DESC`,
    );

    return res.rows.map((r) => {
      const updatedIso =
        r.updated_at instanceof Date ? r.updated_at.toISOString() : String(r.updated_at);
      return {
        key: `${r.order_id}::${r.parcel_id}`,
        order_id: r.order_id,
        parcel_id: r.parcel_id,
        channel: r.channel,
        channel_order_id: r.channel_order_id,
        issued_by: r.issued_by,
        billing_status: r.billing_status,
        external_number: r.external_number,
        invoice_date:
          r.invoice_date instanceof Date
            ? r.invoice_date.toISOString().slice(0, 10)
            : r.invoice_date,
        external_url: r.external_url,
        taxable_paise: Number(r.taxable_paise),
        cgst_paise: Number(r.cgst_paise),
        sgst_paise: Number(r.sgst_paise),
        igst_paise: Number(r.igst_paise),
        total_paise: Number(r.total_paise),
        points_used: Number(r.points_used),
        points_value_paise: Number(r.points_value_paise),
        to_pay_paise: Number(r.to_pay_paise),
        hold_for: r.hold_for ?? [],
        locked_after_billing: Boolean(r.locked_after_billing),
        delivered: Boolean(r.delivered),
        undelivered: Boolean(r.undelivered),
        last_error_code: r.last_error_code,
        last_error_message: r.last_error_message,
        last_field_errors: r.last_field_errors_json ?? [],
        retry_count: Number(r.retry_count),
        next_retry_at:
          r.next_retry_at instanceof Date ? r.next_retry_at.toISOString() : r.next_retry_at,
        first_attempt_at: updatedIso,
        dead_lettered: Boolean(r.dead_lettered),
        last_payload: r.last_payload_json ?? null,
        bills: r.bills_json ?? [],
        updated_at: updatedIso,
      };
    });
  }

  async upsertInvexaReturnBilling(rec: InvexaReturnBillingRecord): Promise<void> {
    await this.db.query(
      `INSERT INTO dff_invexa_return_billing
        (return_id, order_id, parcel_id, issued_by, status, credit_note_number, credit_note_date,
         invoice_number, external_url, taxable_paise, cgst_paise, sgst_paise, igst_paise, total_paise,
         points_returned, points_taken_back, points_balance, refund_paise, refund_method,
         refund_reference, error_code, error_message, last_payload_json, updated_at)
       VALUES (
         $1, $2, $3, $4, $5, $6, $7::date,
         $8, $9, $10, $11, $12, $13, $14,
         $15, $16, $17, $18, $19,
         $20, $21, $22, $23::jsonb, $24::timestamptz
       )
       ON CONFLICT (return_id)
       DO UPDATE SET
         issued_by = EXCLUDED.issued_by,
         status = EXCLUDED.status,
         credit_note_number = EXCLUDED.credit_note_number,
         credit_note_date = EXCLUDED.credit_note_date,
         invoice_number = EXCLUDED.invoice_number,
         external_url = EXCLUDED.external_url,
         taxable_paise = EXCLUDED.taxable_paise,
         cgst_paise = EXCLUDED.cgst_paise,
         sgst_paise = EXCLUDED.sgst_paise,
         igst_paise = EXCLUDED.igst_paise,
         total_paise = EXCLUDED.total_paise,
         points_returned = EXCLUDED.points_returned,
         points_taken_back = EXCLUDED.points_taken_back,
         points_balance = EXCLUDED.points_balance,
         refund_paise = EXCLUDED.refund_paise,
         refund_method = EXCLUDED.refund_method,
         refund_reference = EXCLUDED.refund_reference,
         error_code = EXCLUDED.error_code,
         error_message = EXCLUDED.error_message,
         last_payload_json = EXCLUDED.last_payload_json,
         updated_at = EXCLUDED.updated_at`,
      [
        rec.return_id,
        rec.order_id,
        rec.parcel_id,
        rec.issued_by,
        rec.status,
        rec.credit_note_number,
        rec.credit_note_date,
        rec.invoice_number,
        rec.external_url,
        rec.taxable_paise,
        rec.cgst_paise,
        rec.sgst_paise,
        rec.igst_paise,
        rec.total_paise,
        rec.points_returned,
        rec.points_taken_back,
        rec.points_balance,
        rec.refund_paise,
        rec.refund_method,
        rec.refund_reference,
        rec.error_code,
        rec.error_message,
        rec.last_payload ? JSON.stringify(rec.last_payload) : null,
        rec.updated_at,
      ],
    );
  }

  async listInvexaReturnBillings(): Promise<InvexaReturnBillingRecord[]> {
    const res: SqlQueryResult<{
      return_id: string;
      order_id: string;
      parcel_id: string;
      issued_by: "invexa" | "website";
      status: InvexaReturnBillingRecord["status"];
      credit_note_number: string | null;
      credit_note_date: string | Date | null;
      invoice_number: string | null;
      external_url: string | null;
      taxable_paise: string | number;
      cgst_paise: string | number;
      sgst_paise: string | number;
      igst_paise: string | number;
      total_paise: string | number;
      points_returned: number;
      points_taken_back: number;
      points_balance: number;
      refund_paise: string | number;
      refund_method: InvexaReturnBillingRecord["refund_method"];
      refund_reference: string | null;
      error_code: string | null;
      error_message: string | null;
      last_payload_json: InvexaReturnBillingRecord["last_payload"] | null;
      updated_at: string | Date;
    }> = await this.db.query(
      `SELECT return_id, order_id, parcel_id, issued_by, status, credit_note_number, credit_note_date,
              invoice_number, external_url, taxable_paise, cgst_paise, sgst_paise, igst_paise, total_paise,
              points_returned, points_taken_back, points_balance, refund_paise, refund_method,
              refund_reference, error_code, error_message, last_payload_json, updated_at
       FROM dff_invexa_return_billing
       ORDER BY updated_at DESC`,
    );

    return res.rows.map((r) => ({
      return_id: r.return_id,
      order_id: r.order_id,
      parcel_id: r.parcel_id,
      issued_by: r.issued_by,
      status: r.status,
      credit_note_number: r.credit_note_number,
      credit_note_date:
        r.credit_note_date instanceof Date
          ? r.credit_note_date.toISOString().slice(0, 10)
          : r.credit_note_date,
      invoice_number: r.invoice_number,
      external_url: r.external_url,
      taxable_paise: Number(r.taxable_paise),
      cgst_paise: Number(r.cgst_paise),
      sgst_paise: Number(r.sgst_paise),
      igst_paise: Number(r.igst_paise),
      total_paise: Number(r.total_paise),
      points_returned: Number(r.points_returned),
      points_taken_back: Number(r.points_taken_back),
      points_balance: Number(r.points_balance),
      refund_paise: Number(r.refund_paise),
      refund_method: r.refund_method,
      refund_reference: r.refund_reference,
      error_code: r.error_code,
      error_message: r.error_message,
      last_payload: r.last_payload_json ?? null,
      updated_at: r.updated_at instanceof Date ? r.updated_at.toISOString() : String(r.updated_at),
    }));
  }
}
