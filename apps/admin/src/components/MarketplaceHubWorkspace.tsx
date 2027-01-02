import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  Download,
  FileText,
  IndianRupee,
  Link2,
  PackageCheck,
  Printer,
  RefreshCw,
  RotateCcw,
  Settings2,
  ShieldAlert,
  ShoppingBag,
  Zap,
} from "lucide-react";
import type { MarketplaceChannelCode } from "@dff/contracts";
import { dffColors } from "@dff/design-tokens";
import { formatPaiseToInr } from "@dff/validation";
import { adminFetch, getAdminApiBaseUrl, type AdminStaffSession } from "../lib/admin-api";

/* ============================================================================
 * Omnichannel Marketplaces & Quick-Commerce Hub Workspace
 * Connects Amazon India, Flipkart, Meesho, Blinkit, Swiggy Instamart, Zepto & JioMart
 * directly to DFF Master Stock ATP, FEFO Shelf-Life Gate, GST Billing, Quarantine & Payouts.
 * ============================================================================ */

interface ChannelDto {
  channel: MarketplaceChannelCode;
  display_name: string;
  short_badge: string;
  brand_color: string;
  operating_model: "b2c_marketplace" | "qcom_b2b_po";
  fulfillment_modes: string[];
  enabled: boolean;
  mode: "sandbox" | "live" | "disabled";
  seller_or_vendor_id: string;
  api_base_url: string;
  default_location_id: string;
  allocation_pct: number;
  safety_buffer_units: number;
  min_shelf_life_pct: number;
  commission_bps: number;
  shipping_fee_paise_default: number;
  tcs_bps: number;
  tds_bps: number;
  auto_stock_sync: boolean;
  auto_invoice_on_pack: boolean;
  configured: boolean;
  masked_credential: string;
  webhook_path: string;
  last_synced_at: string | null;
}

interface ListingDto {
  id: string;
  channel: MarketplaceChannelCode;
  channel_name: string;
  variant_id: string;
  internal_sku: string;
  product_name: string;
  pack_label: string;
  hsn_code: string;
  gst_rate_bps: number;
  external_listing_id: string;
  external_sku: string;
  ean_barcode: string;
  channel_mrp_paise: number;
  channel_price_paise: number;
  buffer_override_units: number;
  active: boolean;
  master_atp_qty: number;
  planned_push_qty: number;
  last_pushed_qty: number;
  sync_status: string;
  last_pushed_at: string | null;
}

interface OrderItemDto {
  variant_id: string;
  internal_sku: string;
  external_listing_id: string;
  product_name: string;
  hsn_code: string;
  gst_rate_bps: number;
  quantity: number;
  unit_price_paise: number;
  line_total_paise: number;
  picked_batch_lot: string | null;
  picked_expiry_iso: string | null;
  remaining_shelf_life_pct: number | null;
}

interface OrderDto {
  id: string;
  channel: MarketplaceChannelCode;
  channel_name: string;
  order_type: "b2c_order" | "b2b_po";
  external_order_id: string;
  status: string;
  payment_mode: string;
  buyer_name: string;
  buyer_gstin: string | null;
  buyer_state_code: string;
  dark_store_or_city: string;
  shipping_address_line: string;
  fulfillment_location_id: string;
  sla_dispatch_by: string;
  appointment_slot: string | null;
  asn_number: string | null;
  awb_number: string | null;
  courier_name: string | null;
  items: OrderItemDto[];
  gross_amount_paise: number;
  taxable_value_paise: number;
  tax_paise: number;
  commission_paise: number;
  shipping_fee_paise: number;
  tcs_paise: number;
  tds_paise: number;
  expected_net_payout_paise: number;
  invoice_id: string | null;
  invoice_number: string | null;
  challan_number: string | null;
  grn_received_qty: number | null;
  shortage_credit_note_number: string | null;
  created_at: string;
}

interface SettlementDto {
  id: string;
  channel: MarketplaceChannelCode;
  settlement_batch_id: string;
  external_order_id: string;
  gross_amount_paise: number;
  commission_paise: number;
  shipping_fee_paise: number;
  tcs_paise: number;
  tds_paise: number;
  return_deduction_paise: number;
  expected_net_paise: number;
  settled_net_paise: number;
  variance_paise: number;
  bank_utr: string;
  status: "matched" | "mismatch_exception" | "pending_payout";
  reconciled_at: string;
}

interface ReturnDto {
  id: string;
  channel: MarketplaceChannelCode;
  marketplace_order_id: string;
  external_order_id: string;
  internal_sku: string;
  quantity: number;
  return_type: string;
  warehouse_quarantine_id: string;
  auto_restocked: false;
  claim_ref: string | null;
  claim_status: string;
  credit_note_number: string | null;
  notes: string;
  created_at: string;
}

interface ProfitRowDto {
  channel: MarketplaceChannelCode;
  display_name: string;
  operating_model: "b2c_marketplace" | "qcom_b2b_po";
  orders_count: number;
  units_sold: number;
  gross_gmv_paise: number;
  gst_tax_paise: number;
  commission_paise: number;
  shipping_fee_paise: number;
  tcs_tds_paise: number;
  return_deductions_paise: number;
  expected_net_payout_paise: number;
  settled_net_paise: number;
  variance_paise: number;
  realization_pct: number;
}

interface StockLogDto {
  id: string;
  channel: MarketplaceChannelCode;
  internal_sku: string;
  external_listing_id: string;
  trigger_reason: string;
  master_atp_qty: number;
  safety_buffer_qty: number;
  allocation_pct: number;
  pushed_qty: number;
  mode: string;
  status: string;
  synced_at: string;
}

interface MarketplaceOverviewDto {
  kpis: {
    connected_channels: number;
    total_channels: number;
    mapped_listings: number;
    total_orders_and_pos: number;
    qcom_pos_count: number;
    b2c_orders_count: number;
    total_gmv_paise: number;
    expected_net_payout_paise: number;
    uninvoiced_count: number;
    quarantined_returns_count: number;
    settlement_mismatch_count: number;
  };
  channels: ChannelDto[];
  listings: ListingDto[];
  orders: OrderDto[];
  settlements: SettlementDto[];
  returns: ReturnDto[];
  profitability: ProfitRowDto[];
  stock_sync_logs: StockLogDto[];
}

type HubTab = "channels" | "orders" | "stock" | "billing" | "returns" | "payouts";

const DFF_KNOWN_SKUS = [
  "DFF-MAMRA-250G",
  "DFF-MAMRA-500G",
  "DFF-MAMRA-1KG",
  "DFF-W180-250G",
  "DFF-W180-500G",
  "DFF-W180-1KG",
  "DFF-WAL-250G",
  "DFF-WAL-500G",
  "DFF-MDJ-500G",
  "DFF-MDJ-1KG",
];

function formatSignedPaiseToInr(paise: number): string {
  const safe = Number.isFinite(paise) ? Math.round(paise) : 0;
  if (safe < 0) return `-${formatPaiseToInr(Math.abs(safe))}`;
  return formatPaiseToInr(safe);
}

