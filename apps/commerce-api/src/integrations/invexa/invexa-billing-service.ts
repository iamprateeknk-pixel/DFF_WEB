import type { MarketplaceChannelCode } from "@dff/contracts";
import type { DurableOutboxWorker } from "../../modules/integration-hub/outbox-worker.js";
import { InvexaOneMockServer } from "./mock-invexa-server.js";
import { buildInvexaSignedHeaders } from "./signing.js";
import type {
  InvexaBillsResponse,
  InvexaCallName,
  InvexaCallResult,
  InvexaChannel,
  InvexaCheckResponse,
  InvexaDeliveredResponse,
  InvexaErrorBody,
  InvexaParcelBillingRecord,
  InvexaPointsBalanceResponse,
  InvexaPointsConfirmResponse,
  InvexaPointsHoldResponse,
  InvexaPointsReleaseResponse,
  InvexaReturnBillingRecord,
  InvexaReturnsRequest,
  InvexaReturnsResponse,
  InvexaShipmentsRequest,
  InvexaShipmentsResponse,
  InvexaUndeliveredRequest,
  InvexaUndeliveredResponse,
} from "./types.js";

/**
 * Production Invexa One Billing & Unified Loyalty Connector
 * Adheres strictly to Website_to_Invexa_One_Billing_Developer_Guide_v3.pdf:
 * - Controlled ONLY by INVEXA_BILLING_ENABLED (separate from stock sync switch!)
 * - Step 1 channels (website, blinkit, zepto, meesho) enabled by default;
 *   Step 2 [LATER] channels (amazon, flipkart) stay OFF by default until Step 2 goes live!
 * - Exact HMAC-SHA256 signing + 30s timeout + Section 9 retry schedule (10s, 30s, 2m, 10m, 30m -> 6h DLQ)
 * - Blocks /handover until billing_status === "billed" AND hold_for is empty
 * - Never sends legacy website-invoiced orders/returns to Invexa One
 * - Excludes Invexa-issued bills from website GSTR-1/Tally exports
 */

export const INVEXA_RETRY_DELAYS_MS = [
  10_000, // 10 s
  30_000, // 30 s
  120_000, // 2 min
  600_000, // 10 min
  1_800_000, // 30 min (repeated up to 6 hours)
] as const;

export const INVEXA_MAX_RETRY_WINDOW_MS = 6 * 60 * 60 * 1000; // 6 hours -> DLQ

export function mapMarketplaceCodeToInvexaChannel(
  code: MarketplaceChannelCode | "website",
): InvexaChannel | null {
  switch (code) {
    case "website":
      return "website";
    case "amazon_in":
      return "amazon";
    case "flipkart":
      return "flipkart";
    case "meesho":
      return "meesho";
    case "blinkit":
      return "blinkit";
    case "zepto":
      return "zepto";
    default:
      return null; // swiggy_instamart / jiomart require Invexa series approval first (Section 5)
  }
}

export interface InvexaFetchResponseLike {
  status: number;
  ok: boolean;
  json(): Promise<unknown>;
}

export type InvexaFetchLike = (
  url: string,
  init?: {
    method?: string;
    body?: string;
    signal?: AbortSignal;
    headers?: Record<string, string>;
  },
) => Promise<InvexaFetchResponseLike>;

export interface InvexaPersistenceSink {
  upsertInvexaParcelBilling(record: InvexaParcelBillingRecord): Promise<void>;
  upsertInvexaReturnBilling(record: InvexaReturnBillingRecord): Promise<void>;
}

export interface ActivePointsHoldRecord {
  order_id: string;
  phone: string;
  points: number;
  value_paise: number;
  held_until: string;
}

export interface InvexaBillingConfig {
  billingEnabled: boolean;
  invexaUrl?: string; // e.g. https://invexaretail.com/v1/channels/hooks/{company_id}/website
  invexaKey?: string;
  outbox?: DurableOutboxWorker;
  persistence?: InvexaPersistenceSink;
  mockServer?: InvexaOneMockServer;
  fetchImpl?: InvexaFetchLike;
}

export class InvexaBillingService {
  private billingEnabled: boolean;
  private invexaUrl: string;
  private invexaKey: string;
  private readonly outbox?: DurableOutboxWorker;
  private persistence?: InvexaPersistenceSink;
  private readonly fetchImpl: InvexaFetchLike;
  public readonly mockServer: InvexaOneMockServer;

