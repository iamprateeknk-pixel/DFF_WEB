import { randomUUID } from "node:crypto";
import type { MarketplaceChannelCode } from "@dff/contracts";
import type { CatalogueService } from "../catalogue/catalogue-service.js";
import type { InventoryReservationService } from "../inventory/reservation-service.js";
import type { FinancialDocumentService, IssuedInvoice } from "../taxation/financial-document-service.js";
import type { WarehouseFulfillmentService } from "../fulfillment/warehouse-service.js";
import type { DurableOutboxWorker } from "../integration-hub/outbox-worker.js";
import {
  createDefaultMarketplaceAdapters,
  type MarketplaceChannelAdapter,
  type PulledExternalOrderDraft,
} from "./channel-adapters.js";
import type {
  ChannelProfitabilityRow,
  MarketplaceChannelConfig,
  MarketplaceChannelPatch,
  MarketplaceOrderItem,
  MarketplaceOrderRecord,
  MarketplaceReturnRecord,
  MarketplaceSettlementRecord,
  MarketplaceSkuListing,
  MarketplaceStockSyncLog,
} from "./types.js";

/**
 * Omnichannel Marketplace & Quick-Commerce Hub Service
 * Unifies Amazon India, Flipkart, Meesho, Blinkit, Swiggy Instamart, Zepto & JioMart
 * directly with DFFCommerce OS Inventory ATP, FEFO Shelf-Life Gate, GST Invoicing,
 * Food Return Quarantine, and Bank Settlement Reconciliation.
 */

export interface MarketplacePersistenceSink {
  upsertMarketplaceChannel(cfg: MarketplaceChannelConfig): Promise<void>;
  upsertMarketplaceListing(listing: MarketplaceSkuListing): Promise<void>;
  upsertMarketplaceOrder(order: MarketplaceOrderRecord): Promise<void>;
  upsertMarketplaceSettlement(settlement: MarketplaceSettlementRecord): Promise<void>;
  insertMarketplaceReturn(ret: MarketplaceReturnRecord): Promise<void>;
}

export interface MarketplaceHubDeps {
  catalogue: CatalogueService;
  inventory: InventoryReservationService;
  finance: FinancialDocumentService;
  warehouse: WarehouseFulfillmentService;
  outbox?: DurableOutboxWorker;
  persistence?: MarketplacePersistenceSink;
  adapters?: MarketplaceChannelAdapter[];
  sellerStateCode?: string;
  fiscalYear?: string;
}

const VALID_CHANNELS = new Set<MarketplaceChannelCode>([
  "amazon_in",
  "flipkart",
  "meesho",
  "blinkit",
  "swiggy_instamart",
  "zepto",
  "jiomart",
]);

export function isValidMarketplaceChannel(val: string): val is MarketplaceChannelCode {
  return VALID_CHANNELS.has(val as MarketplaceChannelCode);
}