function csvEscape(v: string | number | null | undefined): string {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

function triggerCsvDownload(filename: string, headers: string[], rows: Array<Array<string | number | null | undefined>>) {
  const lines = [headers.map(csvEscape).join(","), ...rows.map((r) => r.map(csvEscape).join(","))];
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function MarketplaceHubWorkspace({ session }: { session: AdminStaffSession }) {
  const [tab, setTab] = useState<HubTab>("channels");
  const [data, setData] = useState<MarketplaceOverviewDto | null>(null);
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Channel config editor state
  const [editingChannel, setEditingChannel] = useState<MarketplaceChannelCode | null>(null);
  const [cfgSellerId, setCfgSellerId] = useState("");
  const [cfgApiKey, setCfgApiKey] = useState("");
  const [cfgApiSecret, setCfgApiSecret] = useState("");
  const [cfgAllocPct, setCfgAllocPct] = useState("100");
  const [cfgBuffer, setCfgBuffer] = useState("2");
  const [cfgMinShelf, setCfgMinShelf] = useState("75");
  const [cfgCommPct, setCfgCommPct] = useState("11.5");
  const [cfgAutoStock, setCfgAutoStock] = useState(true);
  const [cfgAutoInv, setCfgAutoInv] = useState(false);
  const [cfgEnabled, setCfgEnabled] = useState(true);

  // Orders filter + pack / GRN inline controls
  const [orderTypeFilter, setOrderTypeFilter] = useState<"all" | "b2c_order" | "b2b_po">("all");
  const [orderChannelFilter, setOrderChannelFilter] = useState<string>("all");
  const [pullChannel, setPullChannel] = useState<MarketplaceChannelCode>("blinkit");
  const [packLot, setPackLot] = useState("LOT-JPR-2026-F1");
  const [packExpiry, setPackExpiry] = useState("2027-07-30");
  const [packShelfPct, setPackShelfPct] = useState("88");
  const [grnQtyByOrder, setGrnQtyByOrder] = useState<Record<string, string>>({});
  const [invexaInputsByOrder, setInvexaInputsByOrder] = useState<
    Record<
      string,
      {
        invoiceNumber: string;
        invoiceDate: string;
        selfShip: boolean;
        deliveryPart: string;
      }
    >
  >({});
  const [invexaBilledByOrder, setInvexaBilledByOrder] = useState<
    Record<
      string,
      {
        externalNumber: string;
        invoiceDate: string | null;
        externalUrl: string | null;
        channelSelfShip: boolean;
        buyerName: string | null;
        buyerGstin: string | null;
        channelOrderId: string | null;
      }
    >
  >({});

  // SKU Listing mapping form
  const [mapChannel, setMapChannel] = useState<MarketplaceChannelCode>("amazon_in");
  const [mapSku, setMapSku] = useState("DFF-WAL-500G");
  const [mapExtId, setMapExtId] = useState("B0DFFWAL500");
  const [mapPriceInr, setMapPriceInr] = useState("929");
  const [mapMrpInr, setMapMrpInr] = useState("1040");
  const [mapBuffer, setMapBuffer] = useState("0");

  // Return Quarantine form
  const [retOrderId, setRetOrderId] = useState("");
  const [retType, setRetType] = useState<"customer_return" | "rto" | "qcom_short_grn" | "qcom_damaged">("customer_return");
  const [retQty, setRetQty] = useState("1");
  const [retClaim, setRetClaim] = useState("");
  const [retIssueCn, setRetIssueCn] = useState(true);

  // Settlement recording form
  const [stlChannel, setStlChannel] = useState<MarketplaceChannelCode>("blinkit");
  const [stlExtOrder, setStlExtOrder] = useState("");
  const [stlSettledInr, setStlSettledInr] = useState("");
  const [stlReturnDedInr, setStlReturnDedInr] = useState("0");
  const [stlUtr, setStlUtr] = useState("");

  const loadOverview = useCallback(async () => {
    const res = await adminFetch<MarketplaceOverviewDto>("/v1/admin/marketplaces/overview", session);
    if (res.ok) {
      setData(res.data);
    } else {
      setNotice({ kind: "err", text: `RBAC / API Error (${res.status}): ${res.message}` });
    }
  }, [session]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const openChannelEditor = (ch: ChannelDto) => {
    setEditingChannel(ch.channel);
    setCfgSellerId(ch.seller_or_vendor_id);
    setCfgApiKey("");
    setCfgApiSecret("");
    setCfgAllocPct(String(ch.allocation_pct));
    setCfgBuffer(String(ch.safety_buffer_units));
    setCfgMinShelf(String(ch.min_shelf_life_pct));
    setCfgCommPct((ch.commission_bps / 100).toFixed(2));
    setCfgAutoStock(ch.auto_stock_sync);
    setCfgAutoInv(ch.auto_invoice_on_pack);
    setCfgEnabled(ch.enabled);
  };

  const handleSaveChannelConfig = async () => {
    if (!editingChannel) return;
    setBusy(true);
    const res = await adminFetch<{ channel: ChannelDto }>(
      `/v1/admin/marketplaces/channels/${encodeURIComponent(editingChannel)}`,
      session,
      {
        method: "PATCH",
        body: JSON.stringify({
          enabled: cfgEnabled,
          seller_or_vendor_id: cfgSellerId,
          api_key_or_token: cfgApiKey.trim() || undefined,
          api_secret_or_refresh_token: cfgApiSecret.trim() || undefined,
          allocation_pct: Number(cfgAllocPct),
          safety_buffer_units: Number(cfgBuffer),
          min_shelf_life_pct: Number(cfgMinShelf),
          commission_bps: Math.round(Number(cfgCommPct) * 100),
          auto_stock_sync: cfgAutoStock,
          auto_invoice_on_pack: cfgAutoInv,
        }),
      },
    );
    setBusy(false);
    if (res.ok) {
      setNotice({
        kind: "ok",
        text: `Saved ${res.data.channel.display_name} (${res.data.channel.mode.toUpperCase()}) — Allocation ${res.data.channel.allocation_pct}%, Buffer ${res.data.channel.safety_buffer_units}, Min Shelf-Life ${res.data.channel.min_shelf_life_pct}%.`,
      });
      setEditingChannel(null);
      void loadOverview();
    } else {
      setNotice({ kind: "err", text: `Save failed (${res.status}): ${res.message}` });
    }
  };

  const handleTestChannel = async (ch: MarketplaceChannelCode) => {
    setBusy(true);
    const res = await adminFetch<{ ok: boolean; mode: string; latency_ms: number; message: string }>(
      `/v1/admin/marketplaces/channels/${encodeURIComponent(ch)}/test`,
      session,
      { method: "POST", body: JSON.stringify({}) },
    );
    setBusy(false);
    if (res.ok) {
      setNotice({ kind: "ok", text: `${res.data.message} (${res.data.latency_ms}ms)` });
      void loadOverview();
    } else {
      setNotice({ kind: "err", text: `Connection test failed (${res.status}): ${res.message}` });
    }
  };

  const handlePullOrders = async (ch: MarketplaceChannelCode) => {
    setBusy(true);
    const res = await adminFetch<{ pulled_count: number; mode: string; orders: OrderDto[] }>(
      `/v1/admin/marketplaces/channels/${encodeURIComponent(ch)}/pull-orders`,
      session,
      { method: "POST", body: JSON.stringify({}) },
    );
    setBusy(false);
    if (res.ok) {
      const ids = res.data.orders.map((o) => o.external_order_id).join(", ");
      setNotice({
        kind: "ok",
        text: `Pulled ${res.data.pulled_count} new order/PO from ${ch} (${res.data.mode})${ids ? `: ${ids}` : ""}.`,
      });
      void loadOverview();
    } else {
      setNotice({ kind: "err", text: `Pull failed (${res.status}): ${res.message}` });
    }
  };

  const handleSyncStock = async (channel?: MarketplaceChannelCode) => {
    setBusy(true);
    const res = await adminFetch<{ synced_count: number; failed_count: number }>(
      "/v1/admin/marketplaces/stock/sync",
      session,
      {
        method: "POST",
        body: JSON.stringify({
          channel: channel ?? undefined,
          trigger_reason: channel ? `manual_sync:${channel}` : "manual_sync:all_channels",
        }),
      },
    );
    setBusy(false);
    if (res.ok) {
      setNotice({
        kind: "ok",
        text: `Stock synced across ${channel ?? "ALL connected channels"}: ${res.data.synced_count} listing(s) updated, ${res.data.failed_count} failed.`,
      });
      void loadOverview();
    } else {
      setNotice({ kind: "err", text: `Stock sync failed (${res.status}): ${res.message}` });
    }
  };

  const handleUpsertListing = async () => {
    setBusy(true);
    const res = await adminFetch<{ listing: ListingDto }>(
      "/v1/admin/marketplaces/listings",
      session,
      {
        method: "POST",
        body: JSON.stringify({
          channel: mapChannel,
          internal_sku: mapSku,
          external_listing_id: mapExtId,
          channel_price_paise: Math.round(Number(mapPriceInr) * 100),
          channel_mrp_paise: Math.round(Number(mapMrpInr) * 100),
          buffer_override_units: Number(mapBuffer || 0),
          active: true,
        }),
      },
    );
    setBusy(false);
    if (res.ok) {
      setNotice({
        kind: "ok",
        text: `Mapped ${res.data.listing.internal_sku} → ${res.data.listing.external_listing_id} on ${mapChannel}. Click "Sync Stock" to push live inventory.`,
      });
      void loadOverview();
    } else {
      setNotice({ kind: "err", text: `Mapping rejected (${res.status}): ${res.message}` });
    }
  };

  const handleOrderAction = async (
    order: OrderDto,
    action: "accept" | "pack" | "invoice" | "dispatch" | "complete",
  ) => {
    setBusy(true);
    let payload: Record<string, unknown> = {};
    if (action === "pack") {
      payload = {
        batch_lot: packLot,
        expiry_iso: `${packExpiry}T00:00:00.000Z`,
        remaining_shelf_life_pct: Number(packShelfPct),
      };
    } else if (action === "complete" && grnQtyByOrder[order.id]) {
      payload = { grn_received_qty: Number(grnQtyByOrder[order.id]) };
    }

    const res = await adminFetch<Record<string, unknown>>(
      `/v1/admin/marketplaces/orders/${encodeURIComponent(order.id)}/${action}`,
      session,
      { method: "POST", body: JSON.stringify(payload) },
    );
    setBusy(false);
    if (res.ok) {
      const extra =
        action === "accept"
          ? ` — Stock reserved & auto-synced to ${String(res.data.stock_fanout_synced ?? 0)} channel listings!`
          : action === "invoice"
            ? ` — GST Invoice ${(res.data.invoice as { invoice_number?: string } | undefined)?.invoice_number ?? "issued"}!`
            : action === "complete" && Number(res.data.shortage_qty ?? 0) > 0
              ? ` — Short-GRN (${String(res.data.shortage_qty)} short) logged & Credit Note ${String(res.data.credit_note_number ?? "created")}!`
              : "";
      setNotice({
        kind: "ok",
        text: `${order.channel_name} ${order.external_order_id}: '${action}' succeeded${extra}`,
      });
      void loadOverview();
    } else {
      setNotice({ kind: "err", text: `${action.toUpperCase()} blocked (${res.status}): ${res.message}` });
    }
  };

  const handleBulkInvoices = async () => {
    setBusy(true);
    const res = await adminFetch<{ generated_count: number }>(
      "/v1/admin/marketplaces/invoices/bulk",
      session,
      { method: "POST", body: JSON.stringify({}) },
    );
    setBusy(false);
    if (res.ok) {
      setNotice({
        kind: "ok",
        text: `Bulk GST Billing complete: ${res.data.generated_count} new GST invoice(s) generated & synced to Payments & Finance.`,
      });
      void loadOverview();
    } else {
      setNotice({ kind: "err", text: `Bulk invoicing failed (${res.status}): ${res.message}` });
    }
  };

  const getInvexaInput = (orderId: string) =>
    invexaInputsByOrder[orderId] ?? {
      invoiceNumber: "",
      invoiceDate: new Date().toISOString().slice(0, 10),
      selfShip: false,
      deliveryPart: "",
    };

  const updateInvexaInput = (
    orderId: string,
    patch: Partial<{ invoiceNumber: string; invoiceDate: string; selfShip: boolean; deliveryPart: string }>,
  ) => {
    setInvexaInputsByOrder((prev) => ({
      ...prev,
      [orderId]: {
        ...(prev[orderId] ?? {
          invoiceNumber: "",
          invoiceDate: new Date().toISOString().slice(0, 10),
          selfShip: false,
          deliveryPart: "",
        }),
        ...patch,
      },
    }));
  };

  const isInvexaOrderReady = (order: OrderDto): boolean => {
    const inp = getInvexaInput(order.id);
    if (order.channel === "amazon_in") {
      return (
        /^[A-Za-z0-9/-]{1,16}$/.test(inp.invoiceNumber.trim()) &&
        /^\d{4}-\d{2}-\d{2}$/.test(inp.invoiceDate.trim())
      );
    }
    if (order.channel === "flipkart") {
      if (inp.selfShip) return true;
      return (
        /^[A-Za-z0-9/-]{1,16}$/.test(inp.invoiceNumber.trim()) &&
        /^\d{4}-\d{2}-\d{2}$/.test(inp.invoiceDate.trim())
      );
    }
    return true;
  };

  const handleBillInInvexa = async (order: OrderDto) => {
    const inp = getInvexaInput(order.id);
    const payload: Record<string, unknown> = {};
    if (order.channel === "amazon_in") {
      payload.channel_invoice_number = inp.invoiceNumber.trim();
      payload.channel_invoice_date = inp.invoiceDate.trim();
    } else if (order.channel === "flipkart") {
      if (inp.selfShip) {
        payload.channel_self_ship = true;
      } else {
        payload.channel_invoice_number = inp.invoiceNumber.trim();
        payload.channel_invoice_date = inp.invoiceDate.trim();
      }
    } else if ((order.channel === "blinkit" || order.channel === "zepto") && inp.deliveryPart.trim()) {
      payload.delivery_part = Number(inp.deliveryPart.trim());
    }

    setBusy(true);
    const res = await adminFetch<{
      ok: boolean;
      record?: {
        external_number?: string;
        invoice_date?: string | null;
        external_url?: string | null;
        channel?: string;
        channel_order_id?: string | null;
        channel_self_ship?: boolean;
        buyer_name?: string | null;
        buyer_gstin?: string | null;
      };
      error?: { code?: string; message?: string };
    }>(`/v1/admin/marketplaces/orders/${encodeURIComponent(order.id)}/bill-invexa`, session, {
      method: "POST",
      body: JSON.stringify(payload),
    });
    setBusy(false);
    if (res.ok && res.data.record?.external_number) {
      const rec = res.data.record;
      setInvexaBilledByOrder((prev) => ({
        ...prev,
        [order.id]: {
          externalNumber: rec.external_number!,
          invoiceDate: rec.invoice_date ?? null,
          externalUrl: rec.external_url ?? null,
          channelSelfShip: Boolean(rec.channel_self_ship),
          buyerName: rec.buyer_name ?? null,
          buyerGstin: rec.buyer_gstin ?? null,
          channelOrderId: rec.channel_order_id ?? order.external_order_id,
        },
      }));
      const extraTag = rec.channel_self_ship
        ? " (Flipkart Self-Ship → FLK series)"
        : rec.buyer_gstin
          ? ` (B2B PO Bill-To: ${rec.buyer_name ?? order.buyer_name} • GSTIN ${rec.buyer_gstin})`
          : "";
      setNotice({
        kind: "ok",
        text: `Invexa One billed ${order.channel_name} (${rec.channel_order_id ?? order.external_order_id}) → ${rec.external_number}${extraTag}!`,
      });
      void loadOverview();
    } else if (res.ok) {
      setNotice({
        kind: "err",
        text: `Invexa One rejected (${res.data.error?.code ?? "error"}): ${res.data.error?.message ?? "Rejected"}`,
      });
    } else {
      setNotice({
        kind: "err",
        text: `Invexa One rejected (HTTP ${res.status}): ${res.message}`,
      });
    }
  };

  const handleLogReturn = async () => {
    if (!retOrderId) {
      setNotice({ kind: "err", text: "Select an order/PO first to log a quarantined return." });
      return;
    }
    setBusy(true);
    const res = await adminFetch<{ return_record: ReturnDto }>(
      `/v1/admin/marketplaces/orders/${encodeURIComponent(retOrderId)}/return`,
      session,
      {
        method: "POST",
        body: JSON.stringify({
          quantity: Number(retQty || 1),
          return_type: retType,
          claim_ref: retClaim.trim() || undefined,
          issue_credit_note: retIssueCn,
        }),
      },
    );
    setBusy(false);
    if (res.ok) {
      setNotice({
        kind: "ok",
        text: `Return quarantined (${res.data.return_record.warehouse_quarantine_id.slice(0, 8)} • Auto-Restock BLOCKED)${res.data.return_record.credit_note_number ? ` + Credit Note ${res.data.return_record.credit_note_number}` : ""}.`,
      });
      setRetClaim("");
      void loadOverview();
    } else {
      setNotice({ kind: "err", text: `Return log failed (${res.status}): ${res.message}` });
    }
  };

  const handleRecordSettlement = async () => {
    if (!stlExtOrder.trim() || !stlSettledInr.trim()) {
      setNotice({ kind: "err", text: "Enter External Order/PO # and Settled Bank Amount (INR)." });
      return;
    }
    setBusy(true);
    const res = await adminFetch<{ settlement: SettlementDto }>(
      "/v1/admin/marketplaces/settlements",
      session,
      {
        method: "POST",
        body: JSON.stringify({
          channel: stlChannel,
          external_order_id: stlExtOrder.trim(),
          settled_net_paise: Math.round(Number(stlSettledInr) * 100),
          return_deduction_paise: Math.round(Number(stlReturnDedInr || 0) * 100),
          bank_utr: stlUtr.trim() || undefined,
        }),
      },
    );
    setBusy(false);
    if (res.ok) {
      const s = res.data.settlement;
      setNotice({
        kind: s.status === "matched" ? "ok" : "err",
        text:
          s.status === "matched"
            ? `Reconciled ${s.external_order_id} (${s.bank_utr}): MATCHED (${formatSignedPaiseToInr(s.settled_net_paise)}).`
            : `MISMATCH ALERT on ${s.external_order_id}: Expected ${formatSignedPaiseToInr(s.expected_net_paise)} vs Bank ${formatSignedPaiseToInr(s.settled_net_paise)} (Variance ${formatSignedPaiseToInr(s.variance_paise)}).`,
      });
      setStlExtOrder("");
      setStlSettledInr("");
      setStlUtr("");
      void loadOverview();
    } else {
      setNotice({ kind: "err", text: `Settlement failed (${res.status}): ${res.message}` });
    }
  };

  const handleExportOmnichannelGstCsv = () => {
    if (!data) return;
    const headers = [
      "Channel",
      "Supply_Type",
      "Order_or_PO_Number",
      "GST_Invoice_Number",
      "Buyer_Name",
      "Buyer_GSTIN",
      "Place_Of_Supply_State",
      "Tax_Type",
      "Taxable_Value_INR",
      "GST_Tax_INR",
      "Gross_Invoice_INR",
      "Marketplace_Commission_INR",
      "Shipping_Fee_INR",
      "TCS_Sec52_INR",
      "TDS_194O_INR",
      "Expected_Net_Payout_INR",
      "Status",
    ];
    const rows = data.orders.map((o) => [
      o.channel_name,
      o.order_type === "b2b_po" ? "B2B_QCOM_PO" : "B2C_MARKETPLACE",
      o.external_order_id,
      o.invoice_number ?? "UNINVOICED",
      o.buyer_name,
      o.buyer_gstin ?? "UNREGISTERED",
      o.buyer_state_code,
      o.buyer_state_code === "08" ? "CGST+SGST" : "IGST",
      (o.taxable_value_paise / 100).toFixed(2),
      (o.tax_paise / 100).toFixed(2),
      (o.gross_amount_paise / 100).toFixed(2),
      (o.commission_paise / 100).toFixed(2),
      (o.shipping_fee_paise / 100).toFixed(2),
      (o.tcs_paise / 100).toFixed(2),
      (o.tds_paise / 100).toFixed(2),
      (o.expected_net_payout_paise / 100).toFixed(2),
      o.status,
    ]);
    triggerCsvDownload(`DFF_Omnichannel_GSTR1_Tally_${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
    setNotice({ kind: "ok", text: `Exported ${rows.length} omnichannel order/PO rows to GSTR-1 / Tally CSV.` });
  };

  const handleExportSettlementCsv = () => {
    if (!data) return;
    const headers = [
      "Channel",
      "Settlement_Batch",
      "External_Order_PO",
      "Bank_UTR",
      "Gross_INR",
      "Commission_INR",
      "Shipping_INR",
      "TCS_INR",
      "TDS_INR",
      "Return_Deduction_INR",
      "Expected_Net_INR",
      "Settled_Bank_INR",
      "Variance_INR",
      "Status",
    ];
    const rows = data.settlements.map((s) => [
      s.channel,
      s.settlement_batch_id,
      s.external_order_id,
      s.bank_utr,
      (s.gross_amount_paise / 100).toFixed(2),
      (s.commission_paise / 100).toFixed(2),
      (s.shipping_fee_paise / 100).toFixed(2),
      (s.tcs_paise / 100).toFixed(2),
      (s.tds_paise / 100).toFixed(2),
      (s.return_deduction_paise / 100).toFixed(2),
      (s.expected_net_paise / 100).toFixed(2),
      (s.settled_net_paise / 100).toFixed(2),
      (s.variance_paise / 100).toFixed(2),
      s.status,
    ]);
    triggerCsvDownload(`DFF_Marketplace_Payout_Reconciliation_${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
    setNotice({ kind: "ok", text: `Exported ${rows.length} marketplace settlement rows to CSV.` });
  };

  const filteredOrders = useMemo(() => {
    if (!data) return [];
    return data.orders.filter((o) => {
      if (orderTypeFilter !== "all" && o.order_type !== orderTypeFilter) return false;
      if (orderChannelFilter !== "all" && o.channel !== orderChannelFilter) return false;
      return true;
    });
  }, [data, orderTypeFilter, orderChannelFilter]);

  const apiBase = getAdminApiBaseUrl();

  const cardStyle = {
    backgroundColor: dffColors.white,
    border: `1px solid ${dffColors.border}`,
    borderRadius: "8px",
    padding: "16px",
    minWidth: 0,
  } as const;

  const inputStyle = {
    minHeight: "34px",
    padding: "4px 8px",
    borderRadius: "6px",
    border: `1px solid ${dffColors.border}`,
    fontSize: "0.8125rem",
    width: "100%",
    boxSizing: "border-box" as const,
  };

  const subTabs: Array<{ id: HubTab; label: string; icon: typeof ShoppingBag }> = [
    { id: "channels", label: `Channels & API (${data?.channels.length ?? 7})`, icon: Link2 },
    { id: "orders", label: `Orders & Q-Com POs (${data?.orders.length ?? 0})`, icon: ShoppingBag },
    { id: "stock", label: `Unified Stock & SKUs (${data?.listings.length ?? 0})`, icon: Boxes },
    { id: "billing", label: `GST Billing & B2B`, icon: FileText },
    { id: "returns", label: `Returns Quarantine (${data?.returns.length ?? 0})`, icon: RotateCcw },
    { id: "payouts", label: `Payouts & P&L`, icon: IndianRupee },
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "16px", minWidth: 0 }}>
      {/* Header Banner */}
      <div
        style={{
          ...cardStyle,
          background: `linear-gradient(135deg, ${dffColors.brandNavy} 0%, ${dffColors.deepNavy} 100%)`,
          color: dffColors.white,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "12px",
        }}
      >
        <div>
          <div style={{ fontSize: "0.75rem", color: dffColors.brandGold, fontWeight: 700, letterSpacing: "0.06em" }}>
            OMNICHANNEL MARKETPLACE &amp; QUICK-COMMERCE HUB
          </div>
          <h2 style={{ margin: "2px 0 4px", fontSize: "1.25rem", color: dffColors.white }}>
            Amazon • Flipkart • Meesho • Blinkit • Swiggy Instamart • Zepto • JioMart
          </h2>
          <div style={{ fontSize: "0.8125rem", color: dffColors.champagne }}>
            Single Master HQ Stock Pool • Automatic Anti-Oversell Sync • FEFO ≥75% Q-Com Gate • Unified GST &amp; Tally Billing
          </div>
        </div>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSyncStock()}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              minHeight: "36px",
              padding: "0 12px",
              borderRadius: "6px",
              border: "none",
              backgroundColor: dffColors.brandGold,
              color: dffColors.brandNavy,
              fontWeight: 700,
              fontSize: "0.8125rem",
              cursor: "pointer",
            }}
          >
            <Zap size={15} /> Sync Stock to All Channels
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleBulkInvoices()}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              minHeight: "36px",
              padding: "0 12px",
              borderRadius: "6px",
              border: `1px solid ${dffColors.brandGold}`,
              backgroundColor: "transparent",
              color: dffColors.white,
              fontWeight: 600,
              fontSize: "0.8125rem",
              cursor: "pointer",
            }}
          >
            <FileText size={15} /> Bulk GST Billing
          </button>
          <button
            type="button"
            onClick={handleExportOmnichannelGstCsv}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              minHeight: "36px",
              padding: "0 12px",
              borderRadius: "6px",
              border: "1px solid rgba(255,255,255,0.3)",
              backgroundColor: "rgba(255,255,255,0.08)",
              color: dffColors.white,
              fontWeight: 600,
              fontSize: "0.8125rem",
              cursor: "pointer",
            }}
          >
            <Download size={15} /> GSTR-1 / Tally CSV
          </button>
          <button
            type="button"
            onClick={() => void loadOverview()}
            aria-label="Refresh Marketplace Hub"
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              minHeight: "36px",
              width: "36px",
              borderRadius: "6px",
              border: "1px solid rgba(255,255,255,0.3)",
              backgroundColor: "transparent",
              color: dffColors.white,
              cursor: "pointer",
            }}
          >
            <RefreshCw size={15} />
          </button>
        </div>
      </div>

      {/* Status Notice Banner */}
      {notice && (
        <div
          role="status"
          style={{
            padding: "10px 14px",
            borderRadius: "6px",
            fontSize: "0.8125rem",
            fontWeight: 600,
            backgroundColor: notice.kind === "ok" ? "#ECFDF5" : "#FEF2F2",
            border: `1px solid ${notice.kind === "ok" ? "#10B981" : "#EF4444"}`,
            color: notice.kind === "ok" ? "#065F46" : "#991B1B",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "12px",
          }}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            style={{ border: "none", background: "transparent", cursor: "pointer", fontWeight: 700, color: "inherit" }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Executive KPI Strip */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
          gap: "10px",
        }}
      >
        {[
          {
            label: "Connected Channels",
            val: `${data?.kpis.connected_channels ?? 0} / ${data?.kpis.total_channels ?? 7}`,
            sub: `${data?.kpis.mapped_listings ?? 0} mapped SKUs`,
            color: dffColors.brandNavy,
          },
          {
            label: "Orders & Q-Com POs",
            val: String(data?.kpis.total_orders_and_pos ?? 0),
            sub: `${data?.kpis.b2c_orders_count ?? 0} B2C • ${data?.kpis.qcom_pos_count ?? 0} Q-Com POs`,
            color: dffColors.brandNavy,
          },
          {
            label: "Channel Gross GMV",
            val: formatPaiseToInr(data?.kpis.total_gmv_paise ?? 0),
            sub: "GST-inclusive omnichannel",
            color: dffColors.brandNavy,
          },
          {
            label: "Expected Net Payout",
            val: formatSignedPaiseToInr(data?.kpis.expected_net_payout_paise ?? 0),
            sub: "After comm, ship, TCS/TDS",
            color: dffColors.sage,
          },
          {
            label: "Pending GST Bills",
            val: String(data?.kpis.uninvoiced_count ?? 0),
            sub: "Ready for 1-click invoicing",
            color: (data?.kpis.uninvoiced_count ?? 0) > 0 ? "#B45309" : dffColors.sage,
          },
          {
            label: "Alerts (Mismatch / QC)",
            val: `${data?.kpis.settlement_mismatch_count ?? 0} / ${data?.kpis.quarantined_returns_count ?? 0}`,
            sub: "Payout diff / Quarantine",
            color: (data?.kpis.settlement_mismatch_count ?? 0) > 0 ? "#B91C1C" : dffColors.sage,
          },
        ].map((k) => (
          <div key={k.label} style={{ ...cardStyle, padding: "12px 14px" }}>
            <div style={{ fontSize: "0.72rem", color: dffColors.mutedText, fontWeight: 600 }}>{k.label}</div>
            <div style={{ fontSize: "1.25rem", fontWeight: 800, color: k.color, marginTop: "2px" }}>{k.val}</div>
            <div style={{ fontSize: "0.7rem", color: dffColors.mutedText, marginTop: "2px" }}>{k.sub}</div>
          </div>
        ))}
      </div>

      {/* Sub-navigation Tabs */}
      <div
        role="tablist"
        aria-label="Marketplace Hub Sections"
        style={{ display: "flex", gap: "8px", flexWrap: "wrap", borderBottom: `1px solid ${dffColors.border}`, paddingBottom: "10px" }}
      >
        {subTabs.map((t) => {
          const Icon = t.icon;
          const isActive = tab === t.id;
          return (
            <button
              key={t.id}
              role="tab"
              aria-selected={isActive}
              type="button"
              onClick={() => setTab(t.id)}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                minHeight: "36px",
                padding: "0 14px",
                borderRadius: "6px",
                border: `1px solid ${isActive ? dffColors.brandNavy : dffColors.border}`,
                backgroundColor: isActive ? dffColors.brandNavy : dffColors.white,
                color: isActive ? dffColors.white : dffColors.brandNavy,
                fontWeight: isActive ? 700 : 500,
                fontSize: "0.8125rem",
                cursor: "pointer",
              }}
            >
              <Icon size={15} color={isActive ? dffColors.brandGold : dffColors.mutedText} />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* =====================================================================
          TAB 1: CHANNELS & API CONNECTIONS
         ===================================================================== */}
      {tab === "channels" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))",
              gap: "12px",
            }}
          >
            {(data?.channels ?? []).map((ch) => (
              <div
                key={ch.channel}
                style={{
                  ...cardStyle,
                  borderTop: `4px solid ${ch.brand_color}`,
                  display: "flex",
                  flexDirection: "column",
                  gap: "10px",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px" }}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                      <span
                        style={{
                          padding: "2px 6px",
                          borderRadius: "4px",
                          backgroundColor: ch.brand_color,
                          color: ch.channel === "blinkit" ? "#111827" : "#FFFFFF",
                          fontWeight: 800,
                          fontSize: "0.68rem",
                        }}
                      >
                        {ch.short_badge}
                      </span>
                      <strong style={{ fontSize: "0.95rem" }}>{ch.display_name}</strong>
                    </div>
                    <div style={{ fontSize: "0.72rem", color: dffColors.mutedText, marginTop: "3px" }}>
                      {ch.operating_model === "qcom_b2b_po" ? "Quick-Commerce B2B PO & Dark Store" : "B2C Marketplace Orders"} •{" "}
                      <code>{ch.seller_or_vendor_id}</code>
                    </div>
                  </div>
                  <span
                    style={{
                      padding: "2px 8px",
                      borderRadius: "999px",
                      fontSize: "0.7rem",
                      fontWeight: 700,
                      backgroundColor:
                        ch.mode === "live" ? "#DCFCE7" : ch.mode === "sandbox" ? "#FEF3C7" : "#F3F4F6",
                      color:
                        ch.mode === "live" ? "#166534" : ch.mode === "sandbox" ? "#92400E" : "#4B5563",
                    }}
                  >
                    {ch.mode.toUpperCase()}
                  </span>
                </div>

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr",
                    gap: "6px",
                    fontSize: "0.75rem",
                    backgroundColor: dffColors.ivory,
                    padding: "8px 10px",
                    borderRadius: "6px",
                  }}
                >
                  <div>Stock Allocation: <strong>{ch.allocation_pct}%</strong></div>
                  <div>Safety Buffer: <strong>{ch.safety_buffer_units} units</strong></div>
                  <div>
                    Min Shelf-Life:{" "}
                    <strong style={{ color: ch.min_shelf_life_pct >= 75 ? "#B45309" : dffColors.brandNavy }}>
                      ≥{ch.min_shelf_life_pct}%
                    </strong>
                  </div>
                  <div>
                    {ch.operating_model === "qcom_b2b_po" ? "Trade Margin" : "Commission"}:{" "}
                    <strong>{(ch.commission_bps / 100).toFixed(1)}%</strong>
                  </div>
                  <div>TCS / TDS: <strong>{(ch.tcs_bps / 100).toFixed(2)}% / {(ch.tds_bps / 100).toFixed(2)}%</strong></div>
                  <div>API Key: <code>{ch.masked_credential}</code></div>
                </div>

                <div style={{ fontSize: "0.7rem", color: dffColors.mutedText }}>
                  Webhook: <code>{ch.webhook_path}</code>
                </div>

                <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginTop: "auto" }}>
                  <button
                    type="button"
                    onClick={() => openChannelEditor(ch)}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "4px",
                      minHeight: "32px",
                      padding: "0 10px",
                      borderRadius: "6px",
                      border: `1px solid ${dffColors.brandNavy}`,
                      backgroundColor: dffColors.white,
                      color: dffColors.brandNavy,
                      fontSize: "0.75rem",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    <Settings2 size={13} /> Configure
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleTestChannel(ch.channel)}
                    style={{
                      minHeight: "32px",
                      padding: "0 10px",
                      borderRadius: "6px",
                      border: `1px solid ${dffColors.border}`,
                      backgroundColor: dffColors.ivory,
                      color: dffColors.brandNavy,
                      fontSize: "0.75rem",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    Test API
                  </button>
                  <button
                    type="button"
                    disabled={busy || !ch.enabled}
                    onClick={() => void handlePullOrders(ch.channel)}
                    style={{
                      minHeight: "32px",
                      padding: "0 10px",
                      borderRadius: "6px",
                      border: "none",
                      backgroundColor: dffColors.brandNavy,
                      color: dffColors.white,
                      fontSize: "0.75rem",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    Pull {ch.operating_model === "qcom_b2b_po" ? "POs" : "Orders"}
                  </button>
                  <button
                    type="button"
                    disabled={busy || !ch.enabled}
                    onClick={() => void handleSyncStock(ch.channel)}
                    style={{
                      minHeight: "32px",
                      padding: "0 10px",
                      borderRadius: "6px",
                      border: "none",
                      backgroundColor: dffColors.sage,
                      color: dffColors.white,
                      fontSize: "0.75rem",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    Push Stock
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Inline Channel Configuration Editor */}
          {editingChannel && (
            <div style={{ ...cardStyle, border: `2px solid ${dffColors.brandGold}` }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
                <h3 style={{ margin: 0, fontSize: "1rem" }}>
                  Configure Channel Credentials &amp; Stock/Fee Rules — <code>{editingChannel}</code>
                </h3>
                <button
                  type="button"
                  onClick={() => setEditingChannel(null)}
                  style={{ border: "none", background: "transparent", cursor: "pointer", fontWeight: 700 }}
                >
                  Close ✕
                </button>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "10px" }}>
                <label style={{ fontSize: "0.75rem", fontWeight: 600 }}>
                  Seller / Vendor ID
                  <input value={cfgSellerId} onChange={(e) => setCfgSellerId(e.target.value)} style={inputStyle} />
                </label>
                <label style={{ fontSize: "0.75rem", fontWeight: 600 }}>
                  API Key / Client ID (Leave blank to keep existing)
                  <input
                    type="password"
                    value={cfgApiKey}
                    onChange={(e) => setCfgApiKey(e.target.value)}
                    placeholder="Paste live API key to switch Sandbox → Live"
                    style={inputStyle}
                  />
                </label>
                <label style={{ fontSize: "0.75rem", fontWeight: 600 }}>
                  API Secret / Refresh Token
                  <input
                    type="password"
                    value={cfgApiSecret}
                    onChange={(e) => setCfgApiSecret(e.target.value)}
                    placeholder="Stored server-side, never echoed"
                    style={inputStyle}
                  />
                </label>
                <label style={{ fontSize: "0.75rem", fontWeight: 600 }}>
                  Stock Allocation % (0–100)
                  <input type="number" min={0} max={100} value={cfgAllocPct} onChange={(e) => setCfgAllocPct(e.target.value)} style={inputStyle} />
                </label>
                <label style={{ fontSize: "0.75rem", fontWeight: 600 }}>
                  Safety Buffer Units (Anti-Oversell)
                  <input type="number" min={0} value={cfgBuffer} onChange={(e) => setCfgBuffer(e.target.value)} style={inputStyle} />
                </label>
                <label style={{ fontSize: "0.75rem", fontWeight: 600 }}>
                  Min Remaining Shelf-Life % (Q-Com ≥75%)
                  <input type="number" min={0} max={100} value={cfgMinShelf} onChange={(e) => setCfgMinShelf(e.target.value)} style={inputStyle} />
                </label>
                <label style={{ fontSize: "0.75rem", fontWeight: 600 }}>
                  Commission / Margin %
                  <input type="number" step="0.1" min={0} max={50} value={cfgCommPct} onChange={(e) => setCfgCommPct(e.target.value)} style={inputStyle} />
                </label>
              </div>
              <div style={{ display: "flex", gap: "18px", flexWrap: "wrap", marginTop: "12px", fontSize: "0.8125rem" }}>
                <label style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                  <input type="checkbox" checked={cfgEnabled} onChange={(e) => setCfgEnabled(e.target.checked)} />
                  Channel Enabled
                </label>
                <label style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                  <input type="checkbox" checked={cfgAutoStock} onChange={(e) => setCfgAutoStock(e.target.checked)} />
                  Auto-Sync Stock on Every Order/PO
                </label>
                <label style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                  <input type="checkbox" checked={cfgAutoInv} onChange={(e) => setCfgAutoInv(e.target.checked)} />
                  Auto-Generate GST Invoice on Pack
                </label>
              </div>
              <div style={{ marginTop: "12px", display: "flex", gap: "8px" }}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSaveChannelConfig()}
                  style={{
                    minHeight: "36px",
                    padding: "0 16px",
                    borderRadius: "6px",
                    border: "none",
                    backgroundColor: dffColors.brandNavy,
                    color: dffColors.white,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  Save Channel Configuration
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          TAB 2: ORDERS (B2C) & QUICK-COMMERCE PURCHASE ORDERS (B2B POs)
         ===================================================================== */}
      {tab === "orders" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          {/* Filter + FEFO Pack Bar */}
          <div style={{ ...cardStyle, display: "flex", flexDirection: "column", gap: "12px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
              <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                {(
                  [
                    { id: "all", label: "All Orders & POs" },
                    { id: "b2c_order", label: "B2C (Amazon / Flipkart / Meesho / JioMart)" },
                    { id: "b2b_po", label: "Quick-Commerce B2B POs (Blinkit / Instamart / Zepto)" },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setOrderTypeFilter(f.id)}
                    style={{
                      minHeight: "32px",
                      padding: "0 10px",
                      borderRadius: "6px",
                      border: `1px solid ${orderTypeFilter === f.id ? dffColors.brandNavy : dffColors.border}`,
                      backgroundColor: orderTypeFilter === f.id ? dffColors.brandNavy : dffColors.ivory,
                      color: orderTypeFilter === f.id ? dffColors.white : dffColors.brandNavy,
                      fontSize: "0.75rem",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    {f.label}
                  </button>
                ))}
                <select
                  aria-label="Filter by Channel"
                  value={orderChannelFilter}
                  onChange={(e) => setOrderChannelFilter(e.target.value)}
                  style={{ minHeight: "32px", padding: "0 8px", borderRadius: "6px", border: `1px solid ${dffColors.border}`, fontSize: "0.75rem" }}
                >
                  <option value="all">Every Channel</option>
                  {(data?.channels ?? []).map((c) => (
                    <option key={c.channel} value={c.channel}>{c.display_name}</option>
                  ))}
                </select>
              </div>

              <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                <select
                  aria-label="Pull orders from channel"
                  value={pullChannel}
                  onChange={(e) => setPullChannel(e.target.value as MarketplaceChannelCode)}
                  style={{ minHeight: "32px", padding: "0 8px", borderRadius: "6px", border: `1px solid ${dffColors.border}`, fontSize: "0.75rem" }}
                >
                  {(data?.channels ?? []).map((c) => (
                    <option key={c.channel} value={c.channel}>{c.display_name}</option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handlePullOrders(pullChannel)}
                  style={{
                    minHeight: "32px",
                    padding: "0 12px",
                    borderRadius: "6px",
                    border: "none",
                    backgroundColor: dffColors.brandGold,
                    color: dffColors.brandNavy,
                    fontWeight: 700,
                    fontSize: "0.75rem",
                    cursor: "pointer",
                  }}
                >
                  + Pull New Order / PO
                </button>
              </div>
            </div>

            {/* Active FEFO Batch & Shelf-Life Controls for Packing */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                gap: "8px",
                padding: "10px",
                borderRadius: "6px",
                backgroundColor: dffColors.ivory,
                border: `1px dashed ${dffColors.brandGold}`,
              }}
            >
              <label style={{ fontSize: "0.72rem", fontWeight: 600 }}>
                Packing FEFO Batch / Lot
                <input value={packLot} onChange={(e) => setPackLot(e.target.value)} style={inputStyle} />
              </label>
              <label style={{ fontSize: "0.72rem", fontWeight: 600 }}>
                Batch Expiry Date
                <input type="date" value={packExpiry} onChange={(e) => setPackExpiry(e.target.value)} style={inputStyle} />
              </label>
              <label style={{ fontSize: "0.72rem", fontWeight: 600 }}>
                Remaining Shelf-Life % (Blinkit/Zepto/Instamart ≥75%)
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={packShelfPct}
                  onChange={(e) => setPackShelfPct(e.target.value)}
                  style={inputStyle}
                />
              </label>
            </div>
          </div>

          {/* Orders & POs List */}
          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            {filteredOrders.map((o) => {
              const totalQty = o.items.reduce((s, i) => s + i.quantity, 0);
              const chMeta = data?.channels.find((c) => c.channel === o.channel);
              return (
                <div
                  key={o.id}
                  style={{
                    ...cardStyle,
                    borderLeft: `4px solid ${chMeta?.brand_color ?? dffColors.brandNavy}`,
                    display: "flex",
                    flexDirection: "column",
                    gap: "10px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "10px" }}>
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                        <span
                          style={{
                            padding: "2px 7px",
                            borderRadius: "4px",
                            backgroundColor: chMeta?.brand_color ?? dffColors.brandNavy,
                            color: o.channel === "blinkit" ? "#111827" : "#FFFFFF",
                            fontSize: "0.7rem",
                            fontWeight: 800,
                          }}
                        >
                          {o.channel_name}
                        </span>
                        <strong style={{ fontSize: "0.95rem" }}>{o.external_order_id}</strong>
                        <span
                          style={{
                            padding: "2px 7px",
                            borderRadius: "4px",
                            backgroundColor: o.order_type === "b2b_po" ? "#EDE9FE" : "#E0F2FE",
                            color: o.order_type === "b2b_po" ? "#5B21B6" : "#0369A1",
                            fontSize: "0.7rem",
                            fontWeight: 700,
                          }}
                        >
                          {o.order_type === "b2b_po" ? "Q-COM B2B PO" : `B2C • ${o.payment_mode.toUpperCase()}`}
                        </span>
                        <span
                          style={{
                            padding: "2px 8px",
                            borderRadius: "999px",
                            backgroundColor:
                              o.status === "delivered_grn"
                                ? "#DCFCE7"
                                : o.status === "rto_returned"
                                  ? "#FEE2E2"
                                  : "#FEF3C7",
                            color:
                              o.status === "delivered_grn"
                                ? "#166534"
                                : o.status === "rto_returned"
                                  ? "#991B1B"
                                  : "#92400E",
                            fontSize: "0.7rem",
                            fontWeight: 700,
                          }}
                        >
                          {o.status.toUpperCase()}
                        </span>
                      </div>
                      <div style={{ fontSize: "0.78rem", color: dffColors.mutedText, marginTop: "4px" }}>
                        <strong>{o.buyer_name}</strong> — {o.dark_store_or_city}
                        {o.buyer_gstin ? ` • GSTIN: ${o.buyer_gstin}` : ""}
                        {o.appointment_slot ? ` • Slot: ${o.appointment_slot}` : ""}
                      </div>
                    </div>

                    <div style={{ textAlign: "right", fontSize: "0.8125rem" }}>
                      <div>
                        Gross: <strong>{formatPaiseToInr(o.gross_amount_paise)}</strong>{" "}
                        <span style={{ color: dffColors.mutedText, fontSize: "0.72rem" }}>
                          ({o.buyer_state_code === "08" ? "CGST+SGST" : "IGST"} {formatPaiseToInr(o.tax_paise)})
                        </span>
                      </div>
                      <div style={{ color: dffColors.sage, fontWeight: 700 }}>
                        Expected Net Payout: {formatPaiseToInr(o.expected_net_payout_paise)}
                      </div>
                      <div style={{ fontSize: "0.72rem", color: dffColors.mutedText }}>
                        {o.invoice_number ? `Invoice: ${o.invoice_number}` : "GST Invoice Pending"}
                        {o.awb_number ? ` • AWB: ${o.awb_number}` : ""}
                        {o.asn_number ? ` • ASN: ${o.asn_number}` : ""}
                        {o.challan_number ? ` • Challan: ${o.challan_number}` : ""}
                      </div>
                    </div>
                  </div>

                  {/* Line Items */}
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                    {o.items.map((it) => (
                      <div
                        key={`${o.id}-${it.internal_sku}`}
                        style={{
                          padding: "6px 10px",
                          borderRadius: "6px",
                          backgroundColor: dffColors.ivory,
                          border: `1px solid ${dffColors.border}`,
                          fontSize: "0.75rem",
                        }}
                      >
                        <strong>{it.internal_sku}</strong> × {it.quantity} ({formatPaiseToInr(it.line_total_paise)})
                        {it.picked_batch_lot && (
                          <span style={{ color: dffColors.sage, marginLeft: "6px", fontWeight: 600 }}>
                            • {it.picked_batch_lot} ({it.remaining_shelf_life_pct}% life)
                          </span>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Stage Action Buttons */}
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                    {o.status === "new" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleOrderAction(o, "accept")}
                        style={{
                          minHeight: "32px",
                          padding: "0 12px",
                          borderRadius: "6px",
                          border: "none",
                          backgroundColor: dffColors.brandNavy,
                          color: dffColors.white,
                          fontSize: "0.75rem",
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        1. Accept &amp; Reserve Stock (Auto-Sync Channels)
                      </button>
                    )}

                    {o.status === "stock_reserved" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleOrderAction(o, "pack")}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "4px",
                          minHeight: "32px",
                          padding: "0 12px",
                          borderRadius: "6px",
                          border: "none",
                          backgroundColor: "#B45309",
                          color: dffColors.white,
                          fontSize: "0.75rem",
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        <PackageCheck size={14} /> 2. Pack (FEFO {packShelfPct}%) &amp; {o.order_type === "b2b_po" ? "Create ASN + Challan" : "Assign AWB"}
                      </button>
                    )}

                    {!o.invoice_id && o.status !== "new" && o.status !== "cancelled" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleOrderAction(o, "invoice")}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "4px",
                          minHeight: "32px",
                          padding: "0 12px",
                          borderRadius: "6px",
                          border: "none",
                          backgroundColor: dffColors.sage,
                          color: dffColors.white,
                          fontSize: "0.75rem",
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        <FileText size={14} /> Generate GST Bill
                      </button>
                    )}

                    {(o.status === "packed" || o.status === "invoiced") && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleOrderAction(o, "dispatch")}
                        style={{
                          minHeight: "32px",
                          padding: "0 12px",
                          borderRadius: "6px",
                          border: "none",
                          backgroundColor: "#1D4ED8",
                          color: dffColors.white,
                          fontSize: "0.75rem",
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        Dispatch {o.order_type === "b2b_po" ? "to Mother Hub" : "Handover"}
                      </button>
                    )}

                    {o.status === "dispatched" && (
                      <div style={{ display: "inline-flex", gap: "6px", alignItems: "center" }}>
                        {o.order_type === "b2b_po" && (
                          <input
                            type="number"
                            min={0}
                            max={totalQty}
                            placeholder={`GRN Qty (${totalQty})`}
                            value={grnQtyByOrder[o.id] ?? String(totalQty)}
                            onChange={(e) =>
                              setGrnQtyByOrder((prev) => ({ ...prev, [o.id]: e.target.value }))
                            }
                            style={{ width: "105px", minHeight: "32px", padding: "2px 6px", borderRadius: "6px", border: `1px solid ${dffColors.border}`, fontSize: "0.75rem" }}
                          />
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleOrderAction(o, "complete")}
                          style={{
                            minHeight: "32px",
                            padding: "0 12px",
                            borderRadius: "6px",
                            border: "none",
                            backgroundColor: dffColors.sage,
                            color: dffColors.white,
                            fontSize: "0.75rem",
                            fontWeight: 700,
                            cursor: "pointer",
                          }}
                        >
                          {o.order_type === "b2b_po" ? "Record GRN Receipt" : "Mark Delivered"}
                        </button>
                      </div>
                    )}

                    {o.status !== "new" && (
                      <>
                        <a
                          href={`${apiBase}/v1/admin/marketplaces/orders/${encodeURIComponent(o.id)}/invoice-html`}
                          target="_blank"
                          rel="noreferrer"
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "4px",
                            minHeight: "32px",
                            padding: "0 10px",
                            borderRadius: "6px",
                            border: `1px solid ${dffColors.brandNavy}`,
                            color: dffColors.brandNavy,
                            textDecoration: "none",
                            fontSize: "0.75rem",
                            fontWeight: 600,
                          }}
                        >
                          <Printer size={13} /> Print GST Bill
                        </a>
                        <a
                          href={`${apiBase}/v1/admin/marketplaces/orders/${encodeURIComponent(o.id)}/label-html`}
                          target="_blank"
                          rel="noreferrer"
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "4px",
                            minHeight: "32px",
                            padding: "0 10px",
                            borderRadius: "6px",
                            border: `1px solid ${dffColors.border}`,
                            backgroundColor: dffColors.ivory,
                            color: dffColors.brandNavy,
                            textDecoration: "none",
                            fontSize: "0.75rem",
                            fontWeight: 600,
                          }}
                        >
                          <Printer size={13} /> 4×6 {o.order_type === "b2b_po" ? "ASN Label" : "Ship Label"}
                        </a>
                      </>
                    )}
                  </div>

                  {/* Guide v3 Section 8: Invexa One Billing Bar (Amazon/Flipkart market invoice + Flipkart Self-Ship + Blinkit/Zepto B2B PO) */}
                  {o.status !== "new" && (() => {
                    const inp = getInvexaInput(o.id);
                    const ready = isInvexaOrderReady(o);
                    const billed = invexaBilledByOrder[o.id];
                    const isAmz = o.channel === "amazon_in";
                    const isFlk = o.channel === "flipkart";
                    const isQcomInvexa = o.channel === "blinkit" || o.channel === "zepto";
                    return (
                      <div
                        style={{
                          padding: "10px 12px",
                          borderRadius: "6px",
                          backgroundColor: billed ? "#ECFDF5" : "#FFFBEB",
                          border: `1px solid ${billed ? "#10B981" : dffColors.brandGold}`,
                          display: "flex",
                          flexWrap: "wrap",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: "8px",
                          fontSize: "0.74rem",
                        }}
                      >
                        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
                          <strong style={{ color: dffColors.brandNavy }}>Invexa One (v3):</strong>

                          {isAmz && (
                            <>
                              <span style={{ padding: "1px 6px", borderRadius: "4px", backgroundColor: "#FEF3C7", color: "#92400E", fontWeight: 700, fontSize: "0.68rem" }}>
                                Step 2 LATER
                              </span>
                              <input
                                type="text"
                                aria-label={`Amazon Invoice Number ${o.external_order_id}`}
                                placeholder="Amazon Invoice # (e.g. IN-JAI1-12345)"
                                maxLength={16}
                                value={inp.invoiceNumber}
                                onChange={(e) => updateInvexaInput(o.id, { invoiceNumber: e.target.value })}
                                style={{
                                  width: "195px",
                                  minHeight: "30px",
                                  padding: "2px 8px",
                                  borderRadius: "5px",
                                  border: `1px solid ${dffColors.border}`,
                                  fontSize: "0.74rem",
                                }}
                              />
                              <input
                                type="date"
                                aria-label={`Amazon Invoice Date ${o.external_order_id}`}
                                value={inp.invoiceDate}
                                onChange={(e) => updateInvexaInput(o.id, { invoiceDate: e.target.value })}
                                style={{
                                  minHeight: "30px",
                                  padding: "2px 6px",
                                  borderRadius: "5px",
                                  border: `1px solid ${dffColors.border}`,
                                  fontSize: "0.74rem",
                                }}
                              />
                            </>
                          )}

                          {isFlk && (
                            <>
                              <span style={{ padding: "1px 6px", borderRadius: "4px", backgroundColor: "#FEF3C7", color: "#92400E", fontWeight: 700, fontSize: "0.68rem" }}>
                                Step 2 LATER
                              </span>
                              <label style={{ display: "inline-flex", alignItems: "center", gap: "4px", fontWeight: 700, cursor: "pointer" }}>
                                <input
                                  type="checkbox"
                                  aria-label={`We deliver it ${o.external_order_id}`}
                                  checked={inp.selfShip}
                                  onChange={(e) =>
                                    updateInvexaInput(o.id, {
                                      selfShip: e.target.checked,
                                      ...(e.target.checked ? { invoiceNumber: "" } : {}),
                                    })
                                  }
                                />
                                We deliver it (Self-Ship → FLK)
                              </label>
                              {!inp.selfShip ? (
                                <>
                                  <input
                                    type="text"
                                    aria-label={`Flipkart Invoice Number ${o.external_order_id}`}
                                    placeholder="Flipkart Invoice # (≤16 chars)"
                                    maxLength={16}
                                    value={inp.invoiceNumber}
                                    onChange={(e) => updateInvexaInput(o.id, { invoiceNumber: e.target.value })}
                                    style={{
                                      width: "185px",
                                      minHeight: "30px",
                                      padding: "2px 8px",
                                      borderRadius: "5px",
                                      border: `1px solid ${dffColors.border}`,
                                      fontSize: "0.74rem",
                                    }}
                                  />
                                  <input
                                    type="date"
                                    aria-label={`Flipkart Invoice Date ${o.external_order_id}`}
                                    value={inp.invoiceDate}
                                    onChange={(e) => updateInvexaInput(o.id, { invoiceDate: e.target.value })}
                                    style={{
                                      minHeight: "30px",
                                      padding: "2px 6px",
                                      borderRadius: "5px",
                                      border: `1px solid ${dffColors.border}`,
                                      fontSize: "0.74rem",
                                    }}
                                  />
                                </>
                              ) : (
                                <span style={{ color: "#166534", fontWeight: 700 }}>
                                  Invexa issues FLK/2627/... series (no marketplace invoice # needed)
                                </span>
                              )}
                            </>
                          )}

                          {isQcomInvexa && (
                            <>
                              <span style={{ color: "#5B21B6", fontWeight: 700 }}>
                                B2B PO Bill-To: {o.buyer_name} • GSTIN {o.buyer_gstin ?? "REQUIRED"}
                              </span>
                              <select
                                aria-label={`PO Delivery Part ${o.external_order_id}`}
                                value={inp.deliveryPart}
                                onChange={(e) => updateInvexaInput(o.id, { deliveryPart: e.target.value })}
                                style={{
                                  minHeight: "30px",
                                  padding: "2px 6px",
                                  borderRadius: "5px",
                                  border: `1px solid ${dffColors.border}`,
                                  fontSize: "0.72rem",
                                }}
                              >
                                <option value="">Full PO ({o.external_order_id})</option>
                                <option value="1">Split Part 1 ({o.external_order_id}-1)</option>
                                <option value="2">Split Part 2 ({o.external_order_id}-2)</option>
                                <option value="3">Split Part 3 ({o.external_order_id}-3)</option>
                              </select>
                            </>
                          )}

                          {billed && (
                            <span style={{ padding: "2px 8px", borderRadius: "999px", backgroundColor: "#DCFCE7", color: "#166534", fontWeight: 700 }}>
                              ✓ Billed: {billed.externalNumber}
                              {billed.channelSelfShip ? " (Self-Ship)" : ""}
                              {billed.externalUrl && (
                                <>
                                  {" • "}
                                  <a href={billed.externalUrl} target="_blank" rel="noreferrer" style={{ color: dffColors.brandNavy }}>
                                    PDF
                                  </a>
                                </>
                              )}
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          disabled={busy || !ready}
                          title={
                            ready
                              ? "Send shipment billing call to Invexa One"
                              : "Fill marketplace invoice number (<=16 chars) and date first (or tick 'We deliver it' for Flipkart)"
                          }
                          onClick={() => void handleBillInInvexa(o)}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "4px",
                            minHeight: "32px",
                            padding: "0 12px",
                            borderRadius: "6px",
                            border: "none",
                            backgroundColor: ready ? dffColors.brandGold : "#E5E7EB",
                            color: ready ? dffColors.brandNavy : "#6B7280",
                            fontSize: "0.75rem",
                            fontWeight: 700,
                            cursor: busy || !ready ? "not-allowed" : "pointer",
                          }}
                        >
                          <Zap size={13} /> Bill in Invexa One
                        </button>
                      </div>
                    );
                  })()}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 3: UNIFIED STOCK & MASTER SKU MAPPING
         ===================================================================== */}
      {tab === "stock" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          {/* Add / Update SKU Mapping Form */}
          <div style={cardStyle}>
            <h3 style={{ margin: "0 0 10px", fontSize: "1rem" }}>
              Map Master DFF SKU to Marketplace Listing (ASIN / FSN / Meesho / Blinkit / Zepto / Instamart)
            </h3>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "8px", alignItems: "end" }}>
              <label style={{ fontSize: "0.72rem", fontWeight: 600 }}>
                Channel
                <select value={mapChannel} onChange={(e) => setMapChannel(e.target.value as MarketplaceChannelCode)} style={inputStyle}>
                  {(data?.channels ?? []).map((c) => (
                    <option key={c.channel} value={c.channel}>{c.display_name}</option>
                  ))}
                </select>
              </label>
              <label style={{ fontSize: "0.72rem", fontWeight: 600 }}>
                Master DFF SKU
                <select value={mapSku} onChange={(e) => setMapSku(e.target.value)} style={inputStyle}>
                  {DFF_KNOWN_SKUS.map((sku) => (
                    <option key={sku} value={sku}>{sku}</option>
                  ))}
                </select>
              </label>
              <label style={{ fontSize: "0.72rem", fontWeight: 600 }}>
                External ID (ASIN/FSN/EAN)
                <input value={mapExtId} onChange={(e) => setMapExtId(e.target.value)} style={inputStyle} />
              </label>
              <label style={{ fontSize: "0.72rem", fontWeight: 600 }}>
                Selling Price (₹)
                <input type="number" value={mapPriceInr} onChange={(e) => setMapPriceInr(e.target.value)} style={inputStyle} />
              </label>
              <label style={{ fontSize: "0.72rem", fontWeight: 600 }}>
                Channel MRP (₹)
                <input type="number" value={mapMrpInr} onChange={(e) => setMapMrpInr(e.target.value)} style={inputStyle} />
              </label>
              <label style={{ fontSize: "0.72rem", fontWeight: 600 }}>
                Extra Buffer Qty
                <input type="number" min={0} value={mapBuffer} onChange={(e) => setMapBuffer(e.target.value)} style={inputStyle} />
              </label>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleUpsertListing()}
                style={{
                  minHeight: "34px",
                  padding: "0 14px",
                  borderRadius: "6px",
                  border: "none",
                  backgroundColor: dffColors.brandNavy,
                  color: dffColors.white,
                  fontWeight: 700,
                  fontSize: "0.8125rem",
                  cursor: "pointer",
                }}
              >
                Save Mapping
              </button>
            </div>
          </div>

          {/* Unified Listings Table */}
          <div style={{ ...cardStyle, overflowX: "auto" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px", gap: "8px", flexWrap: "wrap" }}>
              <h3 style={{ margin: 0, fontSize: "1rem" }}>
                Live Multi-Channel Inventory Pool ({data?.listings.length ?? 0} Mapped Listings)
              </h3>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSyncStock()}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "5px",
                  minHeight: "32px",
                  padding: "0 12px",
                  borderRadius: "6px",
                  border: "none",
                  backgroundColor: dffColors.sage,
                  color: dffColors.white,
                  fontSize: "0.75rem",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                <Zap size={14} /> Push Safe ATP to All Channels
              </button>
            </div>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.78rem" }}>
              <thead>
                <tr style={{ backgroundColor: dffColors.ivory, textAlign: "left" }}>
                  <th style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>DFF SKU &amp; Product</th>
                  <th style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>Channel</th>
                  <th style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>ASIN / FSN / Item ID</th>
                  <th style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>Price / MRP</th>
                  <th style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>HQ ATP</th>
                  <th style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>Safe Push Qty</th>
                  <th style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>Last Pushed</th>
                  <th style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {(data?.listings ?? []).map((l) => (
                  <tr key={l.id}>
                    <td style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>
                      <code>{l.internal_sku}</code>
                      <div style={{ fontSize: "0.7rem", color: dffColors.mutedText }}>{l.product_name} ({l.pack_label})</div>
                    </td>
                    <td style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}`, fontWeight: 600 }}>{l.channel_name}</td>
                    <td style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}><code>{l.external_listing_id}</code></td>
                    <td style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>
                      <strong>{formatPaiseToInr(l.channel_price_paise)}</strong> /{" "}
                      <span style={{ color: dffColors.mutedText }}>{formatPaiseToInr(l.channel_mrp_paise)}</span>
                    </td>
                    <td style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}`, fontWeight: 700 }}>{l.master_atp_qty}</td>
                    <td style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}`, fontWeight: 700, color: dffColors.sage }}>{l.planned_push_qty}</td>
                    <td style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>{l.last_pushed_qty}</td>
                    <td style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>
                      <span style={{ padding: "2px 7px", borderRadius: "999px", fontSize: "0.7rem", fontWeight: 700, backgroundColor: l.sync_status === "synced" ? "#DCFCE7" : "#FEF3C7", color: l.sync_status === "synced" ? "#166534" : "#92400E" }}>
                        {l.sync_status.toUpperCase()}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Recent Stock Push Audit Log */}
          <div style={{ ...cardStyle, overflowX: "auto" }}>
            <h3 style={{ margin: "0 0 8px", fontSize: "0.95rem" }}>Recent Multi-Channel Stock Sync Audit Log</h3>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.75rem" }}>
              <thead>
                <tr style={{ backgroundColor: dffColors.ivory, textAlign: "left" }}>
                  <th style={{ padding: "6px 8px", borderBottom: `1px solid ${dffColors.border}` }}>Channel</th>
                  <th style={{ padding: "6px 8px", borderBottom: `1px solid ${dffColors.border}` }}>SKU → Listing</th>
                  <th style={{ padding: "6px 8px", borderBottom: `1px solid ${dffColors.border}` }}>Trigger</th>
                  <th style={{ padding: "6px 8px", borderBottom: `1px solid ${dffColors.border}` }}>Formula (ATP - Buf × %)</th>
                  <th style={{ padding: "6px 8px", borderBottom: `1px solid ${dffColors.border}` }}>Pushed Qty</th>
                </tr>
              </thead>
              <tbody>
                {(data?.stock_sync_logs ?? []).slice(0, 12).map((log) => (
                  <tr key={log.id}>
                    <td style={{ padding: "6px 8px", borderBottom: `1px solid ${dffColors.border}`, fontWeight: 600 }}>{log.channel}</td>
                    <td style={{ padding: "6px 8px", borderBottom: `1px solid ${dffColors.border}` }}><code>{log.internal_sku}</code> → <code>{log.external_listing_id}</code></td>
                    <td style={{ padding: "6px 8px", borderBottom: `1px solid ${dffColors.border}`, color: dffColors.mutedText }}>{log.trigger_reason}</td>
                    <td style={{ padding: "6px 8px", borderBottom: `1px solid ${dffColors.border}` }}>
                      ({log.master_atp_qty} - {log.safety_buffer_qty}) × {log.allocation_pct}%
                    </td>
                    <td style={{ padding: "6px 8px", borderBottom: `1px solid ${dffColors.border}`, fontWeight: 700, color: dffColors.sage }}>{log.pushed_qty}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 4: GST BILLING, B2B Q-COM INVOICING & GSTR-1 / TALLY EXPORT
         ===================================================================== */}
      {tab === "billing" && (
        <div style={{ ...cardStyle, overflowX: "auto" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "12px" }}>
            <div>
              <h3 style={{ margin: 0, fontSize: "1rem" }}>Unified Omnichannel GST Billing Register (B2C + Q-Com B2B)</h3>
              <div style={{ fontSize: "0.75rem", color: dffColors.mutedText }}>
                Fallback invoices use CGST Rule 46(b) ≤16-char sequence (<code>DFF/2627/...</code>), or Invexa One series (<code>WEB</code>/<code>BLK</code>/<code>ZEP</code>/<code>FLK</code>) when Invexa billing is active.
              </div>
            </div>
            <div style={{ display: "flex", gap: "8px" }}>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleBulkInvoices()}
                style={{ minHeight: "34px", padding: "0 12px", borderRadius: "6px", border: "none", backgroundColor: dffColors.brandNavy, color: dffColors.white, fontSize: "0.75rem", fontWeight: 700, cursor: "pointer" }}
              >
                Generate Missing GST Bills
              </button>
              <button
                type="button"
                onClick={handleExportOmnichannelGstCsv}
                style={{ minHeight: "34px", padding: "0 12px", borderRadius: "6px", border: `1px solid ${dffColors.brandNavy}`, backgroundColor: dffColors.white, color: dffColors.brandNavy, fontSize: "0.75rem", fontWeight: 700, cursor: "pointer" }}
              >
                Export GSTR-1 / Tally CSV
              </button>
            </div>
          </div>

          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.78rem" }}>
            <thead>
              <tr style={{ backgroundColor: dffColors.ivory, textAlign: "left" }}>
                <th style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>Invoice #</th>
                <th style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>Channel &amp; Order/PO</th>
                <th style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>Supply &amp; Buyer GSTIN</th>
                <th style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>Tax Split</th>
                <th style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>Gross / TCS</th>
                <th style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {(data?.orders ?? []).map((o) => (
                <tr key={o.id}>
                  <td style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>
                    {o.invoice_number ? <code>{o.invoice_number}</code> : <span style={{ color: "#B45309", fontWeight: 700 }}>Pending</span>}
                    {o.challan_number && <div style={{ fontSize: "0.7rem", color: dffColors.mutedText }}>Challan: {o.challan_number}</div>}
                    {o.shortage_credit_note_number && <div style={{ fontSize: "0.7rem", color: "#B91C1C" }}>CN: {o.shortage_credit_note_number}</div>}
                  </td>
                  <td style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>
                    <strong>{o.channel_name}</strong>
                    <div style={{ fontSize: "0.7rem", color: dffColors.mutedText }}>{o.external_order_id}</div>
                  </td>
                  <td style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>
                    <strong>{o.order_type === "b2b_po" ? "B2B" : "B2C"}</strong> • {o.buyer_name}
                    <div style={{ fontSize: "0.7rem", color: dffColors.mutedText }}>
                      {o.buyer_gstin ? `GSTIN: ${o.buyer_gstin}` : "Unregistered B2C"} (State {o.buyer_state_code})
                    </div>
                  </td>
                  <td style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>
                    {o.buyer_state_code === "08" ? "CGST + SGST" : "IGST"}: <strong>{formatPaiseToInr(o.tax_paise)}</strong>
                    <div style={{ fontSize: "0.7rem", color: dffColors.mutedText }}>Taxable: {formatPaiseToInr(o.taxable_value_paise)}</div>
                  </td>
                  <td style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>
                    <strong>{formatPaiseToInr(o.gross_amount_paise)}</strong>
                    <div style={{ fontSize: "0.7rem", color: dffColors.mutedText }}>TCS: {formatPaiseToInr(o.tcs_paise)} • TDS: {formatPaiseToInr(o.tds_paise)}</div>
                  </td>
                  <td style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>
                    <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                      {!o.invoice_id && o.status !== "new" && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleOrderAction(o, "invoice")}
                          style={{ minHeight: "28px", padding: "0 8px", borderRadius: "4px", border: "none", backgroundColor: dffColors.sage, color: dffColors.white, fontSize: "0.72rem", fontWeight: 700, cursor: "pointer" }}
                        >
                          Issue Bill
                        </button>
                      )}
                      {o.invoice_id && (
                        <a
                          href={`${apiBase}/v1/admin/marketplaces/orders/${encodeURIComponent(o.id)}/invoice-html`}
                          target="_blank"
                          rel="noreferrer"
                          style={{ display: "inline-flex", alignItems: "center", gap: "4px", minHeight: "28px", padding: "0 8px", borderRadius: "4px", border: `1px solid ${dffColors.brandNavy}`, color: dffColors.brandNavy, textDecoration: "none", fontSize: "0.72rem", fontWeight: 600 }}
                        >
                          <Printer size={12} /> Print PDF
                        </a>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* =====================================================================
          TAB 5: MARKETPLACE RETURNS & FOOD QUARANTINE
         ===================================================================== */}
      {tab === "returns" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          <div style={{ padding: "12px 14px", borderRadius: "8px", backgroundColor: "#FFFBEB", border: "1px solid #F59E0B", color: "#92400E", fontSize: "0.8125rem", display: "flex", alignItems: "center", gap: "8px" }}>
            <ShieldAlert size={18} />
            <span>
              <strong>Food Safety Quarantine Lock Active:</strong> Every Amazon/Flipkart/Meesho return/RTO and Quick-Commerce short/damaged pack is routed directly into Warehouse Quarantine (<code>auto_restocked = false</code>). Dry fruits are NEVER auto-restocked without physical seal QC.
            </span>
          </div>

          {/* Log Return Form */}
          <div style={cardStyle}>
            <h3 style={{ margin: "0 0 10px", fontSize: "1rem" }}>Log Marketplace Return / RTO / Q-Com Damaged Claim</h3>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: "8px", alignItems: "end" }}>
              <label style={{ fontSize: "0.72rem", fontWeight: 600 }}>
                Order / PO
                <select value={retOrderId} onChange={(e) => setRetOrderId(e.target.value)} style={inputStyle}>
                  <option value="">Select Marketplace Order/PO...</option>
                  {(data?.orders ?? []).map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.channel_name} — {o.external_order_id}
                    </option>
                  ))}
                </select>
              </label>
              <label style={{ fontSize: "0.72rem", fontWeight: 600 }}>
                Return Category
                <select value={retType} onChange={(e) => setRetType(e.target.value as typeof retType)} style={inputStyle}>
                  <option value="customer_return">Customer Return</option>
                  <option value="rto">Courier RTO</option>
                  <option value="qcom_short_grn">Q-Com Short GRN</option>
                  <option value="qcom_damaged">Q-Com Damaged in Transit</option>
                </select>
              </label>
              <label style={{ fontSize: "0.72rem", fontWeight: 600 }}>
                Qty
                <input type="number" min={1} value={retQty} onChange={(e) => setRetQty(e.target.value)} style={inputStyle} />
              </label>
              <label style={{ fontSize: "0.72rem", fontWeight: 600 }}>
                SAFE-T / SPF / Claim Ref
                <input value={retClaim} onChange={(e) => setRetClaim(e.target.value)} placeholder="e.g. AMZ-SAFET-9921" style={inputStyle} />
              </label>
              <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "0.75rem", minHeight: "34px" }}>
                <input type="checkbox" checked={retIssueCn} onChange={(e) => setRetIssueCn(e.target.checked)} />
                Auto-issue GST Credit Note
              </label>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleLogReturn()}
                style={{ minHeight: "34px", padding: "0 12px", borderRadius: "6px", border: "none", backgroundColor: "#B91C1C", color: dffColors.white, fontWeight: 700, fontSize: "0.78rem", cursor: "pointer" }}
              >
                Quarantine Return
              </button>
            </div>
          </div>

          {/* Returns List */}
          <div style={{ ...cardStyle, overflowX: "auto" }}>
            <h3 style={{ margin: "0 0 8px", fontSize: "1rem" }}>Quarantined Marketplace Returns ({data?.returns.length ?? 0})</h3>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.78rem" }}>
              <thead>
                <tr style={{ backgroundColor: dffColors.ivory, textAlign: "left" }}>
                  <th style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>Channel &amp; Order</th>
                  <th style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>SKU × Qty</th>
                  <th style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>Type</th>
                  <th style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>Quarantine ID</th>
                  <th style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>Claim / Credit Note</th>
                </tr>
              </thead>
              <tbody>
                {(data?.returns ?? []).map((r) => (
                  <tr key={r.id}>
                    <td style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>
                      <strong>{r.channel}</strong> — <code>{r.external_order_id}</code>
                      <div style={{ fontSize: "0.7rem", color: dffColors.mutedText }}>{r.notes}</div>
                    </td>
                    <td style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}><code>{r.internal_sku}</code> × {r.quantity}</td>
                    <td style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>{r.return_type}</td>
                    <td style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>
                      <span style={{ padding: "2px 6px", borderRadius: "4px", backgroundColor: "#FEF3C7", color: "#92400E", fontWeight: 700, fontSize: "0.7rem" }}>
                        QUARANTINED ({r.warehouse_quarantine_id.slice(0, 8)})
                      </span>
                    </td>
                    <td style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>
                      {r.claim_ref ? <code>{r.claim_ref}</code> : "—"}
                      {r.credit_note_number && <div style={{ color: dffColors.sage, fontWeight: 600 }}>CN: {r.credit_note_number}</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 6: PAYOUT RECONCILIATION & CHANNEL P&L
         ===================================================================== */}
      {tab === "payouts" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          {/* Per-Channel P&L Table */}
          <div style={{ ...cardStyle, overflowX: "auto" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px", flexWrap: "wrap", gap: "8px" }}>
              <h3 style={{ margin: 0, fontSize: "1rem" }}>Channel-Wise P&amp;L &amp; Net Realization Breakdown</h3>
              <button
                type="button"
                onClick={handleExportSettlementCsv}
                style={{ display: "inline-flex", alignItems: "center", gap: "5px", minHeight: "32px", padding: "0 12px", borderRadius: "6px", border: `1px solid ${dffColors.brandNavy}`, backgroundColor: dffColors.white, color: dffColors.brandNavy, fontSize: "0.75rem", fontWeight: 700, cursor: "pointer" }}
              >
                <Download size={13} /> Export Reconciliation CSV
              </button>
            </div>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.76rem" }}>
              <thead>
                <tr style={{ backgroundColor: dffColors.ivory, textAlign: "left" }}>
                  <th style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>Channel</th>
                  <th style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>Orders / Units</th>
                  <th style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>Gross GMV</th>
                  <th style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>Comm + Ship</th>
                  <th style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>TCS + TDS</th>
                  <th style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>Expected Net</th>
                  <th style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>Bank Settled</th>
                  <th style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>Variance</th>
                </tr>
              </thead>
              <tbody>
                {(data?.profitability ?? []).map((p) => (
                  <tr key={p.channel}>
                    <td style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}`, fontWeight: 700 }}>{p.display_name}</td>
                    <td style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>{p.orders_count} ({p.units_sold} u)</td>
                    <td style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>{formatPaiseToInr(p.gross_gmv_paise)}</td>
                    <td style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>{formatPaiseToInr(p.commission_paise + p.shipping_fee_paise)}</td>
                    <td style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>{formatPaiseToInr(p.tcs_tds_paise)}</td>
                    <td style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}`, fontWeight: 700, color: dffColors.sage }}>
                      {formatSignedPaiseToInr(p.expected_net_payout_paise)} ({p.realization_pct}%)
                    </td>
                    <td style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>{formatSignedPaiseToInr(p.settled_net_paise)}</td>
                    <td style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}`, fontWeight: 700, color: p.variance_paise < 0 ? "#B91C1C" : dffColors.sage }}>
                      {formatSignedPaiseToInr(p.variance_paise)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Record Bank UTR Settlement Form */}
          <div style={cardStyle}>
            <h3 style={{ margin: "0 0 10px", fontSize: "1rem" }}>Record Marketplace / Quick-Commerce Bank UTR Payout</h3>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "8px", alignItems: "end" }}>
              <label style={{ fontSize: "0.72rem", fontWeight: 600 }}>
                Channel
                <select value={stlChannel} onChange={(e) => setStlChannel(e.target.value as MarketplaceChannelCode)} style={inputStyle}>
                  {(data?.channels ?? []).map((c) => (
                    <option key={c.channel} value={c.channel}>{c.display_name}</option>
                  ))}
                </select>
              </label>
              <label style={{ fontSize: "0.72rem", fontWeight: 600 }}>
                External Order / PO #
                <input value={stlExtOrder} onChange={(e) => setStlExtOrder(e.target.value)} placeholder="e.g. ZEP-PO-2026-4412" style={inputStyle} />
              </label>
              <label style={{ fontSize: "0.72rem", fontWeight: 600 }}>
                Bank Credited Net (₹)
                <input type="number" step="0.01" value={stlSettledInr} onChange={(e) => setStlSettledInr(e.target.value)} placeholder="e.g. 2360.00" style={inputStyle} />
              </label>
              <label style={{ fontSize: "0.72rem", fontWeight: 600 }}>
                Return Deduction (₹)
                <input type="number" step="0.01" value={stlReturnDedInr} onChange={(e) => setStlReturnDedInr(e.target.value)} style={inputStyle} />
              </label>
              <label style={{ fontSize: "0.72rem", fontWeight: 600 }}>
                Bank UTR Number
                <input value={stlUtr} onChange={(e) => setStlUtr(e.target.value)} placeholder="HDFCN26365001122" style={inputStyle} />
              </label>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRecordSettlement()}
                style={{ minHeight: "34px", padding: "0 14px", borderRadius: "6px", border: "none", backgroundColor: dffColors.brandNavy, color: dffColors.white, fontWeight: 700, fontSize: "0.78rem", cursor: "pointer" }}
              >
                Reconcile UTR
              </button>
            </div>
          </div>

          {/* Bank Settlements & Overcharge Alerts */}
          <div style={{ ...cardStyle, overflowX: "auto" }}>
            <h3 style={{ margin: "0 0 8px", fontSize: "1rem" }}>Settlement Ledger &amp; Overcharge Discrepancy Alerts</h3>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.78rem" }}>
              <thead>
                <tr style={{ backgroundColor: dffColors.ivory, textAlign: "left" }}>
                  <th style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>Channel &amp; Batch</th>
                  <th style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>Order / PO #</th>
                  <th style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>Bank UTR</th>
                  <th style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>Expected Net</th>
                  <th style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>Bank Settled</th>
                  <th style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>Status / Variance</th>
                </tr>
              </thead>
              <tbody>
                {(data?.settlements ?? []).map((s) => (
                  <tr key={s.id} style={{ backgroundColor: s.status === "mismatch_exception" ? "#FEF2F2" : "transparent" }}>
                    <td style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>
                      <strong>{s.channel}</strong>
                      <div style={{ fontSize: "0.7rem", color: dffColors.mutedText }}>{s.settlement_batch_id}</div>
                    </td>
                    <td style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}><code>{s.external_order_id}</code></td>
                    <td style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}><code>{s.bank_utr}</code></td>
                    <td style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>{formatSignedPaiseToInr(s.expected_net_paise)}</td>
                    <td style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}`, fontWeight: 700 }}>{formatSignedPaiseToInr(s.settled_net_paise)}</td>
                    <td style={{ padding: "8px", borderBottom: `1px solid ${dffColors.border}` }}>
                      {s.status === "matched" ? (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: "4px", color: dffColors.sage, fontWeight: 700 }}>
                          <CheckCircle2 size={14} /> MATCHED
                        </span>
                      ) : (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: "4px", color: "#B91C1C", fontWeight: 700 }}>
                          <AlertTriangle size={14} /> MISMATCH ({formatSignedPaiseToInr(s.variance_paise)})
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