  private readonly parcelRecords = new Map<string, InvexaParcelBillingRecord>();
  private readonly returnRecords = new Map<string, InvexaReturnBillingRecord>();
  private readonly activePointHolds = new Map<string, ActivePointsHoldRecord>();
  private readonly legacyWebsiteOrders = new Set<string>();
  // Guide v3 Two-Step Rollout (Pages 1, 8, 9, 11):
  // Step 1 channels are ready for launch; Step 2 [LATER] channels (amazon, flipkart) stay OFF by default
  // until Prateek confirms Invexa One Step 2 is live (otherwise duplicate invoice numbers could occur).
  private readonly channelBillingEnabled = new Map<InvexaChannel, boolean>([
    ["website", true],
    ["amazon", false],
    ["flipkart", false],
    ["blinkit", true],
    ["zepto", true],
    ["meesho", true],
    ["myntra", false],
    ["ajio", false],
    ["nykaa", false],
  ]);

  constructor(cfg: InvexaBillingConfig) {
    this.billingEnabled = cfg.billingEnabled;
    this.invexaUrl = (cfg.invexaUrl ?? "").trim().replace(/\/+$/, "");
    this.invexaKey = (cfg.invexaKey ?? "").trim();
    this.outbox = cfg.outbox;
    this.persistence = cfg.persistence;
    this.fetchImpl = cfg.fetchImpl ?? fetch;
    this.mockServer = cfg.mockServer ?? new InvexaOneMockServer(this.invexaKey || "mock-invexa-test-key");
  }

  attachPersistence(sink: InvexaPersistenceSink): void {
    this.persistence = sink;
  }

  /** Rehydrates saved Invexa parcel & return billing records from PostgreSQL on startup. */
  hydrateFromPersistence(data: {
    parcels: InvexaParcelBillingRecord[];
    returns: InvexaReturnBillingRecord[];
  }): void {
    for (const p of data.parcels) {
      this.parcelRecords.set(p.key, structuredClone(p));
    }
    for (const r of data.returns) {
      this.returnRecords.set(r.return_id, structuredClone(r));
    }
  }

  private persistParcel(rec: InvexaParcelBillingRecord): void {
    if (!this.persistence) return;
    void this.persistence.upsertInvexaParcelBilling(structuredClone(rec)).catch(() => undefined);
  }

  private persistReturn(rec: InvexaReturnBillingRecord): void {
    if (!this.persistence) return;
    void this.persistence.upsertInvexaReturnBilling(structuredClone(rec)).catch(() => undefined);
  }

  getActivePointsHold(orderId: string): ActivePointsHoldRecord | null {
    const h = this.activePointHolds.get(orderId);
    if (!h) return null;
    if (h.held_until && Date.parse(h.held_until) < Date.now()) {
      this.activePointHolds.delete(orderId);
      return null;
    }
    return structuredClone(h);
  }

  isBillingEnabled(): boolean {
    return this.billingEnabled;
  }

  setBillingEnabled(enabled: boolean): void {
    this.billingEnabled = enabled;
  }

  isLiveEndpointConfigured(): boolean {
    return Boolean(
      this.invexaUrl &&
        this.invexaKey &&
        !this.invexaKey.startsWith("replace-with-") &&
        !this.invexaUrl.includes("{company_id}"),
    );
  }

  getMode(): "live" | "mock" | "disabled" {
    if (!this.billingEnabled) return "disabled";
    return this.isLiveEndpointConfigured() ? "live" : "mock";
  }

  getMaskedKey(): string {
    const k = this.invexaKey;
    if (!k || k.startsWith("replace-with-")) return "mock-key (sandbox)";
    if (k.length <= 6) return "••••••";
    return `${k.slice(0, 4)}••••••••${k.slice(-2)}`;
  }

  setChannelBillingEnabled(channel: InvexaChannel, enabled: boolean): void {
    this.channelBillingEnabled.set(channel, enabled);
  }

  isChannelBillingEnabled(channel: InvexaChannel): boolean {
    return this.channelBillingEnabled.get(channel) ?? false;
  }