function escapeHtml(val: string): string {
  return val
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatInr(paise: number): string {
  const sign = paise < 0 ? "-" : "";
  const abs = Math.abs(paise) / 100;
  return `${sign}₹${abs.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export class MarketplaceHubService {
  private readonly adapters = new Map<MarketplaceChannelCode, MarketplaceChannelAdapter>();
  private readonly channels = new Map<MarketplaceChannelCode, MarketplaceChannelConfig>();
  private readonly listings = new Map<string, MarketplaceSkuListing>(); // key: `${channel}::${variant_id}`
  private readonly orders = new Map<string, MarketplaceOrderRecord>();
  private readonly externalOrderIndex = new Map<string, string>(); // key: `${channel}::${external_order_id}` -> order.id
  private readonly stockSyncLogs: MarketplaceStockSyncLog[] = [];
  private readonly settlements = new Map<string, MarketplaceSettlementRecord>();
  private readonly returns = new Map<string, MarketplaceReturnRecord>();
  private persistence?: MarketplacePersistenceSink;
  private pullSeq = 10;
  private asnSeq = 100;
  private readonly sellerStateCode: string;
  private readonly fiscalYear: string;

  constructor(private readonly deps: MarketplaceHubDeps) {
    this.sellerStateCode = deps.sellerStateCode ?? "08"; // Rajasthan
    this.fiscalYear = deps.fiscalYear ?? "FY26-27";
    this.persistence = deps.persistence;

    const adapters = deps.adapters ?? createDefaultMarketplaceAdapters();
    for (const adapter of adapters) {
      this.adapters.set(adapter.channel, adapter);
      const isLive = adapter.isLiveConfigured();
      this.channels.set(adapter.channel, {
        channel: adapter.channel,
        display_name: adapter.displayName,
        short_badge: adapter.shortBadge,
        brand_color: adapter.brandColor,
        operating_model: adapter.operatingModel,
        fulfillment_modes: [...adapter.fulfillmentModes],
        enabled: true,
        mode: isLive ? "live" : "sandbox",
        seller_or_vendor_id: adapter.getSellerOrVendorId(),
        api_base_url: adapter.apiBaseUrl,
        default_location_id: "loc_jaipur_hq",
        allocation_pct: adapter.operatingModel === "qcom_b2b_po" ? 80 : 100,
        safety_buffer_units: adapter.operatingModel === "qcom_b2b_po" ? 5 : 2,
        min_shelf_life_pct: adapter.defaultMinShelfLifePct,
        commission_bps: adapter.defaultCommissionBps,
        shipping_fee_paise_default: adapter.defaultShippingFeePaise,
        tcs_bps: adapter.defaultTcsBps,
        tds_bps: adapter.defaultTdsBps,
        auto_stock_sync: true,
        auto_invoice_on_pack: false,
        configured: isLive,
        masked_credential: adapter.getMaskedCredential(),
        webhook_path: `/v1/webhooks/marketplaces/${adapter.channel}`,
        last_synced_at: null,
        updated_at: new Date().toISOString(),
      });
    }
  }

  attachPersistence(sink: MarketplacePersistenceSink): void {
    this.persistence = sink;
  }

  /** Rehydrates saved Marketplace Hub state from PostgreSQL on startup (Migration 0003). */
  hydrateFromPersistence(data: {
    channels?: Array<Partial<MarketplaceChannelConfig> & { channel: MarketplaceChannelCode }>;
    listings?: MarketplaceSkuListing[];
    orders?: MarketplaceOrderRecord[];
    settlements?: MarketplaceSettlementRecord[];
    returns?: MarketplaceReturnRecord[];
  }): void {
    for (const ch of data.channels ?? []) {
      const existing = this.channels.get(ch.channel);
      if (existing) {
        Object.assign(existing, ch);
      }
    }
    for (const l of data.listings ?? []) {
      this.listings.set(this.listingKey(l.channel, l.variant_id), structuredClone(l));
    }
    for (const o of data.orders ?? []) {
      this.orders.set(o.id, structuredClone(o));
      this.externalOrderIndex.set(`${o.channel}::${o.external_order_id}`, o.id);
    }
    for (const s of data.settlements ?? []) {
      this.settlements.set(s.id, structuredClone(s));
    }
    for (const r of data.returns ?? []) {
      this.returns.set(r.id, structuredClone(r));
    }
  }

  private persistChannel(cfg: MarketplaceChannelConfig): void {
    if (!this.persistence) return;
    void this.persistence.upsertMarketplaceChannel(structuredClone(cfg)).catch(() => undefined);
  }

  private persistListing(listing: MarketplaceSkuListing): void {
    if (!this.persistence) return;
    void this.persistence.upsertMarketplaceListing(structuredClone(listing)).catch(() => undefined);
  }

  private persistOrder(order: MarketplaceOrderRecord): void {
    if (!this.persistence) return;
    void this.persistence.upsertMarketplaceOrder(structuredClone(order)).catch(() => undefined);
  }

  private persistSettlement(rec: MarketplaceSettlementRecord): void {
    if (!this.persistence) return;
    void this.persistence.upsertMarketplaceSettlement(structuredClone(rec)).catch(() => undefined);
  }

  private persistReturn(rec: MarketplaceReturnRecord): void {
    if (!this.persistence) return;
    void this.persistence.insertMarketplaceReturn(structuredClone(rec)).catch(() => undefined);
  }

  private listingKey(channel: MarketplaceChannelCode, variantId: string): string {
    return `${channel}::${variantId}`;
  }

  private findVariantBySkuOrId(skuOrVariantId: string) {
    const q = skuOrVariantId.trim().toUpperCase();
    for (const prod of this.deps.catalogue.listAllProducts()) {
      for (const v of prod.variants) {
        if (v.sku.toUpperCase() === q || v.id.toUpperCase() === q) {
          return { product: prod, variant: v };
        }
      }
    }
    return null;
  }

  // =========================================================================
  // 1. Channel Connections & Configuration
  // =========================================================================

  listChannels(): MarketplaceChannelConfig[] {
    return [...this.channels.values()].map((c) => structuredClone(c));
  }

  getChannel(channel: MarketplaceChannelCode): MarketplaceChannelConfig | null {
    const cfg = this.channels.get(channel);
    return cfg ? structuredClone(cfg) : null;
  }

  configureChannel(
    channel: MarketplaceChannelCode,
    patch: MarketplaceChannelPatch,
  ): MarketplaceChannelConfig | null {
    const cfg = this.channels.get(channel);
    const adapter = this.adapters.get(channel);
    if (!cfg || !adapter) return null;

    adapter.updateCredentials({
      sellerOrVendorId: patch.seller_or_vendor_id,
      apiKeyOrToken: patch.api_key_or_token,
      apiSecretOrRefreshToken: patch.api_secret_or_refresh_token,
      webhookSecret: patch.webhook_secret,
    });

    if (typeof patch.enabled === "boolean") cfg.enabled = patch.enabled;
    if (patch.default_location_id && patch.default_location_id.trim()) {
      cfg.default_location_id = patch.default_location_id.trim();
    }
    if (
      typeof patch.allocation_pct === "number" &&
      Number.isFinite(patch.allocation_pct) &&
      patch.allocation_pct >= 0 &&
      patch.allocation_pct <= 100
    ) {
      cfg.allocation_pct = Math.round(patch.allocation_pct);
    }
    if (
      typeof patch.safety_buffer_units === "number" &&
      Number.isFinite(patch.safety_buffer_units) &&
      patch.safety_buffer_units >= 0
    ) {
      cfg.safety_buffer_units = Math.floor(patch.safety_buffer_units);
    }
    if (
      typeof patch.min_shelf_life_pct === "number" &&
      Number.isFinite(patch.min_shelf_life_pct) &&
      patch.min_shelf_life_pct >= 0 &&
      patch.min_shelf_life_pct <= 100
    ) {
      cfg.min_shelf_life_pct = Math.round(patch.min_shelf_life_pct);
    }
    if (
      typeof patch.commission_bps === "number" &&
      Number.isFinite(patch.commission_bps) &&
      patch.commission_bps >= 0 &&
      patch.commission_bps <= 5000
    ) {
      cfg.commission_bps = Math.round(patch.commission_bps);
    }
    if (
      typeof patch.shipping_fee_paise_default === "number" &&
      Number.isFinite(patch.shipping_fee_paise_default) &&
      patch.shipping_fee_paise_default >= 0
    ) {
      cfg.shipping_fee_paise_default = Math.round(patch.shipping_fee_paise_default);
    }
    if (
      typeof patch.tcs_bps === "number" &&
      Number.isFinite(patch.tcs_bps) &&
      patch.tcs_bps >= 0 &&
      patch.tcs_bps <= 1000
    ) {
      cfg.tcs_bps = Math.round(patch.tcs_bps);
    }
    if (
      typeof patch.tds_bps === "number" &&
      Number.isFinite(patch.tds_bps) &&
      patch.tds_bps >= 0 &&
      patch.tds_bps <= 1000
    ) {
      cfg.tds_bps = Math.round(patch.tds_bps);
    }
    if (typeof patch.auto_stock_sync === "boolean") cfg.auto_stock_sync = patch.auto_stock_sync;
    if (typeof patch.auto_invoice_on_pack === "boolean") {
      cfg.auto_invoice_on_pack = patch.auto_invoice_on_pack;
    }

    cfg.seller_or_vendor_id = adapter.getSellerOrVendorId();
    cfg.configured = adapter.isLiveConfigured();
    cfg.masked_credential = adapter.getMaskedCredential();
    cfg.mode = !cfg.enabled ? "disabled" : cfg.configured ? "live" : "sandbox";
    cfg.updated_at = new Date().toISOString();
    this.persistChannel(cfg);

    return structuredClone(cfg);
  }

  async testChannelConnection(channel: MarketplaceChannelCode) {
    const adapter = this.adapters.get(channel);
    const cfg = this.channels.get(channel);
    if (!adapter || !cfg) {
      return { ok: false, mode: "sandbox" as const, latency_ms: 0, message: "Channel not found." };
    }
    const result = await adapter.testConnection();
    cfg.last_synced_at = new Date().toISOString();
    this.persistChannel(cfg);
    return result;
  }

  verifyChannelWebhook(channel: MarketplaceChannelCode, token: string): boolean {
    const adapter = this.adapters.get(channel);
    if (!adapter) return false;
    return adapter.verifyWebhookSecret(token);
  }

  // =========================================================================
  // 2. Master SKU <-> Channel Listing Mappings
  // =========================================================================

  upsertListing(params: {
    channel: MarketplaceChannelCode;
    internal_sku: string;
    external_listing_id: string;
    external_sku?: string;
    ean_barcode?: string;
    channel_mrp_paise?: number;
    channel_price_paise?: number;
    buffer_override_units?: number;
    active?: boolean;
  }): { ok: true; listing: MarketplaceSkuListing } | { ok: false; code: string; message: string } {
    const cfg = this.channels.get(params.channel);
    if (!cfg) return { ok: false, code: "CHANNEL_NOT_FOUND", message: "Unknown marketplace channel." };

    const found = this.findVariantBySkuOrId(params.internal_sku);
    if (!found) {
      return {
        ok: false,
        code: "SKU_NOT_FOUND",
        message: `Internal SKU '${params.internal_sku}' does not exist in DFF Catalogue.`,
      };
    }

    const extId = params.external_listing_id.trim();
    if (extId.length < 3) {
      return {
        ok: false,
        code: "INVALID_EXTERNAL_ID",
        message: "External listing ID (ASIN/FSN/EAN/Item Code) must be at least 3 characters.",
      };
    }

    const mrp = Math.round(params.channel_mrp_paise ?? found.variant.mrp_paise);
    const price = Math.round(params.channel_price_paise ?? found.variant.price_paise);
    if (mrp <= 0 || price <= 0 || price > mrp) {
      return {
        ok: false,
        code: "INVALID_PRICE_MRP",
        message: "Channel selling price must be > 0 and <= Channel MRP.",
      };
    }

    const key = this.listingKey(params.channel, found.variant.id);
    const existing = this.listings.get(key);
    const nowIso = new Date().toISOString();

    const listing: MarketplaceSkuListing = {
      id: existing?.id ?? randomUUID(),
      channel: params.channel,
      variant_id: found.variant.id,
      internal_sku: found.variant.sku,
      product_name: found.product.name,
      pack_label: found.variant.label,
      hsn_code: found.variant.hsn_code,
      gst_rate_bps: found.variant.gst_rate_bps,
      external_listing_id: extId,
      external_sku: (params.external_sku?.trim() || `${cfg.short_badge}-${found.variant.sku}`).toUpperCase(),
      ean_barcode: params.ean_barcode?.trim() || existing?.ean_barcode || `8908019${found.variant.sku.replace(/[^0-9A-Z]/g, "").slice(-6).padStart(6, "0")}`,
      channel_mrp_paise: mrp,
      channel_price_paise: price,
      buffer_override_units: Math.max(0, Math.floor(params.buffer_override_units ?? existing?.buffer_override_units ?? 0)),
      active: params.active ?? existing?.active ?? true,
      last_pushed_qty: existing?.last_pushed_qty ?? 0,
      sync_status: (params.active ?? existing?.active ?? true) ? "pending" : "paused",
      last_pushed_at: existing?.last_pushed_at ?? null,
      updated_at: nowIso,
    };

    this.listings.set(key, listing);
    this.persistListing(listing);
    return { ok: true, listing: structuredClone(listing) };
  }

  computeSafeChannelStock(
    masterAtp: number,
    channel: MarketplaceChannelConfig,
    listing: MarketplaceSkuListing,
  ): number {
    if (!channel.enabled || !listing.active) return 0;
    const totalBuffer = channel.safety_buffer_units + listing.buffer_override_units;
    const netPool = Math.max(0, masterAtp - totalBuffer);
    return Math.floor((netPool * channel.allocation_pct) / 100);
  }

  listListings(channel?: MarketplaceChannelCode): Array<
    MarketplaceSkuListing & {
      master_atp_qty: number;
      planned_push_qty: number;
      channel_name: string;
    }
  > {
    const out: Array<
      MarketplaceSkuListing & {
        master_atp_qty: number;
        planned_push_qty: number;
        channel_name: string;
      }
    > = [];
    for (const listing of this.listings.values()) {
      if (channel && listing.channel !== channel) continue;
      const cfg = this.channels.get(listing.channel)!;
      const masterAtp = this.deps.inventory.getAvailableToPromise(
        listing.variant_id,
        cfg.default_location_id,
      );
      const planned = this.computeSafeChannelStock(masterAtp, cfg, listing);
      out.push({
        ...structuredClone(listing),
        master_atp_qty: masterAtp,
        planned_push_qty: planned,
        channel_name: cfg.display_name,
      });
    }
    return out.sort((a, b) => a.internal_sku.localeCompare(b.internal_sku) || a.channel.localeCompare(b.channel));
  }

  // =========================================================================
  // 3. Real-Time Multi-Channel Stock Push Engine (Anti-Oversell)
  // =========================================================================

  async syncStockAcrossChannels(params: {
    channel?: MarketplaceChannelCode;
    internal_sku?: string;
    trigger_reason: string;
  }): Promise<{
    synced_count: number;
    failed_count: number;
    logs: MarketplaceStockSyncLog[];
  }> {
    const batchLogs: MarketplaceStockSyncLog[] = [];
    let syncedCount = 0;
    let failedCount = 0;
    const nowIso = new Date().toISOString();

    for (const listing of this.listings.values()) {
      if (params.channel && listing.channel !== params.channel) continue;
      if (
        params.internal_sku &&
        listing.internal_sku.toUpperCase() !== params.internal_sku.trim().toUpperCase()
      ) {
        continue;
      }
      const cfg = this.channels.get(listing.channel);
      const adapter = this.adapters.get(listing.channel);
      if (!cfg || !adapter) continue;
      if (!cfg.enabled) continue;

      const masterAtp = this.deps.inventory.getAvailableToPromise(
        listing.variant_id,
        cfg.default_location_id,
      );
      const pushQty = this.computeSafeChannelStock(masterAtp, cfg, listing);

      const pushRes = await adapter.pushInventory({ listing, quantity: pushQty });
      const logEntry: MarketplaceStockSyncLog = {
        id: randomUUID(),
        channel: listing.channel,
        internal_sku: listing.internal_sku,
        external_listing_id: listing.external_listing_id,
        trigger_reason: params.trigger_reason,
        master_atp_qty: masterAtp,
        safety_buffer_qty: cfg.safety_buffer_units + listing.buffer_override_units,
        allocation_pct: cfg.allocation_pct,
        pushed_qty: pushQty,
        mode: pushRes.mode,
        status: pushRes.ok ? "synced" : "failed",
        error_message: pushRes.ok ? null : (pushRes.error ?? "Channel stock push failed"),
        synced_at: nowIso,
      };

      if (pushRes.ok) {
        syncedCount += 1;
        listing.last_pushed_qty = pushQty;
        listing.last_pushed_at = nowIso;
        listing.sync_status = listing.active ? "synced" : "paused";
        listing.updated_at = nowIso;
        cfg.last_synced_at = nowIso;
      } else {
        failedCount += 1;
        listing.sync_status = "error";
        this.deps.outbox?.enqueue({
          event_type: `marketplace.${listing.channel}.stock_push`,
          correlation_id: `${listing.channel}:${listing.internal_sku}`,
          payload: { listing_id: listing.external_listing_id, quantity: pushQty },
        });
      }

      this.stockSyncLogs.unshift(logEntry);
      batchLogs.push(logEntry);
    }

    // Keep most recent 200 sync logs in memory
    if (this.stockSyncLogs.length > 200) {
      this.stockSyncLogs.length = 200;
    }

    return { synced_count: syncedCount, failed_count: failedCount, logs: batchLogs };
  }

  listStockSyncLogs(limit: number = 40): MarketplaceStockSyncLog[] {
    return this.stockSyncLogs.slice(0, limit).map((l) => structuredClone(l));
  }

  // =========================================================================
  // 4. Unified B2C Marketplace Orders & Quick-Commerce B2B POs
  // =========================================================================

  ingestOrderOrPo(params: {
    channel: MarketplaceChannelCode;
    draft: PulledExternalOrderDraft;
  }): { ok: true; order: MarketplaceOrderRecord; deduplicated: boolean } | { ok: false; code: string; message: string } {
    const cfg = this.channels.get(params.channel);
    if (!cfg) {
      return { ok: false, code: "CHANNEL_NOT_FOUND", message: "Unknown marketplace channel." };
    }

    const dedupKey = `${params.channel}::${params.draft.external_order_id.trim()}`;
    const existingId = this.externalOrderIndex.get(dedupKey);
    if (existingId) {
      const existing = this.orders.get(existingId)!;
      return { ok: true, order: structuredClone(existing), deduplicated: true };
    }

    if (!Array.isArray(params.draft.items) || params.draft.items.length === 0) {
      return { ok: false, code: "EMPTY_ITEMS", message: "Order/PO must include at least one item." };
    }

    const builtItems: MarketplaceOrderItem[] = [];
    let grossPaise = 0;
    let taxablePaise = 0;
    let taxPaise = 0;

    for (const rawItem of params.draft.items) {
      const found = this.findVariantBySkuOrId(rawItem.internal_sku);
      if (!found) {
        return {
          ok: false,
          code: "UNMAPPED_SKU",
          message: `SKU '${rawItem.internal_sku}' is not registered in DFF Catalogue.`,
        };
      }
      const qty = Math.max(1, Math.floor(rawItem.quantity));
      const listing = this.listings.get(this.listingKey(params.channel, found.variant.id));

      // For Q-Com B2B POs, default landing PO price reflects channel trade margin if not explicitly provided
      const defaultUnitPrice =
        params.draft.order_type === "b2b_po"
          ? Math.round((listing?.channel_price_paise ?? found.variant.price_paise) * (1 - cfg.commission_bps / 10_000))
          : (listing?.channel_price_paise ?? found.variant.price_paise);

      const unitPrice = Math.round(rawItem.unit_price_paise ?? defaultUnitPrice);
      const lineTotal = unitPrice * qty;
      const gstRateBps = found.variant.gst_rate_bps;
      const lineTaxable = Math.round((lineTotal * 10_000) / (10_000 + gstRateBps));
      const lineTax = lineTotal - lineTaxable;

      grossPaise += lineTotal;
      taxablePaise += lineTaxable;
      taxPaise += lineTax;

      builtItems.push({
        variant_id: found.variant.id,
        internal_sku: found.variant.sku,
        external_listing_id: listing?.external_listing_id ?? `UNMAPPED-${found.variant.sku}`,
        product_name: `${found.product.name} (${found.variant.label})`,
        hsn_code: found.variant.hsn_code,
        gst_rate_bps: gstRateBps,
        quantity: qty,
        accepted_qty: qty,
        unit_price_paise: unitPrice,
        line_total_paise: lineTotal,
        gross_weight_g: found.variant.gross_weight_g * qty,
        picked_batch_lot: null,
        picked_expiry_iso: null,
        remaining_shelf_life_pct: null,
      });
    }

    // For B2C marketplace, commission applies on gross; for B2B Q-Com PO, PO price is already net of trade margin!
    const commissionPaise =
      params.draft.order_type === "b2b_po"
        ? 0
        : Math.round((grossPaise * cfg.commission_bps) / 10_000);
    const shippingFeePaise =
      params.draft.order_type === "b2b_po" ? 0 : cfg.shipping_fee_paise_default;
    const tcsPaise = Math.round((taxablePaise * cfg.tcs_bps) / 10_000);
    const tdsPaise = Math.round((taxablePaise * cfg.tds_bps) / 10_000);
    const expectedNet = Math.max(
      0,
      grossPaise - commissionPaise - shippingFeePaise - tcsPaise - tdsPaise,
    );

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const order: MarketplaceOrderRecord = {
      id: randomUUID(),
      channel: params.channel,
      channel_name: cfg.display_name,
      order_type: params.draft.order_type,
      external_order_id: params.draft.external_order_id.trim(),
      status: "new",
      payment_mode: params.draft.payment_mode,
      buyer_name: params.draft.buyer_name.trim(),
      buyer_gstin: params.draft.buyer_gstin?.trim() || null,
      buyer_state_code: params.draft.buyer_state_code.trim() || "08",
      dark_store_or_city: params.draft.dark_store_or_city.trim(),
      shipping_address_line: params.draft.shipping_address_line.trim(),
      fulfillment_location_id: cfg.default_location_id,
      sla_dispatch_by: new Date(nowMs + (params.draft.sla_hours || 24) * 3_600_000).toISOString(),
      appointment_slot: params.draft.appointment_slot ?? null,
      asn_number: null,
      awb_number: null,
      courier_name: null,
      items: builtItems,
      gross_amount_paise: grossPaise,
      taxable_value_paise: taxablePaise,
      tax_paise: taxPaise,
      commission_paise: commissionPaise,
      shipping_fee_paise: shippingFeePaise,
      tcs_paise: tcsPaise,
      tds_paise: tdsPaise,
      expected_net_payout_paise: expectedNet,
      invoice_id: null,
      invoice_number: null,
      challan_number: null,
      grn_received_qty: null,
      shortage_credit_note_number: null,
      reservation_ids: [],
      created_at: nowIso,
      updated_at: nowIso,
    };

    this.orders.set(order.id, order);
    this.externalOrderIndex.set(dedupKey, order.id);
    cfg.last_synced_at = nowIso;
    this.persistOrder(order);
    return { ok: true, order: structuredClone(order), deduplicated: false };
  }

  async pullChannelOrders(channel: MarketplaceChannelCode): Promise<{
    ok: boolean;
    mode: "live" | "sandbox";
    pulled_count: number;
    orders: MarketplaceOrderRecord[];
  }> {
    const adapter = this.adapters.get(channel);
    const cfg = this.channels.get(channel);
    if (!adapter || !cfg || !cfg.enabled) {
      return { ok: false, mode: "sandbox", pulled_count: 0, orders: [] };
    }

    const channelListings = [...this.listings.values()].filter(
      (l) => l.channel === channel && l.active,
    );
    this.pullSeq += 1;
    const pulled = await adapter.pullNewOrders(channelListings, this.pullSeq);
    const ingested: MarketplaceOrderRecord[] = [];
    for (const draft of pulled.orders) {
      const res = this.ingestOrderOrPo({ channel, draft });
      if (res.ok && !res.deduplicated) {
        ingested.push(res.order);
      }
    }
    return {
      ok: true,
      mode: pulled.mode,
      pulled_count: ingested.length,
      orders: ingested,
    };
  }

  listOrders(filter?: {
    channel?: MarketplaceChannelCode;
    order_type?: "b2c_order" | "b2b_po";
  }): MarketplaceOrderRecord[] {
    return [...this.orders.values()]
      .filter((o) => (!filter?.channel || o.channel === filter.channel))
      .filter((o) => (!filter?.order_type || o.order_type === filter.order_type))
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
      .map((o) => structuredClone(o));
  }

  getOrder(orderId: string): MarketplaceOrderRecord | null {
    const o = this.orders.get(orderId);
    return o ? structuredClone(o) : null;
  }

  /**
   * Step A: Accept Order / PO & Atomically Reserve Stock from Master HQ Inventory.
   * Automatically fans out remaining ATP across ALL connected channels to prevent overselling!
   */
  async acceptAndReserveOrder(orderId: string): Promise<
    | { ok: true; order: MarketplaceOrderRecord; stock_fanout_synced: number }
    | { ok: false; code: string; message: string }
  > {
    const order = this.orders.get(orderId);
    if (!order) return { ok: false, code: "ORDER_NOT_FOUND", message: "Marketplace order not found." };
    if (order.status !== "new" && order.status !== "acknowledged") {
      return {
        ok: false,
        code: "INVALID_ORDER_STATE",
        message: `Order is already in '${order.status}' state.`,
      };
    }

    const reservedIds: string[] = [];
    for (const item of order.items) {
      const res = this.deps.inventory.reserve({
        variant_id: item.variant_id,
        location_id: order.fulfillment_location_id,
        quantity: item.quantity,
        reference_id: `MP:${order.external_order_id}`,
        ttl_ms: 24 * 60 * 60 * 1000, // 24h operational reservation window
      });
      if (!res.ok) {
        // Atomic rollback of any earlier line reservations
        for (const rid of reservedIds) this.deps.inventory.release(rid);
        return {
          ok: false,
          code: "INSUFFICIENT_STOCK",
          message: `Insufficient HQ ATP for ${item.internal_sku} (needed ${item.quantity}).`,
        };
      }
      reservedIds.push(res.reservation.id);
    }

    order.reservation_ids = reservedIds;
    order.status = "stock_reserved";
    order.updated_at = new Date().toISOString();
    this.persistOrder(order);

    // Auto fan-out updated ATP to all connected channels!
    let fanoutSynced = 0;
    for (const item of order.items) {
      const syncRes = await this.syncStockAcrossChannels({
        internal_sku: item.internal_sku,
        trigger_reason: `order_reserved:${order.channel}:${order.external_order_id}`,
      });
      fanoutSynced += syncRes.synced_count;
    }

    return { ok: true, order: structuredClone(order), stock_fanout_synced: fanoutSynced };
  }

  /**
   * Step B: Pack with FEFO Batch Verification + Channel Min Shelf-Life Gate (75% for Q-Com!)
   * Consumes stock reservations, generates AWB (B2C) or ASN + Delivery Challan (Q-Com B2B PO).
   */
  packOrderOrPo(
    orderId: string,
    params: {
      batch_lot: string;
      expiry_iso: string;
      remaining_shelf_life_pct: number;
      courier_name?: string;
      appointment_slot?: string;
      actor_id: string;
    },
  ): { ok: true; order: MarketplaceOrderRecord } | { ok: false; code: string; message: string } {
    const order = this.orders.get(orderId);
    if (!order) return { ok: false, code: "ORDER_NOT_FOUND", message: "Marketplace order not found." };
    if (order.status !== "stock_reserved") {
      return {
        ok: false,
        code: "RESERVATION_REQUIRED",
        message: "Accept & reserve stock first before packing.",
      };
    }

    const cfg = this.channels.get(order.channel)!;
    const expiryMs = Date.parse(params.expiry_iso);
    if (!Number.isFinite(expiryMs) || expiryMs <= Date.now()) {
      return {
        ok: false,
        code: "EXPIRED_LOT",
        message: "Selected food batch is expired or has an invalid expiry date (FEFO violation).",
      };
    }

    const shelfLifePct = Math.round(params.remaining_shelf_life_pct);
    if (shelfLifePct < cfg.min_shelf_life_pct) {
      return {
        ok: false,
        code: "SHELF_LIFE_BELOW_CHANNEL_MINIMUM",
        message: `${cfg.display_name} requires at least ${cfg.min_shelf_life_pct}% remaining shelf-life for dry fruits (scanned batch has ${shelfLifePct}%). Select a fresher FEFO lot.`,
      };
    }

    // Consume all reserved inventory
    for (const rid of order.reservation_ids) {
      this.deps.inventory.consume(rid);
    }

    for (const item of order.items) {
      item.picked_batch_lot = params.batch_lot.trim().toUpperCase();
      item.picked_expiry_iso = params.expiry_iso;
      item.remaining_shelf_life_pct = shelfLifePct;
    }

    if (order.order_type === "b2b_po") {
      this.asnSeq += 1;
      order.asn_number = `ASN-${cfg.short_badge}-${this.asnSeq}`;
      order.appointment_slot = params.appointment_slot?.trim() || order.appointment_slot || "Tomorrow 11:00–13:00 IST";
      order.courier_name = params.courier_name?.trim() || "DFF Dedicated B2B Van / Porter";
      const totalWeight = order.items.reduce((s, i) => s + i.gross_weight_g, 0);
      const challan = this.deps.finance.issueDeliveryChallan({
        movement_type: "branch_transfer",
        origin_location_code: order.fulfillment_location_id,
        destination_summary: `${cfg.display_name} — ${order.dark_store_or_city} (PO ${order.external_order_id})`,
        gross_weight_g: Math.max(250, totalWeight),
        items: order.items.map((i) => ({ sku: i.internal_sku, quantity: i.quantity })),
        issued_by: params.actor_id,
      });
      order.challan_number = challan.challan_number;
    } else {
      const prefix =
        order.channel === "amazon_in"
          ? "ATS"
          : order.channel === "flipkart"
            ? "EKRT"
            : order.channel === "meesho"
              ? "MSHL"
              : "JIOX";
      order.awb_number = `${prefix}${Date.now().toString().slice(-8)}${Math.floor(10 + Math.random() * 89)}`;
      order.courier_name =
        params.courier_name?.trim() ||
        (order.channel === "amazon_in"
          ? "Amazon Easy Ship (ATS)"
          : order.channel === "flipkart"
            ? "Ekart Logistics"
            : order.channel === "meesho"
              ? "Shadowfax / Valmo (Meesho)"
              : "JioMart Express");
    }

    order.status = "packed";
    order.updated_at = new Date().toISOString();

    if (cfg.auto_invoice_on_pack) {
      this.generateGstInvoiceForOrder(order.id);
    }

    this.persistOrder(order);
    return { ok: true, order: structuredClone(order) };
  }

  /**
   * Step C: Generate Real Immutable GST Tax Invoice (CGST+SGST or IGST, Buyer GSTIN for B2B Q-Com)
   * Automatically links into FinancialDocumentService so it flows to Payments & Finance + GSTR-1/Tally CSV!
   */
  generateGstInvoiceForOrder(orderId: string):
    | { ok: true; order: MarketplaceOrderRecord; invoice: IssuedInvoice }
    | { ok: false; code: string; message: string } {
    const order = this.orders.get(orderId);
    if (!order) return { ok: false, code: "ORDER_NOT_FOUND", message: "Marketplace order not found." };
    if (order.status === "new" || order.status === "cancelled") {
      return {
        ok: false,
        code: "NOT_READY_FOR_INVOICE",
        message: "Accept and reserve stock (or pack) before generating a GST Tax Invoice.",
      };
    }

    const invoice = this.deps.finance.issueGstInvoice({
      order_id: `${order.channel.toUpperCase()}:${order.external_order_id}`,
      fiscal_year: this.fiscalYear,
      seller_state_code: this.sellerStateCode,
      buyer_state_code: order.buyer_state_code,
      lines: order.items.map((item) => ({
        sku: item.internal_sku,
        hsn_code: item.hsn_code,
        quantity: item.quantity,
        unit_price_paise: item.unit_price_paise,
        price_includes_tax: true,
        gst_rate_bps: item.gst_rate_bps,
        discount_paise: 0,
      })),
    });

    order.invoice_id = invoice.id;
    order.invoice_number = invoice.invoice_number;
    order.taxable_value_paise = invoice.snapshot.taxable_total_paise;
    order.tax_paise = invoice.snapshot.tax_total_paise;
    if (order.status === "packed" || order.status === "stock_reserved") {
      order.status = "invoiced";
    }
    order.updated_at = new Date().toISOString();
    this.persistOrder(order);

    return { ok: true, order: structuredClone(order), invoice };
  }

  bulkGenerateMissingInvoices(): {
    generated_count: number;
    invoices: Array<{ order_id: string; external_order_id: string; invoice_number: string }>;
  } {
    const created: Array<{ order_id: string; external_order_id: string; invoice_number: string }> = [];
    for (const order of this.orders.values()) {
      if (
        !order.invoice_id &&
        (order.status === "stock_reserved" ||
          order.status === "packed" ||
          order.status === "dispatched" ||
          order.status === "delivered_grn")
      ) {
        const res = this.generateGstInvoiceForOrder(order.id);
        if (res.ok) {
          created.push({
            order_id: order.id,
            external_order_id: order.external_order_id,
            invoice_number: res.invoice.invoice_number,
          });
        }
      }
    }
    return { generated_count: created.length, invoices: created };
  }

  dispatchOrderOrPo(orderId: string):
    | { ok: true; order: MarketplaceOrderRecord }
    | { ok: false; code: string; message: string } {
    const order = this.orders.get(orderId);
    if (!order) return { ok: false, code: "ORDER_NOT_FOUND", message: "Marketplace order not found." };
    if (order.status !== "packed" && order.status !== "invoiced") {
      return {
        ok: false,
        code: "NOT_PACKED",
        message: "Order/PO must be packed (and ideally GST invoiced) before dispatch.",
      };
    }
    if (!order.invoice_id) {
      this.generateGstInvoiceForOrder(order.id);
    }
    order.status = "dispatched";
    order.updated_at = new Date().toISOString();
    this.persistOrder(order);
    return { ok: true, order: structuredClone(order) };
  }

  completeDeliveryOrGrn(
    orderId: string,
    params: { grn_received_qty?: number; actor_id: string },
  ):
    | { ok: true; order: MarketplaceOrderRecord; shortage_qty: number; credit_note_number: string | null }
    | { ok: false; code: string; message: string } {
    const order = this.orders.get(orderId);
    if (!order) return { ok: false, code: "ORDER_NOT_FOUND", message: "Marketplace order not found." };
    if (order.status !== "dispatched" && order.status !== "invoiced") {
      return {
        ok: false,
        code: "NOT_DISPATCHED",
        message: "Dispatch order/PO before marking delivered or recording GRN.",
      };
    }

    const totalOrdered = order.items.reduce((s, i) => s + i.quantity, 0);
    const received =
      params.grn_received_qty !== undefined
        ? Math.max(0, Math.min(totalOrdered, Math.floor(params.grn_received_qty)))
        : totalOrdered;

    order.grn_received_qty = received;
    order.status = "delivered_grn";
    order.updated_at = new Date().toISOString();

    const shortage = totalOrdered - received;
    let creditNoteNum: string | null = null;
    if (shortage > 0 && order.items[0]) {
      const avgUnitPaise = Math.round(order.gross_amount_paise / Math.max(1, totalOrdered));
      const shortagePaise = avgUnitPaise * shortage;
      if (order.invoice_id && shortagePaise > 0) {
        const cn = this.deps.finance.issueCreditNote({
          invoice_id: order.invoice_id,
          refund_amount_paise: shortagePaise,
          reason: `${order.channel_name} Short-GRN (${shortage} unit(s) short on ${order.external_order_id})`,
          approved_by: params.actor_id,
        });
        if (cn.ok) {
          creditNoteNum = cn.credit_note.credit_note_number;
          order.shortage_credit_note_number = creditNoteNum;
        }
      }
      // Log shortage return case into quarantine tracking
      this.logMarketplaceReturn({
        marketplace_order_id: order.id,
        internal_sku: order.items[0].internal_sku,
        quantity: shortage,
        return_type: "qcom_short_grn",
        claim_ref: `GRN-DISPUTE-${order.external_order_id.slice(-5)}`,
        issue_credit_note: false, // already issued above if invoice existed
        actor_id: params.actor_id,
        notes: `Short GRN logged: ordered ${totalOrdered}, received ${received}.`,
      });
    }

    this.persistOrder(order);
    return {
      ok: true,
      order: structuredClone(order),
      shortage_qty: shortage,
      credit_note_number: creditNoteNum,
    };
  }

  // =========================================================================
  // 5. Marketplace Returns, RTO & Food Safety Quarantine (Never Auto-Restocked!)
  // =========================================================================

  logMarketplaceReturn(params: {
    marketplace_order_id: string;
    internal_sku: string;
    quantity: number;
    return_type: "customer_return" | "rto" | "qcom_short_grn" | "qcom_damaged";
    claim_ref?: string;
    issue_credit_note?: boolean;
    actor_id: string;
    notes?: string;
  }):
    | { ok: true; return_record: MarketplaceReturnRecord }
    | { ok: false; code: string; message: string } {
    const order = this.orders.get(params.marketplace_order_id);
    if (!order) return { ok: false, code: "ORDER_NOT_FOUND", message: "Marketplace order not found." };

    const qty = Math.max(1, Math.floor(params.quantity));
    // Food safety invariant (T08): ALWAYS enter warehouse food quarantine — NEVER auto-restock!
    const quarantineRec = this.deps.warehouse.receiveFoodReturn({
      order_id: `${order.channel.toUpperCase()}:${order.external_order_id}`,
      sku: params.internal_sku.trim().toUpperCase(),
      quantity: qty,
    });

    let creditNoteNumber: string | null = null;
    if (params.issue_credit_note && order.invoice_id) {
      const matchedLine =
        order.items.find(
          (i) => i.internal_sku.toUpperCase() === params.internal_sku.trim().toUpperCase(),
        ) ?? order.items[0];
      const refundPaise = (matchedLine?.unit_price_paise ?? 0) * qty;
      if (refundPaise > 0) {
        const cn = this.deps.finance.issueCreditNote({
          invoice_id: order.invoice_id,
          refund_amount_paise: refundPaise,
          reason: `${order.channel_name} ${params.return_type} on ${order.external_order_id}`,
          approved_by: params.actor_id,
        });
        if (cn.ok) {
          creditNoteNumber = cn.credit_note.credit_note_number;
        }
      }
    }

    if (params.return_type === "rto" || params.return_type === "customer_return") {
      order.status = "rto_returned";
      order.updated_at = new Date().toISOString();
      this.persistOrder(order);
    }

    const rec: MarketplaceReturnRecord = {
      id: randomUUID(),
      channel: order.channel,
      marketplace_order_id: order.id,
      external_order_id: order.external_order_id,
      internal_sku: params.internal_sku.trim().toUpperCase(),
      quantity: qty,
      return_type: params.return_type,
      warehouse_quarantine_id: quarantineRec.return_id,
      auto_restocked: false,
      claim_ref: params.claim_ref?.trim() || null,
      claim_status: params.claim_ref?.trim() ? "filed" : "none",
      credit_note_number: creditNoteNumber,
      notes:
        params.notes?.trim() ||
        "Quarantined for food QC seal/moisture check — never auto-restocked.",
      created_at: new Date().toISOString(),
    };

    this.returns.set(rec.id, rec);
    this.persistReturn(rec);
    return { ok: true, return_record: structuredClone(rec) };
  }

  listReturns(): MarketplaceReturnRecord[] {
    return [...this.returns.values()]
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
      .map((r) => structuredClone(r));
  }

  // =========================================================================
  // 6. Bank Payout Reconciliation & Channel P&L Summary
  // =========================================================================

  recordSettlement(params: {
    channel: MarketplaceChannelCode;
    settlement_batch_id: string;
    external_order_id: string;
    settled_net_paise: number;
    return_deduction_paise?: number;
    bank_utr: string;
  }): { ok: true; settlement: MarketplaceSettlementRecord } | { ok: false; code: string; message: string } {
    const dedupKey = `${params.channel}::${params.external_order_id.trim()}`;
    const orderId = this.externalOrderIndex.get(dedupKey);
    const order = orderId ? this.orders.get(orderId) : null;

    const gross = order?.gross_amount_paise ?? Math.max(0, Math.round(params.settled_net_paise));
    const commission = order?.commission_paise ?? 0;
    const shipping = order?.shipping_fee_paise ?? 0;
    const tcs = order?.tcs_paise ?? 0;
    const tds = order?.tds_paise ?? 0;
    const retDed = Math.max(0, Math.round(params.return_deduction_paise ?? 0));
    const expectedNet = Math.max(0, gross - commission - shipping - tcs - tds - retDed);
    const settledNet = Math.round(params.settled_net_paise);
    const variance = settledNet - expectedNet;

    const rec: MarketplaceSettlementRecord = {
      id: randomUUID(),
      channel: params.channel,
      settlement_batch_id: params.settlement_batch_id.trim(),
      external_order_id: params.external_order_id.trim(),
      gross_amount_paise: gross,
      commission_paise: commission,
      shipping_fee_paise: shipping,
      tcs_paise: tcs,
      tds_paise: tds,
      return_deduction_paise: retDed,
      expected_net_paise: expectedNet,
      settled_net_paise: settledNet,
      variance_paise: variance,
      bank_utr: params.bank_utr.trim(),
      status: Math.abs(variance) <= 100 ? "matched" : "mismatch_exception",
      reconciled_at: new Date().toISOString(),
    };

    this.settlements.set(rec.id, rec);
    this.persistSettlement(rec);
    return { ok: true, settlement: structuredClone(rec) };
  }

  listSettlements(): MarketplaceSettlementRecord[] {
    return [...this.settlements.values()]
      .sort((a, b) => Date.parse(b.reconciled_at) - Date.parse(a.reconciled_at))
      .map((s) => structuredClone(s));
  }

  getProfitabilitySummary(): ChannelProfitabilityRow[] {
    const rows: ChannelProfitabilityRow[] = [];
    for (const cfg of this.channels.values()) {
      const chOrders = [...this.orders.values()].filter(
        (o) => o.channel === cfg.channel && o.status !== "cancelled",
      );
      const chSettles = [...this.settlements.values()].filter((s) => s.channel === cfg.channel);

      const units = chOrders.reduce(
        (sum, o) => sum + o.items.reduce((s, i) => s + i.quantity, 0),
        0,
      );
      const gmv = chOrders.reduce((s, o) => s + o.gross_amount_paise, 0);
      const tax = chOrders.reduce((s, o) => s + o.tax_paise, 0);
      const commission = chOrders.reduce((s, o) => s + o.commission_paise, 0);
      const shipping = chOrders.reduce((s, o) => s + o.shipping_fee_paise, 0);
      const tcsTds = chOrders.reduce((s, o) => s + o.tcs_paise + o.tds_paise, 0);
      const retDed = chSettles.reduce((s, st) => s + st.return_deduction_paise, 0);
      const expectedNet = chOrders.reduce((s, o) => s + o.expected_net_payout_paise, 0) - retDed;
      const settledNet = chSettles.reduce((s, st) => s + st.settled_net_paise, 0);
      const variance = chSettles.reduce((s, st) => s + st.variance_paise, 0);
      const realizationPct = gmv > 0 ? Math.round((expectedNet / gmv) * 1000) / 10 : 0;

      rows.push({
        channel: cfg.channel,
        display_name: cfg.display_name,
        operating_model: cfg.operating_model,
        orders_count: chOrders.length,
        units_sold: units,
        gross_gmv_paise: gmv,
        gst_tax_paise: tax,
        commission_paise: commission,
        shipping_fee_paise: shipping,
        tcs_tds_paise: tcsTds,
        return_deductions_paise: retDed,
        expected_net_payout_paise: expectedNet,
        settled_net_paise: settledNet,
        variance_paise: variance,
        realization_pct: realizationPct,
      });
    }
    return rows;
  }

  getOverview() {
    const channels = this.listChannels();
    const listings = this.listListings();
    const orders = this.listOrders();
    const settlements = this.listSettlements();
    const returns = this.listReturns();
    const profitability = this.getProfitabilitySummary();
    const stockSyncLogs = this.listStockSyncLogs(30);

    const activeOrders = orders.filter((o) => o.status !== "cancelled");
    const totalGmvPaise = activeOrders.reduce((s, o) => s + o.gross_amount_paise, 0);
    const expectedNetPaise = activeOrders.reduce((s, o) => s + o.expected_net_payout_paise, 0);
    const uninvoicedCount = activeOrders.filter((o) => !o.invoice_id).length;
    const mismatchCount = settlements.filter((s) => s.status === "mismatch_exception").length;

    return {
      kpis: {
        connected_channels: channels.filter((c) => c.enabled).length,
        total_channels: channels.length,
        mapped_listings: listings.filter((l) => l.active).length,
        total_orders_and_pos: activeOrders.length,
        qcom_pos_count: activeOrders.filter((o) => o.order_type === "b2b_po").length,
        b2c_orders_count: activeOrders.filter((o) => o.order_type === "b2c_order").length,
        total_gmv_paise: totalGmvPaise,
        expected_net_payout_paise: expectedNetPaise,
        uninvoiced_count: uninvoicedCount,
        quarantined_returns_count: returns.length,
        settlement_mismatch_count: mismatchCount,
      },
      channels,
      listings,
      orders,
      settlements,
      returns,
      profitability,
      stock_sync_logs: stockSyncLogs,
    };
  }

  // =========================================================================
  // 7. Printable GST Tax Invoice & 4x6 Label / Q-Com ASN Sticker HTML
  // =========================================================================

  renderGstInvoiceHtml(orderId: string): string | null {
    const order = this.orders.get(orderId);
    if (!order) return null;

    if (!order.invoice_id && order.status !== "new" && order.status !== "cancelled") {
      this.generateGstInvoiceForOrder(order.id);
    }
    const freshOrder = this.orders.get(orderId)!;
    const issued = freshOrder.invoice_id
      ? this.deps.finance.listInvoices().find((i) => i.id === freshOrder.invoice_id) ?? null
      : null;

    const isIntra = freshOrder.buyer_state_code === this.sellerStateCode;
    const invoiceNo = issued?.invoice_number ?? `DRAFT-${freshOrder.external_order_id}`;
    const issuedDate = (issued?.issued_at ?? freshOrder.created_at).slice(0, 10);
    const totalCgst = issued?.snapshot.cgst_total_paise ?? (isIntra ? Math.round(freshOrder.tax_paise / 2) : 0);
    const totalSgst = issued?.snapshot.sgst_total_paise ?? (isIntra ? freshOrder.tax_paise - Math.round(freshOrder.tax_paise / 2) : 0);
    const totalIgst = issued?.snapshot.igst_total_paise ?? (isIntra ? 0 : freshOrder.tax_paise);

    const rowsHtml = freshOrder.items
      .map((item, idx) => {
        const gstPct = (item.gst_rate_bps / 100).toFixed(1);
        const taxable = Math.round((item.line_total_paise * 10_000) / (10_000 + item.gst_rate_bps));
        const tax = item.line_total_paise - taxable;
        return `<tr>
          <td>${idx + 1}</td>
          <td><strong>${escapeHtml(item.product_name)}</strong><br/><span class="muted">SKU: ${escapeHtml(item.internal_sku)} | Ref: ${escapeHtml(item.external_listing_id)}${item.picked_batch_lot ? ` | Batch: ${escapeHtml(item.picked_batch_lot)} (Exp: ${escapeHtml(item.picked_expiry_iso?.slice(0, 10) ?? "")})` : ""}</span></td>
          <td>${escapeHtml(item.hsn_code)}</td>
          <td class="num">${item.quantity}</td>
          <td class="num">${formatInr(item.unit_price_paise)}</td>
          <td class="num">${formatInr(taxable)}</td>
          <td class="num">${gstPct}% (${formatInr(tax)})</td>
          <td class="num"><strong>${formatInr(item.line_total_paise)}</strong></td>
        </tr>`;
      })
      .join("");

    return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"/>
<title>GST Tax Invoice ${escapeHtml(invoiceNo)} — Dry Fruit Farm</title>
<style>
  body { font-family: Inter, system-ui, sans-serif; color: #0b1633; margin: 24px; font-size: 12px; }
  .box { max-width: 820px; margin: 0 auto; border: 1.5px solid #0b1633; border-radius: 6px; padding: 20px; }
  .top { display: flex; justify-content: space-between; border-bottom: 2px solid #c9973e; padding-bottom: 12px; margin-bottom: 14px; }
  .brand { font-size: 18px; font-weight: 800; color: #0b1633; }
  .pill { display: inline-block; padding: 3px 8px; border-radius: 4px; background: #0b1633; color: #f6e3ba; font-weight: 700; font-size: 11px; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 14px; }
  .card { background: #faf8f4; border: 1px solid #e5dfd2; border-radius: 6px; padding: 10px; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; }
  th, td { border: 1px solid #d5cebf; padding: 7px 8px; text-align: left; vertical-align: top; }
  th { background: #0b1633; color: #fff; font-size: 11px; }
  .num { text-align: right; white-space: nowrap; }
  .muted { color: #5b6476; font-size: 10.5px; }
  .totals { margin-top: 12px; width: 320px; margin-left: auto; }
  .totals td { border: none; border-bottom: 1px solid #e5dfd2; padding: 4px 6px; }
  .footer { margin-top: 18px; display: flex; justify-content: space-between; font-size: 11px; color: #475569; border-top: 1px dashed #cbd5e1; padding-top: 10px; }
  @media print { .no-print { display: none; } body { margin: 8px; } }
</style></head><body>
<div class="no-print" style="max-width:820px;margin:0 auto 10px;text-align:right;">
  <button onclick="window.print()" style="background:#0b1633;color:#fff;border:none;padding:8px 16px;border-radius:6px;font-weight:700;cursor:pointer;">Print / Save GST Invoice PDF</button>
</div>
<div class="box">
  <div class="top">
    <div>
      <div class="brand">CHIRASVI RETAIL PRIVATE LIMITED</div>
      <div>Brand: <strong>Dry Fruit Farm (DFFCommerce OS)</strong></div>
      <div class="muted">HQ Warehouse: Jaipur, Rajasthan 302001 | GSTIN: 08AABCC1234F1Z5 | FSSAI: 12226026000412</div>
    </div>
    <div style="text-align:right;">
      <span class="pill">${freshOrder.order_type === "b2b_po" ? "B2B GST TAX INVOICE (Q-COM)" : "B2C MARKETPLACE GST INVOICE"}</span>
      <div style="margin-top:6px;"><strong>Invoice #:</strong> ${escapeHtml(invoiceNo)}</div>
      <div><strong>Date:</strong> ${escapeHtml(issuedDate)} | <strong>Channel:</strong> ${escapeHtml(freshOrder.channel_name)}</div>
      <div><strong>${freshOrder.order_type === "b2b_po" ? "PO #" : "Order #"}:</strong> ${escapeHtml(freshOrder.external_order_id)}</div>
    </div>
  </div>
  <div class="grid">
    <div class="card">
      <strong>Bill To / Consignee:</strong><br/>
      ${escapeHtml(freshOrder.buyer_name)}<br/>
      ${escapeHtml(freshOrder.shipping_address_line)}<br/>
      <strong>Place of Supply (State Code):</strong> ${escapeHtml(freshOrder.buyer_state_code)} (${isIntra ? "Intra-State CGST+SGST" : "Inter-State IGST"})<br/>
      ${freshOrder.buyer_gstin ? `<strong>Buyer GSTIN:</strong> <code>${escapeHtml(freshOrder.buyer_gstin)}</code>` : `<span class="muted">B2C Unregistered Consumer Supply</span>`}
    </div>
    <div class="card">
      <strong>Logistics &amp; Dispatch Details:</strong><br/>
      <strong>Warehouse:</strong> ${escapeHtml(freshOrder.fulfillment_location_id)}<br/>
      <strong>Courier / Mode:</strong> ${escapeHtml(freshOrder.courier_name ?? "Pending Packing")}<br/>
      ${freshOrder.asn_number ? `<strong>ASN #:</strong> ${escapeHtml(freshOrder.asn_number)} | <strong>Challan:</strong> ${escapeHtml(freshOrder.challan_number ?? "-")}<br/>` : ""}
      ${freshOrder.awb_number ? `<strong>AWB #:</strong> ${escapeHtml(freshOrder.awb_number)}<br/>` : ""}
      ${freshOrder.appointment_slot ? `<strong>Dock Appointment:</strong> ${escapeHtml(freshOrder.appointment_slot)}` : ""}
    </div>
  </div>
  <table>
    <thead><tr><th>#</th><th>Item Description, SKU &amp; FEFO Batch</th><th>HSN</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Taxable</th><th class="num">GST</th><th class="num">Total</th></tr></thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <table class="totals">
    <tr><td>Taxable Value</td><td class="num">${formatInr(freshOrder.taxable_value_paise)}</td></tr>
    ${isIntra ? `<tr><td>CGST</td><td class="num">${formatInr(totalCgst)}</td></tr><tr><td>SGST</td><td class="num">${formatInr(totalSgst)}</td></tr>` : `<tr><td>IGST</td><td class="num">${formatInr(totalIgst)}</td></tr>`}
    <tr><td><strong>Grand Total (INR)</strong></td><td class="num"><strong>${formatInr(freshOrder.gross_amount_paise)}</strong></td></tr>
    ${freshOrder.tcs_paise > 0 ? `<tr><td class="muted">Memo: E-Com TCS u/s 52</td><td class="num muted">${formatInr(freshOrder.tcs_paise)}</td></tr>` : ""}
  </table>
  <div class="footer">
    <div>Declaration: Freshly graded dry fruits packed under FSSAI hygiene norms. Goods once opened are non-returnable unless seal damaged on delivery.</div>
    <div style="text-align:right;min-width:190px;"><strong>For Chirasvi Retail Pvt. Ltd.</strong><br/><br/>Authorized Signatory</div>
  </div>
</div></body></html>`;
  }

  renderShippingLabelHtml(orderId: string): string | null {
    const order = this.orders.get(orderId);
    if (!order) return null;
    const totalQty = order.items.reduce((s, i) => s + i.quantity, 0);
    const totalWeightG = order.items.reduce((s, i) => s + i.gross_weight_g, 0);
    const firstBatch = order.items[0]?.picked_batch_lot ?? "PENDING-PICK";
    const firstExp = order.items[0]?.picked_expiry_iso?.slice(0, 10) ?? "TBD";
    const trackingCode = order.asn_number ?? order.awb_number ?? order.external_order_id;

    return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"/>
<title>${order.order_type === "b2b_po" ? "Q-Com ASN Box Label" : "Marketplace 4x6 Shipping Label"} — ${escapeHtml(order.external_order_id)}</title>
<style>
  @page { size: 4in 6in; margin: 0.15in; }
  body { font-family: Inter, system-ui, sans-serif; margin: 16px; color: #0b1633; }
  .label { width: 380px; border: 2px solid #0b1633; border-radius: 6px; padding: 12px; font-size: 11px; }
  .hdr { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #0b1633; padding-bottom: 8px; margin-bottom: 8px; }
  .ch { font-size: 16px; font-weight: 900; }
  .mode { background: #0b1633; color: #fff; padding: 3px 7px; font-weight: 700; font-size: 10px; border-radius: 4px; }
  .barcode { margin: 10px 0; padding: 8px; text-align: center; border: 1px dashed #0b1633; background: #f8fafc; font-family: monospace; font-size: 14px; font-weight: 800; letter-spacing: 2px; }
  .sec { border-top: 1px solid #cbd5e1; padding-top: 7px; margin-top: 7px; }
  table { width: 100%; border-collapse: collapse; margin-top: 6px; font-size: 10px; }
  th, td { border: 1px solid #cbd5e1; padding: 4px; text-align: left; }
  @media print { .no-print { display: none; } body { margin: 0; } }
</style></head><body>
<div class="no-print" style="margin-bottom:10px;">
  <button onclick="window.print()" style="background:#0b1633;color:#fff;border:none;padding:7px 14px;border-radius:6px;font-weight:700;cursor:pointer;">Print 4x6 Label</button>
</div>
<div class="label">
  <div class="hdr">
    <div class="ch">${escapeHtml(order.channel_name.toUpperCase())}</div>
    <div class="mode">${order.order_type === "b2b_po" ? "B2B Q-COM ASN" : order.payment_mode.toUpperCase()}</div>
  </div>
  <div><strong>${order.order_type === "b2b_po" ? "PO Number" : "Order ID"}:</strong> ${escapeHtml(order.external_order_id)}</div>
  <div><strong>Invoice:</strong> ${escapeHtml(order.invoice_number ?? "Pending")} | <strong>Weight:</strong> ${(totalWeightG / 1000).toFixed(2)} kg | <strong>Qty:</strong> ${totalQty}</div>
  <div class="barcode">||||| ||| |||| ${escapeHtml(trackingCode)} |||| ||| |||||</div>
  <div class="sec">
    <strong>SHIP TO:</strong><br/>
    <strong>${escapeHtml(order.buyer_name)}</strong><br/>
    ${escapeHtml(order.shipping_address_line)}<br/>
    ${order.buyer_gstin ? `<strong>GSTIN:</strong> ${escapeHtml(order.buyer_gstin)}<br/>` : ""}
    ${order.appointment_slot ? `<strong>Dock Appointment:</strong> ${escapeHtml(order.appointment_slot)}` : `<strong>Courier:</strong> ${escapeHtml(order.courier_name ?? "Assigned at Pickup")}`}
  </div>
  <div class="sec">
    <strong>FEFO Food Compliance:</strong> Batch <code>${escapeHtml(firstBatch)}</code> • Exp <code>${escapeHtml(firstExp)}</code> • Shelf Life: <strong>${order.items[0]?.remaining_shelf_life_pct ?? "-"}%</strong>
  </div>
  <table>
    <thead><tr><th>SKU</th><th>Listing ID</th><th>Qty</th></tr></thead>
    <tbody>
      ${order.items.map((i) => `<tr><td>${escapeHtml(i.internal_sku)}</td><td>${escapeHtml(i.external_listing_id)}</td><td>${i.quantity}</td></tr>`).join("")}
    </tbody>
  </table>
  <div class="sec" style="font-size:10px;color:#475569;">
    <strong>SHIP FROM:</strong> Chirasvi Retail Pvt. Ltd. (Dry Fruit Farm), Jaipur HQ 302001 • FSSAI 12226026000412
  </div>
</div></body></html>`;
  }
}
