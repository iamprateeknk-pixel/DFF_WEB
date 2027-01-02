import pg from "pg";
import type { CourierPolicyRule, MarketplaceChannelCode } from "@dff/contracts";
import type { AuditEventRecord, AuditPersistenceSink } from "../modules/audit/audit-service.js";
import type {
  InvexaChannel,
  InvexaParcelBillingRecord,
  InvexaReturnBillingRecord,
} from "../integrations/invexa/types.js";
import type { InvexaPersistenceSink } from "../integrations/invexa/invexa-billing-service.js";
import type { MarketplacePersistenceSink } from "../modules/marketplace/marketplace-hub-service.js";
import type {
  MarketplaceChannelConfig,
  MarketplaceOrderRecord,
  MarketplaceReturnRecord,
  MarketplaceSettlementRecord,
  MarketplaceSkuListing,
} from "../modules/marketplace/types.js";
import type { SqlQueryable, SqlQueryResult } from "./migration-runner.js";

/**
 * PostgreSQL Repository Adapter for DFF Extension Tables (V1.3 Sections 15, 16, 19 & Annex 03 + Marketplace 0003 + Invexa 0004).
 * - Uses pg.Pool with strictly parameterized SQL ($1..$n) — zero SQL string interpolation.
 * - Implements AuditPersistenceSink, InvexaPersistenceSink & MarketplacePersistenceSink.
 * - Provides health probe, courier policy sync, quote/attempt/invoice/outbox/loyalty/marketplace/invexa persistence.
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

export class DffPostgresRepository
  implements AuditPersistenceSink, InvexaPersistenceSink, MarketplacePersistenceSink
{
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
        (order_id, parcel_id, channel, channel_order_id, channel_invoice_number, channel_invoice_date,
         channel_self_ship, buyer_name, buyer_gstin, issued_by, billing_status, external_number,
         invoice_date, external_url, taxable_paise, cgst_paise, sgst_paise, igst_paise, total_paise,
         points_used, points_value_paise, to_pay_paise, hold_for, locked_after_billing, delivered,
         undelivered, last_error_code, last_error_message, last_field_errors_json, retry_count,
         next_retry_at, dead_lettered, last_payload_json, bills_json, updated_at)
       VALUES (
         $1, $2, $3, $4, $5, $6::date,
         $7, $8, $9, $10, $11, $12,
         $13::date, $14, $15, $16, $17, $18, $19,
         $20, $21, $22, $23, $24, $25,
         $26, $27, $28, $29::jsonb, $30,
         $31::timestamptz, $32, $33::jsonb, $34::jsonb, $35::timestamptz
       )
       ON CONFLICT (order_id, parcel_id)
       DO UPDATE SET
         channel = EXCLUDED.channel,
         channel_order_id = EXCLUDED.channel_order_id,
         channel_invoice_number = EXCLUDED.channel_invoice_number,
         channel_invoice_date = EXCLUDED.channel_invoice_date,
         channel_self_ship = EXCLUDED.channel_self_ship,
         buyer_name = EXCLUDED.buyer_name,
         buyer_gstin = EXCLUDED.buyer_gstin,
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
        rec.channel_invoice_number,
        rec.channel_invoice_date,
        rec.channel_self_ship,
        rec.buyer_name,
        rec.buyer_gstin,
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
      channel_invoice_number: string | null;
      channel_invoice_date: string | Date | null;
      channel_self_ship: boolean | null;
      buyer_name: string | null;
      buyer_gstin: string | null;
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
      `SELECT order_id, parcel_id, channel, channel_order_id, channel_invoice_number, channel_invoice_date,
              channel_self_ship, buyer_name, buyer_gstin, issued_by, billing_status, external_number,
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
        channel_invoice_number: r.channel_invoice_number ?? null,
        channel_invoice_date:
          r.channel_invoice_date instanceof Date
            ? r.channel_invoice_date.toISOString().slice(0, 10)
            : (r.channel_invoice_date ?? null),
        channel_self_ship: Boolean(r.channel_self_ship),
        buyer_name: r.buyer_name ?? null,
        buyer_gstin: r.buyer_gstin ?? null,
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
         channel_credit_note_number, channel_credit_note_date,
         invoice_number, external_url, taxable_paise, cgst_paise, sgst_paise, igst_paise, total_paise,
         points_returned, points_taken_back, points_balance, refund_paise, refund_method,
         refund_reference, error_code, error_message, last_payload_json, updated_at)
       VALUES (
         $1, $2, $3, $4, $5, $6, $7::date,
         $8, $9::date,
         $10, $11, $12, $13, $14, $15, $16,
         $17, $18, $19, $20, $21,
         $22, $23, $24, $25::jsonb, $26::timestamptz
       )
       ON CONFLICT (return_id)
       DO UPDATE SET
         issued_by = EXCLUDED.issued_by,
         status = EXCLUDED.status,
         credit_note_number = EXCLUDED.credit_note_number,
         credit_note_date = EXCLUDED.credit_note_date,
         channel_credit_note_number = EXCLUDED.channel_credit_note_number,
         channel_credit_note_date = EXCLUDED.channel_credit_note_date,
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
        rec.channel_credit_note_number,
        rec.channel_credit_note_date,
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
      channel_credit_note_number: string | null;
      channel_credit_note_date: string | Date | null;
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
              channel_credit_note_number, channel_credit_note_date,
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
      channel_credit_note_number: r.channel_credit_note_number ?? null,
      channel_credit_note_date:
        r.channel_credit_note_date instanceof Date
          ? r.channel_credit_note_date.toISOString().slice(0, 10)
          : (r.channel_credit_note_date ?? null),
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

  // =========================================================================
  // Migration 0003: Omnichannel Marketplace & Quick-Commerce Hub Persistence
  // =========================================================================

  async upsertMarketplaceChannel(cfg: MarketplaceChannelConfig): Promise<void> {
    await this.db.query(
      `INSERT INTO dff_marketplace_channel
        (channel_code, display_name, operating_model, enabled, mode, seller_or_vendor_id,
         default_location_id, allocation_pct, safety_buffer_units, min_shelf_life_pct,
         commission_bps, tcs_bps, tds_bps, auto_stock_sync, auto_invoice_on_pack,
         masked_credential, last_synced_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17::timestamptz, $18::timestamptz)
       ON CONFLICT (channel_code)
       DO UPDATE SET
         display_name = EXCLUDED.display_name,
         operating_model = EXCLUDED.operating_model,
         enabled = EXCLUDED.enabled,
         mode = EXCLUDED.mode,
         seller_or_vendor_id = EXCLUDED.seller_or_vendor_id,
         default_location_id = EXCLUDED.default_location_id,
         allocation_pct = EXCLUDED.allocation_pct,
         safety_buffer_units = EXCLUDED.safety_buffer_units,
         min_shelf_life_pct = EXCLUDED.min_shelf_life_pct,
         commission_bps = EXCLUDED.commission_bps,
         tcs_bps = EXCLUDED.tcs_bps,
         tds_bps = EXCLUDED.tds_bps,
         auto_stock_sync = EXCLUDED.auto_stock_sync,
         auto_invoice_on_pack = EXCLUDED.auto_invoice_on_pack,
         masked_credential = EXCLUDED.masked_credential,
         last_synced_at = EXCLUDED.last_synced_at,
         updated_at = EXCLUDED.updated_at`,
      [
        cfg.channel,
        cfg.display_name,
        cfg.operating_model,
        cfg.enabled,
        cfg.mode,
        cfg.seller_or_vendor_id,
        cfg.default_location_id,
        cfg.allocation_pct,
        cfg.safety_buffer_units,
        cfg.min_shelf_life_pct,
        cfg.commission_bps,
        cfg.tcs_bps,
        cfg.tds_bps,
        cfg.auto_stock_sync,
        cfg.auto_invoice_on_pack,
        cfg.masked_credential,
        cfg.last_synced_at,
        cfg.updated_at,
      ],
    );
  }

  async listMarketplaceChannels(): Promise<
    Array<Partial<MarketplaceChannelConfig> & { channel: MarketplaceChannelCode }>
  > {
    const res: SqlQueryResult<{
      channel_code: MarketplaceChannelCode;
      enabled: boolean;
      mode: MarketplaceChannelConfig["mode"];
      seller_or_vendor_id: string | null;
      default_location_id: string;
      allocation_pct: number;
      safety_buffer_units: number;
      min_shelf_life_pct: number;
      commission_bps: number;
      tcs_bps: number;
      tds_bps: number;
      auto_stock_sync: boolean;
      auto_invoice_on_pack: boolean;
      masked_credential: string;
      last_synced_at: string | Date | null;
      updated_at: string | Date;
    }> = await this.db.query(
      `SELECT channel_code, enabled, mode, seller_or_vendor_id, default_location_id,
              allocation_pct, safety_buffer_units, min_shelf_life_pct, commission_bps,
              tcs_bps, tds_bps, auto_stock_sync, auto_invoice_on_pack, masked_credential,
              last_synced_at, updated_at
       FROM dff_marketplace_channel`,
    );

    return res.rows.map((r) => ({
      channel: r.channel_code,
      enabled: Boolean(r.enabled),
      mode: r.mode,
      ...(r.seller_or_vendor_id ? { seller_or_vendor_id: r.seller_or_vendor_id } : {}),
      default_location_id: r.default_location_id,
      allocation_pct: Number(r.allocation_pct),
      safety_buffer_units: Number(r.safety_buffer_units),
      min_shelf_life_pct: Number(r.min_shelf_life_pct),
      commission_bps: Number(r.commission_bps),
      tcs_bps: Number(r.tcs_bps),
      tds_bps: Number(r.tds_bps),
      auto_stock_sync: Boolean(r.auto_stock_sync),
      auto_invoice_on_pack: Boolean(r.auto_invoice_on_pack),
      masked_credential: r.masked_credential,
      last_synced_at:
        r.last_synced_at instanceof Date ? r.last_synced_at.toISOString() : r.last_synced_at,
      updated_at: r.updated_at instanceof Date ? r.updated_at.toISOString() : String(r.updated_at),
    }));
  }

  async upsertMarketplaceListing(l: MarketplaceSkuListing): Promise<void> {
    await this.db.query(
      `INSERT INTO dff_marketplace_listing
        (id, channel_code, variant_id, internal_sku, external_listing_id, external_sku,
         ean_barcode, channel_mrp_paise, channel_price_paise, buffer_override_units,
         active, last_pushed_qty, sync_status, last_pushed_at, updated_at)
       VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::timestamptz, $15::timestamptz)
       ON CONFLICT (channel_code, variant_id)
       DO UPDATE SET
         internal_sku = EXCLUDED.internal_sku,
         external_listing_id = EXCLUDED.external_listing_id,
         external_sku = EXCLUDED.external_sku,
         ean_barcode = EXCLUDED.ean_barcode,
         channel_mrp_paise = EXCLUDED.channel_mrp_paise,
         channel_price_paise = EXCLUDED.channel_price_paise,
         buffer_override_units = EXCLUDED.buffer_override_units,
         active = EXCLUDED.active,
         last_pushed_qty = EXCLUDED.last_pushed_qty,
         sync_status = EXCLUDED.sync_status,
         last_pushed_at = EXCLUDED.last_pushed_at,
         updated_at = EXCLUDED.updated_at`,
      [
        l.id,
        l.channel,
        l.variant_id,
        l.internal_sku,
        l.external_listing_id,
        l.external_sku,
        l.ean_barcode,
        l.channel_mrp_paise,
        l.channel_price_paise,
        l.buffer_override_units,
        l.active,
        l.last_pushed_qty,
        l.sync_status,
        l.last_pushed_at,
        l.updated_at,
      ],
    );
  }

  async upsertMarketplaceOrder(o: MarketplaceOrderRecord): Promise<void> {
    await this.db.query(
      `INSERT INTO dff_marketplace_order
        (id, channel_code, order_type, external_order_id, status, buyer_name, buyer_gstin,
         buyer_state_code, dark_store_or_city, fulfillment_location_id, sla_dispatch_by,
         appointment_slot, asn_number, awb_number, courier_name, items_json,
         gross_amount_paise, tax_paise, commission_paise, shipping_fee_paise, tcs_paise,
         tds_paise, expected_net_payout_paise, invoice_id, invoice_number, challan_number,
         grn_received_qty, shortage_credit_note_number, created_at, updated_at)
       VALUES (
         $1::uuid, $2, $3, $4, $5, $6, $7,
         $8, $9, $10, $11::timestamptz,
         $12, $13, $14, $15, $16::jsonb,
         $17, $18, $19, $20, $21,
         $22, $23, $24, $25, $26,
         $27, $28, $29::timestamptz, $30::timestamptz
       )
       ON CONFLICT (channel_code, external_order_id)
       DO UPDATE SET
         status = EXCLUDED.status,
         appointment_slot = EXCLUDED.appointment_slot,
         asn_number = EXCLUDED.asn_number,
         awb_number = EXCLUDED.awb_number,
         courier_name = EXCLUDED.courier_name,
         items_json = EXCLUDED.items_json,
         gross_amount_paise = EXCLUDED.gross_amount_paise,
         tax_paise = EXCLUDED.tax_paise,
         commission_paise = EXCLUDED.commission_paise,
         shipping_fee_paise = EXCLUDED.shipping_fee_paise,
         tcs_paise = EXCLUDED.tcs_paise,
         tds_paise = EXCLUDED.tds_paise,
         expected_net_payout_paise = EXCLUDED.expected_net_payout_paise,
         invoice_id = EXCLUDED.invoice_id,
         invoice_number = EXCLUDED.invoice_number,
         challan_number = EXCLUDED.challan_number,
         grn_received_qty = EXCLUDED.grn_received_qty,
         shortage_credit_note_number = EXCLUDED.shortage_credit_note_number,
         updated_at = EXCLUDED.updated_at`,
      [
        o.id,
        o.channel,
        o.order_type,
        o.external_order_id,
        o.status,
        o.buyer_name,
        o.buyer_gstin,
        o.buyer_state_code,
        o.dark_store_or_city,
        o.fulfillment_location_id,
        o.sla_dispatch_by,
        o.appointment_slot,
        o.asn_number,
        o.awb_number,
        o.courier_name,
        JSON.stringify(o.items),
        o.gross_amount_paise,
        o.tax_paise,
        o.commission_paise,
        o.shipping_fee_paise,
        o.tcs_paise,
        o.tds_paise,
        o.expected_net_payout_paise,
        o.invoice_id,
        o.invoice_number,
        o.challan_number,
        o.grn_received_qty,
        o.shortage_credit_note_number,
        o.created_at,
        o.updated_at,
      ],
    );
  }

  async listMarketplaceOrders(): Promise<MarketplaceOrderRecord[]> {
    const res: SqlQueryResult<{
      id: string;
      channel_code: MarketplaceChannelCode;
      order_type: MarketplaceOrderRecord["order_type"];
      external_order_id: string;
      status: MarketplaceOrderRecord["status"];
      buyer_name: string;
      buyer_gstin: string | null;
      buyer_state_code: string;
      dark_store_or_city: string;
      fulfillment_location_id: string;
      sla_dispatch_by: string | Date;
      appointment_slot: string | null;
      asn_number: string | null;
      awb_number: string | null;
      courier_name: string | null;
      items_json: MarketplaceOrderRecord["items"];
      gross_amount_paise: string | number;
      tax_paise: string | number;
      commission_paise: string | number;
      shipping_fee_paise: string | number;
      tcs_paise: string | number;
      tds_paise: string | number;
      expected_net_payout_paise: string | number;
      invoice_id: string | null;
      invoice_number: string | null;
      challan_number: string | null;
      grn_received_qty: number | null;
      shortage_credit_note_number: string | null;
      created_at: string | Date;
      updated_at: string | Date;
    }> = await this.db.query(
      `SELECT id, channel_code, order_type, external_order_id, status, buyer_name, buyer_gstin,
              buyer_state_code, dark_store_or_city, fulfillment_location_id, sla_dispatch_by,
              appointment_slot, asn_number, awb_number, courier_name, items_json,
              gross_amount_paise, tax_paise, commission_paise, shipping_fee_paise, tcs_paise,
              tds_paise, expected_net_payout_paise, invoice_id, invoice_number, challan_number,
              grn_received_qty, shortage_credit_note_number, created_at, updated_at
       FROM dff_marketplace_order
       ORDER BY created_at DESC`,
    );

    return res.rows.map((r) => {
      const gross = Number(r.gross_amount_paise);
      const tax = Number(r.tax_paise);
      return {
        id: r.id,
        channel: r.channel_code,
        channel_name: r.channel_code,
        order_type: r.order_type,
        external_order_id: r.external_order_id,
        status: r.status,
        payment_mode: r.order_type === "b2b_po" ? "b2b_credit_30d" : "prepaid",
        buyer_name: r.buyer_name,
        buyer_gstin: r.buyer_gstin,
        buyer_state_code: r.buyer_state_code,
        dark_store_or_city: r.dark_store_or_city,
        shipping_address_line: r.dark_store_or_city,
        fulfillment_location_id: r.fulfillment_location_id,
        sla_dispatch_by:
          r.sla_dispatch_by instanceof Date ? r.sla_dispatch_by.toISOString() : String(r.sla_dispatch_by),
        appointment_slot: r.appointment_slot,
        asn_number: r.asn_number,
        awb_number: r.awb_number,
        courier_name: r.courier_name,
        items: r.items_json ?? [],
        gross_amount_paise: gross,
        taxable_value_paise: Math.max(0, gross - tax),
        tax_paise: tax,
        commission_paise: Number(r.commission_paise),
        shipping_fee_paise: Number(r.shipping_fee_paise),
        tcs_paise: Number(r.tcs_paise),
        tds_paise: Number(r.tds_paise),
        expected_net_payout_paise: Number(r.expected_net_payout_paise),
        invoice_id: r.invoice_id,
        invoice_number: r.invoice_number,
        challan_number: r.challan_number,
        grn_received_qty: r.grn_received_qty === null ? null : Number(r.grn_received_qty),
        shortage_credit_note_number: r.shortage_credit_note_number,
        reservation_ids: [],
        created_at: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
        updated_at: r.updated_at instanceof Date ? r.updated_at.toISOString() : String(r.updated_at),
      };
    });
  }

  async upsertMarketplaceSettlement(s: MarketplaceSettlementRecord): Promise<void> {
    await this.db.query(
      `INSERT INTO dff_marketplace_settlement
        (id, channel_code, settlement_batch_id, external_order_id, gross_amount_paise,
         commission_paise, shipping_fee_paise, tcs_paise, tds_paise, return_deduction_paise,
         expected_net_paise, settled_net_paise, variance_paise, bank_utr, status, reconciled_at)
       VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16::timestamptz)
       ON CONFLICT (channel_code, settlement_batch_id, external_order_id)
       DO UPDATE SET
         settled_net_paise = EXCLUDED.settled_net_paise,
         variance_paise = EXCLUDED.variance_paise,
         bank_utr = EXCLUDED.bank_utr,
         status = EXCLUDED.status,
         reconciled_at = EXCLUDED.reconciled_at`,
      [
        s.id,
        s.channel,
        s.settlement_batch_id,
        s.external_order_id,
        s.gross_amount_paise,
        s.commission_paise,
        s.shipping_fee_paise,
        s.tcs_paise,
        s.tds_paise,
        s.return_deduction_paise,
        s.expected_net_paise,
        s.settled_net_paise,
        s.variance_paise,
        s.bank_utr,
        s.status,
        s.reconciled_at,
      ],
    );
  }

  async listMarketplaceSettlements(): Promise<MarketplaceSettlementRecord[]> {
    const res: SqlQueryResult<{
      id: string;
      channel_code: MarketplaceChannelCode;
      settlement_batch_id: string;
      external_order_id: string;
      gross_amount_paise: string | number;
      commission_paise: string | number;
      shipping_fee_paise: string | number;
      tcs_paise: string | number;
      tds_paise: string | number;
      return_deduction_paise: string | number;
      expected_net_paise: string | number;
      settled_net_paise: string | number;
      variance_paise: string | number;
      bank_utr: string;
      status: MarketplaceSettlementRecord["status"];
      reconciled_at: string | Date;
    }> = await this.db.query(
      `SELECT id, channel_code, settlement_batch_id, external_order_id, gross_amount_paise,
              commission_paise, shipping_fee_paise, tcs_paise, tds_paise, return_deduction_paise,
              expected_net_paise, settled_net_paise, variance_paise, bank_utr, status, reconciled_at
       FROM dff_marketplace_settlement
       ORDER BY reconciled_at DESC`,
    );

    return res.rows.map((r) => ({
      id: r.id,
      channel: r.channel_code,
      settlement_batch_id: r.settlement_batch_id,
      external_order_id: r.external_order_id,
      gross_amount_paise: Number(r.gross_amount_paise),
      commission_paise: Number(r.commission_paise),
      shipping_fee_paise: Number(r.shipping_fee_paise),
      tcs_paise: Number(r.tcs_paise),
      tds_paise: Number(r.tds_paise),
      return_deduction_paise: Number(r.return_deduction_paise),
      expected_net_paise: Number(r.expected_net_paise),
      settled_net_paise: Number(r.settled_net_paise),
      variance_paise: Number(r.variance_paise),
      bank_utr: r.bank_utr,
      status: r.status,
      reconciled_at:
        r.reconciled_at instanceof Date ? r.reconciled_at.toISOString() : String(r.reconciled_at),
    }));
  }

  async insertMarketplaceReturn(rec: MarketplaceReturnRecord): Promise<void> {
    await this.db.query(
      `INSERT INTO dff_marketplace_return
        (id, channel_code, marketplace_order_id, external_order_id, internal_sku, quantity,
         return_type, warehouse_quarantine_id, auto_restocked, claim_ref, claim_status,
         credit_note_number, notes, created_at)
       VALUES ($1::uuid, $2, $3::uuid, $4, $5, $6, $7, $8, FALSE, $9, $10, $11, $12, $13::timestamptz)
       ON CONFLICT (id) DO NOTHING`,
      [
        rec.id,
        rec.channel,
        rec.marketplace_order_id,
        rec.external_order_id,
        rec.internal_sku,
        rec.quantity,
        rec.return_type,
        rec.warehouse_quarantine_id,
        rec.claim_ref,
        rec.claim_status,
        rec.credit_note_number,
        rec.notes,
        rec.created_at,
      ],
    );
  }

  async listMarketplaceReturns(): Promise<MarketplaceReturnRecord[]> {
    const res: SqlQueryResult<{
      id: string;
      channel_code: MarketplaceChannelCode;
      marketplace_order_id: string;
      external_order_id: string;
      internal_sku: string;
      quantity: number;
      return_type: MarketplaceReturnRecord["return_type"];
      warehouse_quarantine_id: string;
      claim_ref: string | null;
      claim_status: MarketplaceReturnRecord["claim_status"];
      credit_note_number: string | null;
      notes: string | null;
      created_at: string | Date;
    }> = await this.db.query(
      `SELECT id, channel_code, marketplace_order_id, external_order_id, internal_sku, quantity,
              return_type, warehouse_quarantine_id, claim_ref, claim_status, credit_note_number,
              notes, created_at
       FROM dff_marketplace_return
       ORDER BY created_at DESC`,
    );

    return res.rows.map((r) => ({
      id: r.id,
      channel: r.channel_code,
      marketplace_order_id: r.marketplace_order_id,
      external_order_id: r.external_order_id,
      internal_sku: r.internal_sku,
      quantity: Number(r.quantity),
      return_type: r.return_type,
      warehouse_quarantine_id: r.warehouse_quarantine_id,
      auto_restocked: false,
      claim_ref: r.claim_ref,
      claim_status: r.claim_status,
      credit_note_number: r.credit_note_number,
      notes: r.notes ?? "",
      created_at: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
    }));
  }
}