  getChannelBillingMatrix(): Record<InvexaChannel, boolean> {
    return Object.fromEntries(this.channelBillingEnabled.entries()) as Record<InvexaChannel, boolean>;
  }

  /** Marks a legacy order already invoiced by website (Section 3 & Test #12: NEVER send to Invexa One). */
  markLegacyWebsiteOrder(orderId: string): void {
    this.legacyWebsiteOrders.add(orderId);
  }

  isLegacyWebsiteOrder(orderId: string): boolean {
    return this.legacyWebsiteOrders.has(orderId);
  }

  getStatusSummary() {
    const parcels = [...this.parcelRecords.values()];
    const returns = [...this.returnRecords.values()];
    return {
      guide_version: "v3" as const,
      step2_later_channels: ["amazon", "flipkart"] as InvexaChannel[],
      billing_enabled: this.billingEnabled,
      mode: this.getMode(),
      endpoint_url: this.invexaUrl || "in-process://mock-invexa-one",
      masked_key: this.getMaskedKey(),
      channel_billing_enabled: this.getChannelBillingMatrix(),
      counts: {
        billed_parcels: parcels.filter((p) => p.billing_status === "billed").length,
        needs_attention_parcels: parcels.filter((p) => p.billing_status === "needs_attention").length,
        pending_retries: parcels.filter(
          (p) => p.billing_status === "needs_attention" && !p.dead_lettered && Boolean(p.next_retry_at),
        ).length,
        held_for_compliance: parcels.filter((p) => p.hold_for.length > 0).length,
        credited_returns: returns.filter((r) => r.status === "credited").length,
        dead_lettered: parcels.filter((p) => p.dead_lettered).length,
      },
      parcels: parcels.map((p) => structuredClone(p)),
      returns: returns.map((r) => structuredClone(r)),
    };
  }

  // =========================================================================
  // Core Signed Invexa One HTTP / Mock Transport (Section 4 & Section 9)
  // =========================================================================

  async callInvexa<T>(
    call: InvexaCallName,
    payload: unknown,
    nowMs: number = Date.now(),
  ): Promise<InvexaCallResult<T>> {
    const rawBody = JSON.stringify(payload);
    const activeKey = this.isLiveEndpointConfigured() ? this.invexaKey : this.mockServer.key;
    const headers = buildInvexaSignedHeaders(activeKey, rawBody, nowMs);

    if (!this.isLiveEndpointConfigured()) {
      const mockRes = this.mockServer.handleSignedCall({
        call,
        rawBody,
        headers,
        nowMs,
      });
      return {
        status: mockRes.status,
        ok: mockRes.status >= 200 && mockRes.status < 300,
        answer: mockRes.body as T | InvexaErrorBody,
      };
    }

    try {
      const res = await this.fetchImpl(`${this.invexaUrl}/${call}`, {
        method: "POST",
        body: rawBody,
        signal: AbortSignal.timeout(30_000),
        headers,
      });
      const answer = (await res.json().catch(() => ({
        code: `http_${res.status}`,
        message: `Non-JSON response from Invexa One (HTTP ${res.status})`,
        retryable: res.status >= 500 || res.status === 429,
      }))) as T | InvexaErrorBody;
      return {
        status: res.status,
        ok: res.ok,
        answer,
      };
    } catch (err) {
      return {
        status: 0,
        ok: false,
        network_error: true,
        answer: {
          code: "network_timeout",
          message: err instanceof Error ? err.message : "No answer from Invexa One within 30s timeout.",
          retryable: true,
        },
      };
    }
  }

  private isRetryableResult(res: InvexaCallResult<unknown>): boolean {
    if (res.network_error || res.status === 0 || res.status === 429 || res.status >= 500) {
      return true;
    }
    const errBody = res.answer as Partial<InvexaErrorBody>;
    return Boolean(errBody?.retryable);
  }

  private computeNextRetryMs(retryCount: number): number {
    const idx = Math.min(retryCount, INVEXA_RETRY_DELAYS_MS.length - 1);
    return INVEXA_RETRY_DELAYS_MS[idx]!;
  }

  private getOrInitParcelRecord(
    orderId: string,
    parcelId: string,
    channel: InvexaChannel = "website",
    channelOrderId: string | null = null,
  ): InvexaParcelBillingRecord {
    const key = `${orderId}::${parcelId}`;
    let rec = this.parcelRecords.get(key);
    if (!rec) {
      rec = {
        key,
        order_id: orderId,
        parcel_id: parcelId,
        channel,
        channel_order_id: channelOrderId,
        channel_invoice_number: null,
        channel_invoice_date: null,
        channel_self_ship: false,
        buyer_name: null,
        buyer_gstin: null,
        issued_by: "invexa",
        billing_status: "not_billed",
        external_number: null,
        invoice_date: null,
        external_url: null,
        taxable_paise: 0,
        cgst_paise: 0,
        sgst_paise: 0,
        igst_paise: 0,
        total_paise: 0,
        points_used: 0,
        points_value_paise: 0,
        to_pay_paise: 0,
        hold_for: [],
        locked_after_billing: false,
        delivered: false,
        undelivered: false,
        last_error_code: null,
        last_error_message: null,
        last_field_errors: [],
        retry_count: 0,
        next_retry_at: null,
        first_attempt_at: null,
        dead_lettered: false,
        last_payload: null,
        bills: [],
        updated_at: new Date().toISOString(),
      };
      this.parcelRecords.set(key, rec);
    }
    return rec;
  }

  getParcelBilling(orderId: string, parcelId: string): InvexaParcelBillingRecord | null {
    const rec = this.parcelRecords.get(`${orderId}::${parcelId}`);
    return rec ? structuredClone(rec) : null;
  }

  listParcelBillingsByOrder(orderId: string): InvexaParcelBillingRecord[] {
    return [...this.parcelRecords.values()]
      .filter((r) => r.order_id === orderId)
      .map((r) => structuredClone(r));
  }

  listAllParcelBillings(): InvexaParcelBillingRecord[] {
    return [...this.parcelRecords.values()].map((r) => structuredClone(r));
  }

  listAllReturnBillings(): InvexaReturnBillingRecord[] {
    return [...this.returnRecords.values()].map((r) => structuredClone(r));
  }

  getReturnBilling(returnId: string): InvexaReturnBillingRecord | null {
    const r = this.returnRecords.get(returnId);
    return r ? structuredClone(r) : null;
  }

  /**
   * Section 5 & Section 8 Gate:
   * Blocks /handover when INVEXA_BILLING_ENABLED=true unless parcel is Billed AND hold_for is empty!
   */
  canHandoverParcel(orderId: string, parcelId: string): {
    allowed: boolean;
    reason?: string;
    hold_for?: string[];
  } {
    if (!this.billingEnabled || this.legacyWebsiteOrders.has(orderId)) {
      return { allowed: true };
    }
    const rec = this.parcelRecords.get(`${orderId}::${parcelId}`);
    if (!rec || rec.billing_status !== "billed" || !rec.external_number) {
      return {
        allowed: false,
        reason:
          rec?.last_error_message
            ? `Parcel billing needs attention in Invexa One: ${rec.last_error_message}`
            : "Handover blocked: Invexa One GST invoice number must be saved before carrier handover.",
      };
    }
    if (rec.hold_for.length > 0) {
      return {
        allowed: false,
        hold_for: [...rec.hold_for],
        reason: `Handover blocked: Invexa One hold_for is pending (${rec.hold_for.join(", ")}). Complete in Invexa One and retry.`,
      };
    }
    return { allowed: true };
  }

  // =========================================================================
  // 1. Call check — Test connection & validate up to 200 SKUs
  // =========================================================================

  async checkSkus(skus: string[]): Promise<InvexaCallResult<InvexaCheckResponse>> {
    return this.callInvexa<InvexaCheckResponse>("check", { skus: skus.slice(0, 200) });
  }

  // =========================================================================
  // 2. Call shipments — Make GST Tax Invoice after /assign, before /handover
  // =========================================================================

  async billShipment(
    req: InvexaShipmentsRequest,
    nowMs: number = Date.now(),
  ): Promise<{
    ok: boolean;
    status: number;
    record: InvexaParcelBillingRecord;
    response?: InvexaShipmentsResponse;
    error?: InvexaErrorBody;
  }> {
    if (this.legacyWebsiteOrders.has(req.order_id)) {
      const rec = this.getOrInitParcelRecord(req.order_id, req.parcel_id, req.channel ?? "website", req.channel_order_id ?? null);
      rec.issued_by = "website";
      rec.last_error_code = "legacy_website_order";
      rec.last_error_message = "Order was already invoiced by website; never send to Invexa One.";
      return {
        ok: false,
        status: 409,
        record: structuredClone(rec),
        error: {
          code: "legacy_website_order",
          message: rec.last_error_message,
          retryable: false,
        },
      };
    }

    const channel: InvexaChannel = req.channel ?? "website";
    if (!this.isChannelBillingEnabled(channel)) {
      const rec = this.getOrInitParcelRecord(req.order_id, req.parcel_id, channel, req.channel_order_id ?? null);
      const isStep2 = channel === "amazon" || channel === "flipkart";
      rec.billing_status = "needs_attention";
      rec.last_error_code = "channel_billing_paused";
      rec.last_error_message = isStep2
        ? `Invexa billing for '${channel}' stays OFF by default until Invexa One Step 2 ([LATER]) goes live. Switch it ON in Finance → Invexa Channel Matrix once Step 2 is confirmed.`
        : `Invexa billing is paused for channel '${channel}' pending CA confirmation.`;
      return {
        ok: false,
        status: 409,
        record: structuredClone(rec),
        error: {
          code: "channel_billing_paused",
          message: rec.last_error_message,
          retryable: false,
        },
      };
    }

    const rec = this.getOrInitParcelRecord(
      req.order_id,
      req.parcel_id,
      channel,
      req.channel_order_id ?? null,
    );
    rec.channel_order_id = req.channel_order_id?.trim() || rec.channel_order_id;
    rec.channel_invoice_number = req.channel_invoice_number?.trim() || null;
    rec.channel_invoice_date = req.channel_invoice_date?.trim() || null;
    rec.channel_self_ship = Boolean(req.channel_self_ship);
    rec.buyer_name = req.customer?.name?.trim() || null;
    rec.buyer_gstin = req.customer?.gstin?.trim().toUpperCase() || null;
    rec.billing_status = "billing";
    rec.last_payload = structuredClone(req);
    if (!rec.first_attempt_at) rec.first_attempt_at = new Date(nowMs).toISOString();
    rec.updated_at = new Date(nowMs).toISOString();

    const res = await this.callInvexa<InvexaShipmentsResponse>("shipments", req, nowMs);
    if (res.ok) {
      const ans = res.answer as InvexaShipmentsResponse;
      rec.billing_status = "billed";
      rec.issued_by = "invexa";
      rec.external_number = ans.invoice_number;
      rec.invoice_date = ans.invoice_date;
      rec.external_url = ans.document_url;
      rec.taxable_paise = ans.taxable_paise;
      rec.cgst_paise = ans.cgst_paise;
      rec.sgst_paise = ans.sgst_paise;
      rec.igst_paise = ans.igst_paise;
      rec.total_paise = ans.total_paise;
      rec.points_used = ans.points_used ?? 0;
      rec.points_value_paise = ans.points_value_paise ?? 0;
      rec.to_pay_paise = ans.to_pay_paise ?? ans.total_paise;
      rec.hold_for = [...(ans.hold_for ?? [])];
      rec.locked_after_billing = true;
      rec.last_error_code = null;
      rec.last_error_message = null;
      rec.last_field_errors = [];
      rec.next_retry_at = null;
      rec.dead_lettered = false;
      rec.bills = [
        {
          kind: "invoice",
          number: ans.invoice_number,
          date: ans.invoice_date,
          taxable_paise: ans.taxable_paise,
          cgst_paise: ans.cgst_paise,
          sgst_paise: ans.sgst_paise,
          igst_paise: ans.igst_paise,
          total_paise: ans.total_paise,
          document_url: ans.document_url,
        },
      ];
      rec.updated_at = new Date(nowMs).toISOString();
      this.activePointHolds.delete(req.order_id);
      this.persistParcel(rec);
      return { ok: true, status: res.status, record: structuredClone(rec), response: ans };
    }

    const errBody = res.answer as InvexaErrorBody;
    rec.billing_status = "needs_attention";
    rec.last_error_code = errBody.code ?? `http_${res.status}`;
    rec.last_error_message = errBody.message ?? "Invexa One billing call failed.";
    rec.last_field_errors = errBody.fieldErrors ?? [];
    rec.updated_at = new Date(nowMs).toISOString();

    if (this.isRetryableResult(res)) {
      const elapsedMs = nowMs - Date.parse(rec.first_attempt_at);
      if (elapsedMs >= INVEXA_MAX_RETRY_WINDOW_MS) {
        rec.dead_lettered = true;
        rec.next_retry_at = null;
        const queued = this.outbox?.enqueue({
          event_type: "invexa.shipments.dlq",
          correlation_id: rec.key,
          payload: req,
          max_attempts: 1,
          now_ms: nowMs,
        });
        if (queued) {
          this.outbox?.markDeadLetter(queued.id, rec.last_error_message);
        }
      } else {
        const delayMs = this.computeNextRetryMs(rec.retry_count);
        rec.retry_count += 1;
        rec.next_retry_at = new Date(nowMs + delayMs).toISOString();
        this.outbox?.enqueue({
          event_type: "invexa.shipments.retry",
          correlation_id: rec.key,
          payload: req,
          max_attempts: 12,
          now_ms: nowMs,
        });
      }
    }

    this.persistParcel(rec);
    return { ok: false, status: res.status, record: structuredClone(rec), error: errBody };
  }

  /** Admin "Try again" button (Section 8) — sends exact saved payload with fresh timestamp & signature. */
  async retryParcelBilling(orderId: string, parcelId: string, nowMs: number = Date.now()) {
    const rec = this.parcelRecords.get(`${orderId}::${parcelId}`);
    if (!rec || !rec.last_payload) {
      return {
        ok: false,
        status: 404,
        error: { code: "no_saved_payload", message: "No prior Invexa shipment payload stored for this parcel.", retryable: false },
      };
    }
    return this.billShipment(rec.last_payload, nowMs);
  }

  /**
   * Section 9 Automated Retry Sweep:
   * Retries every parcel in `needs_attention` whose `next_retry_at <= nowMs` and is not dead-lettered.
   */
  async processDueRetries(nowMs: number = Date.now()): Promise<{
    attempted: number;
    billed: number;
    still_failing: number;
    dead_lettered: number;
  }> {
    let attempted = 0;
    let billed = 0;
    let stillFailing = 0;
    let deadLettered = 0;

    if (!this.billingEnabled) {
      return { attempted, billed, still_failing: stillFailing, dead_lettered: deadLettered };
    }

    const due = [...this.parcelRecords.values()].filter(
      (rec) =>
        rec.billing_status === "needs_attention" &&
        !rec.dead_lettered &&
        Boolean(rec.next_retry_at) &&
        Date.parse(rec.next_retry_at!) <= nowMs &&
        Boolean(rec.last_payload),
    );

    for (const rec of due) {
      attempted += 1;
      const res = await this.billShipment(rec.last_payload!, nowMs);
      if (res.ok) {
        billed += 1;
      } else if (res.record.dead_lettered) {
        deadLettered += 1;
      } else {
        stillFailing += 1;
      }
    }

    return { attempted, billed, still_failing: stillFailing, dead_lettered: deadLettered };
  }

  // =========================================================================
  // 3. Call delivered — Mark parcel delivered (Mandatory for COD tracking!)
  // =========================================================================

  async markDelivered(orderId: string, parcelId: string): Promise<InvexaCallResult<InvexaDeliveredResponse>> {
    const res = await this.callInvexa<InvexaDeliveredResponse>("delivered", {
      order_id: orderId,
      parcel_id: parcelId,
    });
    if (res.ok) {
      const rec = this.parcelRecords.get(`${orderId}::${parcelId}`);
      if (rec) {
        rec.delivered = true;
        rec.updated_at = new Date().toISOString();
        this.persistParcel(rec);
      }
    }
    return res;
  }

  // =========================================================================
  // 4. Call bills — Fetch fresh links & Invexa-staff-created bills (Section 6)
  // =========================================================================

  async fetchBills(orderId: string, parcelId: string): Promise<InvexaCallResult<InvexaBillsResponse>> {
    const res = await this.callInvexa<InvexaBillsResponse>("bills", {
      order_id: orderId,
      parcel_id: parcelId,
    });
    if (res.ok) {
      const ans = res.answer as InvexaBillsResponse;
      const rec = this.getOrInitParcelRecord(orderId, parcelId);
      rec.bills = structuredClone(ans.bills);
      const inv = ans.bills.find((b) => b.kind === "invoice");
      if (inv) {
        rec.billing_status = "billed";
        rec.external_number = inv.number;
        rec.invoice_date = inv.date;
        rec.external_url = inv.document_url;
        rec.taxable_paise = inv.taxable_paise;
        rec.cgst_paise = inv.cgst_paise;
        rec.sgst_paise = inv.sgst_paise;
        rec.igst_paise = inv.igst_paise;
        rec.total_paise = inv.total_paise;
      }
      if (ans.status === "delivered") rec.delivered = true;
      if (ans.status === "undelivered") rec.undelivered = true;
      rec.updated_at = new Date().toISOString();
      this.persistParcel(rec);
    }
    return res;
  }

  // =========================================================================
  // 5. Call returns — After warehouse QC decision ONLY (never while quarantined!)
  // =========================================================================

  async billReturn(req: InvexaReturnsRequest): Promise<{
    ok: boolean;
    status: number;
    record: InvexaReturnBillingRecord;
    response?: InvexaReturnsResponse;
    error?: InvexaErrorBody;
  }> {
    const nowIso = new Date().toISOString();
    const rec: InvexaReturnBillingRecord = this.returnRecords.get(req.return_id) ?? {
      return_id: req.return_id,
      order_id: req.order_id,
      parcel_id: req.parcel_id,
      issued_by: "invexa",
      status: "pending",
      credit_note_number: null,
      credit_note_date: null,
      channel_credit_note_number: req.channel_credit_note_number?.trim() || null,
      channel_credit_note_date: req.channel_credit_note_date?.trim() || null,
      invoice_number: null,
      external_url: null,
      taxable_paise: 0,
      cgst_paise: 0,
      sgst_paise: 0,
      igst_paise: 0,
      total_paise: 0,
      points_returned: 0,
      points_taken_back: 0,
      points_balance: 0,
      refund_paise: 0,
      refund_method: req.refund_method,
      refund_reference: req.refund_reference ?? null,
      error_code: null,
      error_message: null,
      last_payload: structuredClone(req),
      updated_at: nowIso,
    };
    rec.channel_credit_note_number = req.channel_credit_note_number?.trim() || rec.channel_credit_note_number;
    rec.channel_credit_note_date = req.channel_credit_note_date?.trim() || rec.channel_credit_note_date;
    rec.last_payload = structuredClone(req);
    this.returnRecords.set(req.return_id, rec);

    if (this.legacyWebsiteOrders.has(req.order_id)) {
      rec.issued_by = "website";
      rec.status = "needs_attention";
      rec.error_code = "legacy_website_order";
      rec.error_message = "Order was invoiced by website; issue credit note locally on website, not in Invexa One.";
      this.persistReturn(rec);
      return {
        ok: false,
        status: 409,
        record: structuredClone(rec),
        error: { code: "legacy_website_order", message: rec.error_message, retryable: false },
      };
    }

    const res = await this.callInvexa<InvexaReturnsResponse>("returns", req);
    if (res.ok) {
      const ans = res.answer as InvexaReturnsResponse;
      rec.status = "credited";
      rec.credit_note_number = ans.credit_note_number;
      rec.credit_note_date = ans.credit_note_date;
      rec.invoice_number = ans.invoice_number;
      rec.external_url = ans.document_url;
      rec.taxable_paise = ans.taxable_paise;
      rec.cgst_paise = ans.cgst_paise;
      rec.sgst_paise = ans.sgst_paise;
      rec.igst_paise = ans.igst_paise;
      rec.total_paise = ans.total_paise;
      rec.points_returned = ans.points_returned;
      rec.points_taken_back = ans.points_taken_back;
      rec.points_balance = ans.points_balance;
      rec.refund_paise = ans.refund_paise;
      rec.error_code = null;
      rec.error_message = null;
      rec.updated_at = new Date().toISOString();

      // Attach credit note to parcel bills cache
      const parcelRec = this.parcelRecords.get(`${req.order_id}::${req.parcel_id}`);
      if (parcelRec && !parcelRec.bills.some((b) => b.number === ans.credit_note_number)) {
        parcelRec.bills.push({
          kind: "credit_note",
          number: ans.credit_note_number,
          date: ans.credit_note_date,
          taxable_paise: ans.taxable_paise,
          cgst_paise: ans.cgst_paise,
          sgst_paise: ans.sgst_paise,
          igst_paise: ans.igst_paise,
          total_paise: ans.total_paise,
          document_url: ans.document_url,
        });
        this.persistParcel(parcelRec);
      }
      this.persistReturn(rec);
      return { ok: true, status: res.status, record: structuredClone(rec), response: ans };
    }

    const errBody = res.answer as InvexaErrorBody;
    rec.status = "needs_attention";
    rec.error_code = errBody.code ?? `http_${res.status}`;
    rec.error_message = errBody.message ?? "Invexa return call failed.";
    rec.updated_at = new Date().toISOString();
    this.persistReturn(rec);
    return { ok: false, status: res.status, record: structuredClone(rec), error: errBody };
  }

  // =========================================================================
  // 6. Call undelivered — RTO or cancelled-after-invoice (credits full invoice!)
  // =========================================================================

  async markUndelivered(
    req: InvexaUndeliveredRequest,
  ): Promise<InvexaCallResult<InvexaUndeliveredResponse>> {
    const res = await this.callInvexa<InvexaUndeliveredResponse>("undelivered", req);
    if (res.ok) {
      const ans = res.answer as InvexaUndeliveredResponse;
      const parcelRec = this.parcelRecords.get(`${req.order_id}::${req.parcel_id}`);
      if (parcelRec) {
        parcelRec.undelivered = true;
        if (!parcelRec.bills.some((b) => b.number === ans.credit_note_number)) {
          parcelRec.bills.push({
            kind: "credit_note",
            number: ans.credit_note_number,
            date: ans.credit_note_date,
            taxable_paise: ans.taxable_paise,
            cgst_paise: ans.cgst_paise,
            sgst_paise: ans.sgst_paise,
            igst_paise: ans.igst_paise,
            total_paise: ans.total_paise,
            document_url: ans.document_url,
          });
        }
        parcelRec.updated_at = new Date().toISOString();
        this.persistParcel(parcelRec);
      }
    }
    return res;
  }

  // =========================================================================
  // 7–10. Unified Real-Time Reward Points Calls (Website + All 6 Stores)
  // =========================================================================

  async getPointsBalance(phone: string, goodsTotalPaise?: number) {
    return this.callInvexa<InvexaPointsBalanceResponse>("points/balance", {
      phone: phone.replace(/\D/g, "").slice(-10),
      ...(goodsTotalPaise !== undefined ? { goods_total_paise: goodsTotalPaise } : {}),
    });
  }

  async holdPoints(params: {
    order_id: string;
    phone: string;
    points: number;
    goods_total_paise: number;
  }) {
    const cleanPhone = params.phone.replace(/\D/g, "").slice(-10);
    const res = await this.callInvexa<InvexaPointsHoldResponse>("points/hold", {
      order_id: params.order_id,
      phone: cleanPhone,
      points: Math.floor(params.points),
      goods_total_paise: Math.round(params.goods_total_paise),
    });
    if (res.ok && "value_paise" in res.answer) {
      this.activePointHolds.set(params.order_id, {
        order_id: params.order_id,
        phone: cleanPhone,
        points: res.answer.points,
        value_paise: res.answer.value_paise,
        held_until: res.answer.held_until,
      });
    }
    return res;
  }

  async confirmPoints(orderId: string) {
    const res = await this.callInvexa<InvexaPointsConfirmResponse>("points/confirm", {
      order_id: orderId,
    });
    if (res.ok && "held_until" in res.answer) {
      const existing = this.activePointHolds.get(orderId);
      if (existing) {
        existing.held_until = res.answer.held_until;
      }
    }
    return res;
  }

  async releasePoints(orderId: string) {
    const res = await this.callInvexa<InvexaPointsReleaseResponse>("points/release", {
      order_id: orderId,
    });
    if (res.ok) {
      this.activePointHolds.delete(orderId);
    }
    return res;
  }
}
