import { createHash, randomUUID } from "node:crypto";
import { verifyInvexaSignedHeaders } from "./signing.js";
import type {
  InvexaBillDocument,
  InvexaBillsRequest,
  InvexaBillsResponse,
  InvexaCallName,
  InvexaChannel,
  InvexaCheckRequest,
  InvexaCheckResponse,
  InvexaDeliveredRequest,
  InvexaDeliveredResponse,
  InvexaErrorBody,
  InvexaHoldForReason,
  InvexaPointsBalanceRequest,
  InvexaPointsBalanceResponse,
  InvexaPointsConfirmRequest,
  InvexaPointsConfirmResponse,
  InvexaPointsHistoryEntry,
  InvexaPointsHoldRequest,
  InvexaPointsHoldResponse,
  InvexaPointsReleaseRequest,
  InvexaPointsReleaseResponse,
  InvexaReturnsRequest,
  InvexaReturnsResponse,
  InvexaShipmentsRequest,
  InvexaShipmentsResponse,
  InvexaUndeliveredRequest,
  InvexaUndeliveredResponse,
} from "./types.js";

/**
 * Contract-Accurate Mock Invexa One Billing & Loyalty Engine (Developer Guide v3)
 * Implements EVERY rule, channel series, error code, idempotency check, market-bill validation,
 * Blinkit/Zepto B2B PO billing, and point hold rule from Sections 3–10 so DFFCommerce OS can be
 * developed & fully verified against all 22 tests before Prateek issues the live Invexa One key.
 */

export interface MockInvexaItem {
  sku: string;
  hsn_code: string;
  gst_rate_bps: number;
  stock: number;
  complete?: boolean;
}

interface StoredShipment {
  requestHash: string;
  request: InvexaShipmentsRequest;
  channel: InvexaChannel;
  channelOrderId: string | null;
  channelInvoiceNumber: string | null;
  channelInvoiceDate: string | null;
  channelSelfShip: boolean;
  buyerName: string | null;
  buyerGstin: string | null;
  invoiceNumber: string;
  invoiceDate: string;
  documentUrl: string;
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalPaise: number;
  pointsUsed: number;
  pointsValuePaise: number;
  pointsEarned: number;
  toPayPaise: number;
  holdFor: InvexaHoldForReason[];
  status: "picking" | "packed" | "shipped" | "delivered" | "undelivered" | "cancelled";
  codTracked: boolean;
  returnedQtyByLine: Map<string, number>;
  bills: InvexaBillDocument[];
}

interface StoredReturn {
  requestHash: string;
  response: InvexaReturnsResponse;
}

interface PointsAccount {
  balance: number;
  blocked: boolean;
  history: InvexaPointsHistoryEntry[];
}

interface PointsHold {
  order_id: string;
  phone: string;
  points: number;
  remaining_points: number;
  value_paise: number;
  confirmed: boolean;
  held_until_ms: number;
  released: boolean;
}

const CHANNEL_SERIES: Record<InvexaChannel, { inv: string; cn: string }> = {
  website: { inv: "WEB", cn: "WEBC" },
  amazon: { inv: "AMZ", cn: "AMZC" },
  flipkart: { inv: "FLK", cn: "FLKC" },
  blinkit: { inv: "BLK", cn: "BLKC" },
  zepto: { inv: "ZEP", cn: "ZEPC" },
  meesho: { inv: "MEE", cn: "MEEC" },
  myntra: { inv: "MYN", cn: "MYNC" },
  ajio: { inv: "AJI", cn: "AJIC" },
  nykaa: { inv: "NYK", cn: "NYKC" },
};

const STATE_NAME_TO_CODE: Record<string, string> = {
  "01": "01", "jammu and kashmir": "01",
  "02": "02", "himachal pradesh": "02",
  "03": "03", "punjab": "03",
  "04": "04", "chandigarh": "04",
  "05": "05", "uttarakhand": "05",
  "06": "06", "haryana": "06",
  "07": "07", "delhi": "07", "new delhi": "07",
  "08": "08", "rajasthan": "08",
  "09": "09", "uttar pradesh": "09",
  "10": "10", "bihar": "10",
  "18": "18", "assam": "18",
  "19": "19", "west bengal": "19",
  "20": "20", "jharkhand": "20",
  "21": "21", "odisha": "21",
  "23": "23", "madhya pradesh": "23",
  "24": "24", "gujarat": "24",
  "27": "27", "maharashtra": "27",
  "29": "29", "karnataka": "29",
  "30": "30", "goa": "30",
  "32": "32", "kerala": "32",
  "33": "33", "tamil nadu": "33",
  "36": "36", "telangana": "36",
  "37": "37", "andhra pradesh": "37",
};

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const ID_REGEX = /^[A-Za-z0-9._-]+$/;
const LINE_ID_REGEX = /^[A-Za-z0-9_-]+$/;
const AWB_REGEX = /^[A-Za-z0-9-]{6,30}$/;
const CHANNEL_ORDER_REGEX = /^[A-Za-z0-9._/-]{1,60}$/;
const MARKET_BILL_NUM_REGEX = /^[A-Za-z0-9/-]{1,16}$/;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function validateMarketBillDate(dateStr: string, nowMs: number): { ok: boolean; reason?: string } {
  if (!ISO_DATE_REGEX.test(dateStr)) {
    return { ok: false, reason: "Date must be in YYYY-MM-DD format." };
  }
  const parsed = new Date(`${dateStr}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== dateStr) {
    return { ok: false, reason: `Invalid calendar date '${dateStr}'.` };
  }
  const todayUtc = new Date(nowMs).toISOString().slice(0, 10);
  const minUtc = new Date(nowMs - 60 * 86_400_000).toISOString().slice(0, 10);
  if (dateStr > todayUtc) {
    return { ok: false, reason: `Date '${dateStr}' cannot be after today (${todayUtc}).` };
  }
  if (dateStr < minUtc) {
    return { ok: false, reason: `Date '${dateStr}' must be within the last 60 days (>= ${minUtc}).` };
  }
  return { ok: true };
}

function stableHash(obj: unknown): string {
  return createHash("sha256").update(JSON.stringify(obj)).digest("hex");
}

function normalizeStateCode(input: string): string | null {
  const key = input.trim().toLowerCase();
  return STATE_NAME_TO_CODE[key] ?? null;
}

export class InvexaOneMockServer {
  public connected = true;
  public loyaltyEnabled = true;
  public directChannels = new Set<InvexaChannel>();
  public ewayLimitPaise = 5_000_000; // ₹50,000
  public blockOverEwayLimit = false;
  public pointValuePaise = 100; // 1 pt = ₹1.00
  public minRedeemPoints = 10;
  public maxShareBps = 5000; // 50% of goods_total_paise
  public earnRateDivisorPaise = 10_000; // 1 pt per ₹100
  public sellerStateCode = "08"; // Rajasthan
  public fyCode = "2627";

  private readonly items = new Map<string, MockInvexaItem>();
  private readonly shipments = new Map<string, StoredShipment>(); // `${order_id}::${parcel_id}`
  private readonly channelOrders = new Map<string, string>(); // `${channel}::${channel_order_id}` -> shipmentKey
  private readonly usedMarketInvoices = new Map<string, string>(); // `${channel}::${number.toUpperCase()}` -> shipmentKey
  private readonly usedMarketCreditNotes = new Map<string, string>(); // `${channel}::${number.toUpperCase()}` -> refKey
  private readonly returns = new Map<string, StoredReturn>(); // return_id
  private readonly invoiceSeq = new Map<string, number>();
  private readonly cnSeq = new Map<string, number>();
  private readonly pointsAccounts = new Map<string, PointsAccount>();
  private readonly pointsHolds = new Map<string, PointsHold>(); // order_id
  private readonly damagedQuarantineStock = new Map<string, number>();
  public readonly courierCodLedger = new Set<string>();

  constructor(
    public readonly key: string = "mock-invexa-test-key",
    public readonly companyName: string = "Chirasvi Retail Pvt. Ltd. (Mock Invexa One)",
    public readonly shipsFrom: string = "Jaipur E-Commerce HQ (Rajasthan 08)",
    initialItems?: MockInvexaItem[],
  ) {
    const defaults: MockInvexaItem[] = initialItems ?? [
      { sku: "DFF-MAMRA-250G", hsn_code: "08021200", gst_rate_bps: 500, stock: 200 },
      { sku: "DFF-MAMRA-500G", hsn_code: "08021200", gst_rate_bps: 500, stock: 200 },
      { sku: "DFF-MAMRA-1KG", hsn_code: "08021200", gst_rate_bps: 500, stock: 50 },
      { sku: "DFF-W180-250G", hsn_code: "08013220", gst_rate_bps: 500, stock: 200 },
      { sku: "DFF-W180-500G", hsn_code: "08013220", gst_rate_bps: 500, stock: 200 },
      { sku: "DFF-W180-1KG", hsn_code: "08013220", gst_rate_bps: 500, stock: 80 },
      { sku: "DFF-WAL-250G", hsn_code: "08023200", gst_rate_bps: 500, stock: 200 },
      { sku: "DFF-WAL-500G", hsn_code: "08023200", gst_rate_bps: 500, stock: 200 },
      { sku: "DFF-MDJ-500G", hsn_code: "08041020", gst_rate_bps: 500, stock: 200 },
      { sku: "DFF-MDJ-1KG", hsn_code: "08041020", gst_rate_bps: 500, stock: 80 },
      { sku: "DFF-GIFT-BOX", hsn_code: "48191010", gst_rate_bps: 1200, stock: 100 },
    ];
    for (const item of defaults) {
      this.items.set(item.sku.toUpperCase(), { ...item, complete: item.complete ?? true });
    }
    // Seed realistic store + web customer points balances for testing
    this.setMemberPoints("9829012345", 346);
    this.setMemberPoints("9000000000", 346);
  }

  upsertItem(item: MockInvexaItem): void {
    this.items.set(item.sku.toUpperCase(), { ...item, complete: item.complete ?? true });
  }

  setMemberPoints(phone: string, balance: number, blocked: boolean = false): void {
    const norm = phone.replace(/\D/g, "").slice(-10);
    this.pointsAccounts.set(norm, {
      balance: Math.max(0, Math.floor(balance)),
      blocked,
      history: [
        {
          at: new Date().toISOString(),
          type: "earn",
          points: Math.max(0, Math.floor(balance)),
          balance: Math.max(0, Math.floor(balance)),
        },
      ],
    });
  }

  getMemberPointsAccount(phone: string, nowMs: number = Date.now()): PointsAccount {
    this.expireStaleHolds(nowMs);
    const norm = phone.replace(/\D/g, "").slice(-10);
    let acc = this.pointsAccounts.get(norm);
    if (!acc) {
      acc = { balance: 0, blocked: false, history: [] };
      this.pointsAccounts.set(norm, acc);
    }
    return acc;
  }

  getItemStock(sku: string): number {
    return this.items.get(sku.toUpperCase())?.stock ?? 0;
  }

  getDamagedStock(sku: string): number {
    return this.damagedQuarantineStock.get(sku.toUpperCase()) ?? 0;
  }

  /** Test inspection helper (e.g. Test #22 Blinkit B2B PO buyer name & GSTIN verification). */
  getStoredShipment(orderId: string, parcelId: string) {
    const sh = this.shipments.get(`${orderId}::${parcelId}`);
    if (!sh) return null;
    return {
      orderId,
      parcelId,
      channel: sh.channel,
      channelOrderId: sh.channelOrderId,
      channelInvoiceNumber: sh.channelInvoiceNumber,
      channelInvoiceDate: sh.channelInvoiceDate,
      channelSelfShip: sh.channelSelfShip,
      buyerName: sh.buyerName,
      buyerGstin: sh.buyerGstin,
      invoiceNumber: sh.invoiceNumber,
      invoiceDate: sh.invoiceDate,
      status: sh.status,
      bills: structuredClone(sh.bills),
    };
  }

  private validateMarketCreditNote(
    channel: InvexaChannel,
    rawNum: string | undefined,
    rawDate: string | undefined,
    nowMs: number,
  ):
    | { ok: true; cnNumber: string | null; cnDate: string | null }
    | { ok: false; res: { status: number; body: InvexaErrorBody } } {
    const num = rawNum?.trim() || "";
    const dt = rawDate?.trim() || "";
    if (!num && !dt) {
      return { ok: true, cnNumber: null, cnDate: null };
    }
    if (channel !== "amazon" && channel !== "flipkart") {
      return {
        ok: false,
        res: this.err(
          422,
          "bad_payload",
          "channel_credit_note_number and channel_credit_note_date are only allowed for amazon and flipkart.",
          false,
          [{ field: "channel_credit_note_number", code: "bad_market_bill", message: "Only allowed for amazon/flipkart." }],
        ),
      };
    }
    if (!num || !dt) {
      return {
        ok: false,
        res: this.err(
          422,
          "bad_market_bill",
          "Both channel_credit_note_number and channel_credit_note_date must be sent together.",
          false,
          [
            {
              field: !num ? "channel_credit_note_number" : "channel_credit_note_date",
              code: "market_bill_needed",
              message: "Provide both marketplace credit note number and date, or omit both.",
            },
          ],
        ),
      };
    }
    if (!MARKET_BILL_NUM_REGEX.test(num)) {
      return {
        ok: false,
        res: this.err(
          422,
          "bad_market_bill",
          `Invalid channel_credit_note_number '${num}'. Max 16 chars, only letters, digits, '-' or '/'.`,
          false,
          [{ field: "channel_credit_note_number", code: "bad_market_bill", message: "Must match ^[A-Za-z0-9/-]{1,16}$." }],
        ),
      };
    }
    const dtCheck = validateMarketBillDate(dt, nowMs);
    if (!dtCheck.ok) {
      return {
        ok: false,
        res: this.err(422, "bad_market_bill", `Invalid channel_credit_note_date: ${dtCheck.reason}`, false, [
          { field: "channel_credit_note_date", code: "bad_market_bill", message: dtCheck.reason! },
        ]),
      };
    }
    const uniqKey = `${channel}::${num.toUpperCase()}`;
    if (this.usedMarketCreditNotes.has(uniqKey)) {
      return {
        ok: false,
        res: this.err(
          409,
          "market_bill_used",
          `Marketplace credit note number '${num}' on ${channel} is already used on another credit note.`,
        ),
      };
    }
    return { ok: true, cnNumber: num, cnDate: dt };
  }

  /** Test helper for Section 10 Test #19: Staff records undelivered directly inside Invexa One! */
  simulateStaffUndeliveredInInvexa(orderId: string, parcelId: string, reason: string = "Marked undelivered by Invexa staff"): void {
    const key = `${orderId}::${parcelId}`;
    const sh = this.shipments.get(key);
    if (!sh || sh.status === "undelivered") return;
    this.creditFullShipment(sh, "good", reason);
  }

  /** Clears eway_bill / einvoice hold after staff generates it in Invexa One */
  clearHoldFor(orderId: string, parcelId: string): void {
    const sh = this.shipments.get(`${orderId}::${parcelId}`);
    if (sh) sh.holdFor = [];
  }

  private expireStaleHolds(nowMs: number): void {
    for (const hold of this.pointsHolds.values()) {
      if (!hold.released && hold.remaining_points > 0 && hold.held_until_ms <= nowMs) {
        const acc = this.pointsAccounts.get(hold.phone);
        if (acc) {
          acc.balance += hold.remaining_points;
          acc.history.unshift({
            at: new Date(nowMs).toISOString(),
            type: "return",
            points: hold.remaining_points,
            balance: acc.balance,
          });
        }
        hold.remaining_points = 0;
        hold.released = true;
      }
    }
  }

  private nextInvoiceNumber(channel: InvexaChannel): string {
    const prefix = CHANNEL_SERIES[channel].inv;
    const seq = (this.invoiceSeq.get(prefix) ?? 0) + 1;
    this.invoiceSeq.set(prefix, seq);
    return `${prefix}/${this.fyCode}/${String(seq).padStart(6, "0")}`;
  }

  private nextCreditNoteNumber(channel: InvexaChannel): string {
    const prefix = CHANNEL_SERIES[channel].cn;
    const seq = (this.cnSeq.get(prefix) ?? 0) + 1;
    this.cnSeq.set(prefix, seq);
    return `${prefix}/${this.fyCode}/${String(seq).padStart(6, "0")}`;
  }

  private err(
    status: number,
    code: string,
    message: string,
    retryable: boolean = false,
    fieldErrors?: InvexaErrorBody["fieldErrors"],
  ): { status: number; body: InvexaErrorBody } {
    return {
      status,
      body: {
        code,
        message,
        retryable,
        ...(fieldErrors && fieldErrors.length > 0 ? { fieldErrors } : {}),
        traceId: `invx_${randomUUID().slice(0, 10)}`,
      },
    };
  }

  private splitGst(
    inclusiveTotalPaise: number,
    gstRateBps: number,
    isIntraState: boolean,
  ): { taxable: number; cgst: number; sgst: number; igst: number } {
    const taxable = Math.round((inclusiveTotalPaise * 10_000) / (10_000 + gstRateBps));
    const tax = inclusiveTotalPaise - taxable;
    if (isIntraState) {
      const cgst = Math.floor(tax / 2);
      const sgst = tax - cgst;
      return { taxable, cgst, sgst, igst: 0 };
    }
    return { taxable, cgst: 0, sgst: 0, igst: tax };
  }

  /**
   * Handles a signed POST request matching `https://invexaretail.com/v1/channels/hooks/{company_id}/website/{call}`.
   */
  handleSignedCall(params: {
    call: InvexaCallName;
    rawBody: string;
    headers: Record<string, string>;
    nowMs?: number;
  }): { status: number; body: unknown } {
    const nowMs = params.nowMs ?? Date.now();
    this.expireStaleHolds(nowMs);

    const verify = verifyInvexaSignedHeaders({
      key: this.key,
      timestampHeader: params.headers["x-invexa-timestamp"] ?? "",
      signatureHeader: params.headers["x-invexa-signature"] ?? "",
      rawBody: params.rawBody,
      nowMs,
    });
    if (!verify.ok) {
      return this.err(
        401,
        verify.code,
        verify.code === "old_request"
          ? "x-invexa-timestamp is older than 5 minutes or invalid."
          : "HMAC-SHA256 x-invexa-signature verification failed.",
      );
    }

    if (!this.connected) {
      return this.err(409, "not_connected", "Website billing connection is switched off in Invexa One.");
    }

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(params.rawBody || "{}") as Record<string, unknown>;
    } catch {
      return this.err(422, "bad_payload", "Malformed JSON body.");
    }

    switch (params.call) {
      case "check":
        return this.handleCheck(parsed as unknown as InvexaCheckRequest);
      case "shipments":
        return this.handleShipments(parsed as unknown as InvexaShipmentsRequest, nowMs);
      case "delivered":
        return this.handleDelivered(parsed as unknown as InvexaDeliveredRequest);
      case "bills":
        return this.handleBills(parsed as unknown as InvexaBillsRequest, nowMs);
      case "returns":
        return this.handleReturns(parsed as unknown as InvexaReturnsRequest, nowMs);
      case "undelivered":
        return this.handleUndelivered(parsed as unknown as InvexaUndeliveredRequest, nowMs);
      case "points/balance":
        return this.handlePointsBalance(parsed as unknown as InvexaPointsBalanceRequest, nowMs);
      case "points/hold":
        return this.handlePointsHold(parsed as unknown as InvexaPointsHoldRequest, nowMs);
      case "points/confirm":
        return this.handlePointsConfirm(parsed as unknown as InvexaPointsConfirmRequest, nowMs);
      case "points/release":
        return this.handlePointsRelease(parsed as unknown as InvexaPointsReleaseRequest, nowMs);
    }
  }

  private handleCheck(req: InvexaCheckRequest): { status: number; body: InvexaCheckResponse | InvexaErrorBody } {
    const skus = Array.isArray(req.skus) ? req.skus.slice(0, 200) : [];
    const items = skus.map((sku) => {
      const found = this.items.get(String(sku).trim().toUpperCase());
      if (!found) return { sku: String(sku), found: false };
      return {
        sku: String(sku),
        found: true,
        hsn_code: found.hsn_code,
        gst_rate_bps: found.gst_rate_bps,
      };
    });
    return {
      status: 200,
      body: {
        ok: true,
        company: this.companyName,
        ships_from: this.shipsFrom,
        items,
      },
    };
  }

  private handleShipments(
    req: InvexaShipmentsRequest,
    nowMs: number,
  ): { status: number; body: InvexaShipmentsResponse | InvexaErrorBody } {
    const orderId = String(req.order_id ?? "").trim();
    const parcelId = String(req.parcel_id ?? "").trim();
    if (
      !orderId ||
      !parcelId ||
      orderId.length > 40 ||
      parcelId.length > 40 ||
      orderId.length + parcelId.length > 60 ||
      !ID_REGEX.test(orderId) ||
      !ID_REGEX.test(parcelId)
    ) {
      return this.err(422, "bad_payload", "order_id and parcel_id must match [A-Za-z0-9._-] (<=40 each, <=60 together).");
    }

    const channel: InvexaChannel = (req.channel ?? "website") as InvexaChannel;
    if (!CHANNEL_SERIES[channel]) {
      return this.err(422, "bad_payload", `Unsupported channel '${channel}'.`);
    }
    if (this.directChannels.has(channel)) {
      return this.err(
        409,
        "channel_direct",
        `Invexa One reads '${channel}' orders directly; do not bill via website hook.`,
      );
    }

    const shipmentKey = `${orderId}::${parcelId}`;
    const reqHash = stableHash(req);
    const existing = this.shipments.get(shipmentKey);
    if (existing) {
      if (existing.status === "cancelled") {
        return this.err(409, "order_cancelled", "Staff cancelled this parcel in Invexa One; use a new parcel_id.");
      }
      if (existing.requestHash !== reqHash) {
        return this.err(
          409,
          "id_used",
          "The same order_id + parcel_id was sent before with different contents. The first bill stands.",
        );
      }
      const memberAcc = req.member_phone ? this.getMemberPointsAccount(req.member_phone, nowMs) : null;
      return {
        status: 200,
        body: {
          order_id: orderId,
          parcel_id: parcelId,
          invoice_number: existing.invoiceNumber,
          invoice_date: existing.invoiceDate,
          taxable_paise: existing.taxablePaise,
          cgst_paise: existing.cgstPaise,
          sgst_paise: existing.sgstPaise,
          igst_paise: existing.igstPaise,
          total_paise: existing.totalPaise,
          document_url: `${existing.documentUrl}?t=${Math.floor(nowMs / 1000)}`,
          ...(existing.pointsUsed > 0 || req.member_phone
            ? {
                points_used: existing.pointsUsed,
                points_value_paise: existing.pointsValuePaise,
                to_pay_paise: existing.toPayPaise,
                points_balance: memberAcc?.balance ?? 0,
              }
            : {}),
          hold_for: [...existing.holdFor],
          repeated: true,
        },
      };
    }

    // Channel order uniqueness guard (Test #13)
    const isMarketplace = channel !== "website";
    const channelOrderId = req.channel_order_id?.trim() || null;
    if (isMarketplace) {
      if (!channelOrderId || !CHANNEL_ORDER_REGEX.test(channelOrderId)) {
        return this.err(422, "bad_payload", "Marketplace shipments require valid channel_order_id (<=60 chars).");
      }
      const chKey = `${channel}::${channelOrderId}`;
      if (this.channelOrders.has(chKey)) {
        return this.err(
          409,
          "channel_order_used",
          `Marketplace order ${channelOrderId} on ${channel} is already billed in Invexa One.`,
        );
      }
    }

    // Guide v3 [LATER]: Amazon & Flipkart self-numbered invoices + Flipkart channel_self_ship
    if (req.channel_self_ship === true && channel !== "flipkart") {
      return this.err(422, "bad_payload", "channel_self_ship is only allowed for flipkart orders.", false, [
        { field: "channel_self_ship", code: "bad_payload", message: "Only flipkart supports channel_self_ship." },
      ]);
    }
    const isSelfShipFlipkart = channel === "flipkart" && req.channel_self_ship === true;
    const needsMarketInvoice = channel === "amazon" || (channel === "flipkart" && !isSelfShipFlipkart);
    const rawMarketInvNum = req.channel_invoice_number?.trim() || "";
    const rawMarketInvDate = req.channel_invoice_date?.trim() || "";

    if (!needsMarketInvoice) {
      if (rawMarketInvNum || rawMarketInvDate) {
        return this.err(
          422,
          "bad_payload",
          "channel_invoice_number and channel_invoice_date are only allowed for amazon and non-self-ship flipkart orders.",
          false,
          [
            {
              field: rawMarketInvNum ? "channel_invoice_number" : "channel_invoice_date",
              code: "bad_market_bill",
              message: "Leave marketplace invoice fields out for this channel.",
            },
          ],
        );
      }
    } else {
      if (!rawMarketInvNum || !rawMarketInvDate) {
        const missingFields: InvexaErrorBody["fieldErrors"] = [];
        if (!rawMarketInvNum) {
          missingFields.push({
            field: "channel_invoice_number",
            code: "market_bill_needed",
            message: `${channel} shipments require channel_invoice_number (unless flipkart channel_self_ship=true).`,
          });
        }
        if (!rawMarketInvDate) {
          missingFields.push({
            field: "channel_invoice_date",
            code: "market_bill_needed",
            message: `${channel} shipments require channel_invoice_date (YYYY-MM-DD).`,
          });
        }
        return this.err(
          422,
          "bad_payload",
          `Marketplace invoice number and date are required for ${channel} shipments.`,
          false,
          missingFields,
        );
      }
      if (!MARKET_BILL_NUM_REGEX.test(rawMarketInvNum)) {
        return this.err(
          422,
          "bad_market_bill",
          `Invalid channel_invoice_number '${rawMarketInvNum}'. Max 16 chars, only letters, digits, '-' or '/'.`,
          false,
          [{ field: "channel_invoice_number", code: "bad_market_bill", message: "Must match ^[A-Za-z0-9/-]{1,16}$." }],
        );
      }
      const dtCheck = validateMarketBillDate(rawMarketInvDate, nowMs);
      if (!dtCheck.ok) {
        return this.err(422, "bad_market_bill", `Invalid channel_invoice_date: ${dtCheck.reason}`, false, [
          { field: "channel_invoice_date", code: "bad_market_bill", message: dtCheck.reason! },
        ]);
      }
      if (this.usedMarketInvoices.has(`${channel}::${rawMarketInvNum.toUpperCase()}`)) {
        return this.err(
          409,
          "market_bill_used",
          `Marketplace invoice number '${rawMarketInvNum}' on ${channel} is already used on another bill.`,
        );
      }
    }

    // Validate customer state, pincode, GSTIN, B2B PO buyer, AWB
    const buyerStateCode = normalizeStateCode(req.customer?.state ?? "");
    if (!buyerStateCode) {
      return this.err(422, "unknown_state", `Unknown Indian delivery state '${req.customer?.state ?? ""}'.`, false, [
        { field: "customer.state", code: "unknown_state", message: "Provide a valid Indian state name or 2-digit GST code." },
      ]);
    }
    if (!/^[1-9][0-9]{5}$/.test(String(req.customer?.pincode ?? "").trim())) {
      return this.err(422, "bad_payload", "Valid 6-digit Indian PIN code is required.", false, [
        { field: "customer.pincode", code: "bad_payload", message: "Must be a 6-digit PIN." },
      ]);
    }
    const normalizedGstin = req.customer?.gstin?.trim().toUpperCase() || null;
    if (normalizedGstin && !GSTIN_REGEX.test(normalizedGstin)) {
      return this.err(422, "bad_gstin", `Invalid buyer GSTIN '${req.customer?.gstin}'.`, false, [
        { field: "customer.gstin", code: "bad_gstin", message: "Must be a valid 15-character Indian GSTIN." },
      ]);
    }
    // Guide v3: Blinkit & Zepto buy by B2B Purchase Order -> bill to the company named on the PO with its GSTIN
    if (channel === "blinkit" || channel === "zepto") {
      if (!req.customer?.name?.trim()) {
        return this.err(
          422,
          "bad_payload",
          `B2B PO shipments for ${channel} require customer.name set to the buyer company named on the PO.`,
          false,
          [{ field: "customer.name", code: "bad_payload", message: "Company name from PO is required." }],
        );
      }
      if (!normalizedGstin) {
        return this.err(
          422,
          "bad_gstin",
          `B2B PO shipments for ${channel} require customer.gstin (15-char GSTIN of the company named on the PO).`,
          false,
          [{ field: "customer.gstin", code: "bad_gstin", message: "Buyer company GSTIN is required for Blinkit/Zepto POs." }],
        );
      }
    }
    if (!isMarketplace) {
      if (!req.payment_method || (req.payment_method !== "prepaid" && req.payment_method !== "cod")) {
        return this.err(422, "bad_payload", "Website shipments require payment_method ('prepaid' or 'cod').");
      }
      if (req.payment_method === "prepaid" && (!req.payment_id || !req.payment_id.startsWith("pay_"))) {
        return this.err(422, "bad_payload", "Prepaid website shipments require Razorpay payment_id (pay_...).");
      }
      if (!req.carrier?.trim() || !req.awb || !AWB_REGEX.test(req.awb.trim())) {
        return this.err(422, "bad_payload", "Website shipments require carrier and valid AWB (6–30 chars).");
      }
    }

    if (!Array.isArray(req.lines) || req.lines.length === 0) {
      return this.err(422, "bad_payload", "At least one parcel line is required.");
    }

    // Validate SKUs, GST rates, stock & compute exact totals
    const unknownFields: InvexaErrorBody["fieldErrors"] = [];
    const outOfStockFields: InvexaErrorBody["fieldErrors"] = [];
    let computedLinesTotal = 0;
    const isIntra = buyerStateCode === this.sellerStateCode;
    let totalTaxable = 0;
    let totalCgst = 0;
    let totalSgst = 0;
    let totalIgst = 0;

    for (let i = 0; i < req.lines.length; i++) {
      const line = req.lines[i]!;
      if (!line.line_id || line.line_id.length > 40 || !LINE_ID_REGEX.test(line.line_id)) {
        return this.err(422, "bad_payload", `Invalid line_id at lines[${i}].`);
      }
      const item = this.items.get(line.sku.trim().toUpperCase());
      if (!item) {
        unknownFields.push({ field: `lines[${i}].sku`, code: "unknown_item", message: `SKU '${line.sku}' not found in Invexa One.` });
        continue;
      }
      if (!item.complete) {
        unknownFields.push({ field: `lines[${i}].sku`, code: "item_incomplete", message: `SKU '${line.sku}' missing HSN/GST rate in Invexa One.` });
        continue;
      }
      if (line.gst_rate_bps !== undefined && line.gst_rate_bps !== item.gst_rate_bps) {
        return this.err(422, "gst_rate_mismatch", `GST rate mismatch for ${line.sku}: website sent ${line.gst_rate_bps}, Invexa has ${item.gst_rate_bps}.`, false, [
          { field: `lines[${i}].gst_rate_bps`, code: "gst_rate_mismatch", message: `Expected ${item.gst_rate_bps} bps.` },
        ]);
      }
      if (item.stock < line.qty) {
        outOfStockFields.push({ field: `lines[${i}].sku`, code: "out_of_stock", message: `SKU '${line.sku}' has stock ${item.stock}, needed ${line.qty}.` });
        continue;
      }
      const discount = Math.max(0, Math.round(line.allocated_discount_paise ?? 0));
      const netLine = line.unit_price_paise * line.qty - discount;
      if (netLine < 0) {
        return this.err(422, "total_mismatch", `Line ${line.line_id} discount exceeds line subtotal.`);
      }
      computedLinesTotal += netLine;
      const split = this.splitGst(netLine, item.gst_rate_bps, isIntra);
      totalTaxable += split.taxable;
      totalCgst += split.cgst;
      totalSgst += split.sgst;
      totalIgst += split.igst;
    }

    if (unknownFields.length > 0) {
      return this.err(422, unknownFields[0]!.code, unknownFields.map((f) => f.message).join("; "), false, unknownFields);
    }
    if (outOfStockFields.length > 0) {
      return this.err(409, "out_of_stock", outOfStockFields.map((f) => f.message).join("; "), false, outOfStockFields);
    }

    const shippingPaise = Math.max(0, Math.round(req.shipping_paise ?? 0));
    const codFeePaise = Math.max(0, Math.round(req.cod_fee_paise ?? 0));
    if (shippingPaise + codFeePaise > 0) {
      // Shipping & COD fee at 18% GST
      const chargeSplit = this.splitGst(shippingPaise + codFeePaise, 1800, isIntra);
      totalTaxable += chargeSplit.taxable;
      totalCgst += chargeSplit.cgst;
      totalSgst += chargeSplit.sgst;
      totalIgst += chargeSplit.igst;
    }

    const expectedGrandTotal = computedLinesTotal + shippingPaise + codFeePaise;
    if (req.grand_total_paise !== expectedGrandTotal) {
      return this.err(
        422,
        "total_mismatch",
        `grand_total_paise (${req.grand_total_paise}) must equal exact sum (${expectedGrandTotal}). Points must not reduce grand_total_paise.`,
        false,
        [{ field: "grand_total_paise", code: "total_mismatch", message: `Expected ${expectedGrandTotal}` }],
      );
    }

    // E-way bill gate
    const holdFor: InvexaHoldForReason[] = [];
    if (expectedGrandTotal >= this.ewayLimitPaise) {
      if (this.blockOverEwayLimit) {
        return this.err(403, "eway_blocked", "Parcel exceeds e-way bill threshold; staff must handle in Invexa One.");
      }
      holdFor.push("eway_bill");
    }

    // Points usage check (website members only)
    let pointsUsed = 0;
    let pointsValuePaise = 0;
    let pointsEarned = 0;
    let memberBalance: number | undefined;
    if (!isMarketplace && (req.points_used ?? 0) > 0) {
      const requestedPts = Math.floor(req.points_used ?? 0);
      const hold = this.pointsHolds.get(orderId);
      if (!hold || hold.released) {
        return this.err(404, "points_not_held", `No active points hold found for order ${orderId}.`);
      }
      if (hold.remaining_points < requestedPts) {
        return this.err(409, "insufficient_points", `Held points remaining (${hold.remaining_points}) < requested (${requestedPts}).`);
      }
      hold.remaining_points -= requestedPts;
      pointsUsed = requestedPts;
      pointsValuePaise = requestedPts * this.pointValuePaise;
    }

    // Deduct stock in Invexa One
    for (const line of req.lines) {
      const item = this.items.get(line.sku.trim().toUpperCase())!;
      item.stock -= line.qty;
    }

    // Earn points on website member bills (Section 7)
    const toPayPaise = Math.max(0, expectedGrandTotal - pointsValuePaise);
    if (!isMarketplace && req.member_phone && this.loyaltyEnabled) {
      const acc = this.getMemberPointsAccount(req.member_phone, nowMs);
      pointsEarned = Math.floor(toPayPaise / this.earnRateDivisorPaise);
      if (pointsEarned > 0) {
        acc.balance += pointsEarned;
        acc.history.unshift({
          at: new Date(nowMs).toISOString(),
          type: "earn",
          points: pointsEarned,
          balance: acc.balance,
        });
      }
      memberBalance = acc.balance;
    }

    const invoiceNumber = needsMarketInvoice ? rawMarketInvNum : this.nextInvoiceNumber(channel);
    const invoiceDate = needsMarketInvoice ? rawMarketInvDate : new Date(nowMs).toISOString().slice(0, 10);
    const docUrl = `https://invexaretail.com/docs/mock/${encodeURIComponent(invoiceNumber.replaceAll("/", "-"))}`;

    const invBill: InvexaBillDocument = {
      kind: "invoice",
      number: invoiceNumber,
      date: invoiceDate,
      taxable_paise: totalTaxable,
      cgst_paise: totalCgst,
      sgst_paise: totalSgst,
      igst_paise: totalIgst,
      total_paise: expectedGrandTotal,
      document_url: docUrl,
    };

    const stored: StoredShipment = {
      requestHash: reqHash,
      request: structuredClone(req),
      channel,
      channelOrderId,
      channelInvoiceNumber: needsMarketInvoice ? rawMarketInvNum : null,
      channelInvoiceDate: needsMarketInvoice ? rawMarketInvDate : null,
      channelSelfShip: isSelfShipFlipkart,
      buyerName: req.customer?.name?.trim() || null,
      buyerGstin: normalizedGstin,
      invoiceNumber,
      invoiceDate,
      documentUrl: docUrl,
      taxablePaise: totalTaxable,
      cgstPaise: totalCgst,
      sgstPaise: totalSgst,
      igstPaise: totalIgst,
      totalPaise: expectedGrandTotal,
      pointsUsed,
      pointsValuePaise,
      pointsEarned,
      toPayPaise,
      holdFor,
      status: "shipped",
      codTracked: false,
      returnedQtyByLine: new Map(),
      bills: [invBill],
    };

    this.shipments.set(shipmentKey, stored);
    if (isMarketplace && channelOrderId) {
      this.channelOrders.set(`${channel}::${channelOrderId}`, shipmentKey);
    }
    if (needsMarketInvoice && rawMarketInvNum) {
      this.usedMarketInvoices.set(`${channel}::${rawMarketInvNum.toUpperCase()}`, shipmentKey);
    }

    return {
      status: 200,
      body: {
        order_id: orderId,
        parcel_id: parcelId,
        invoice_number: invoiceNumber,
        invoice_date: invoiceDate,
        taxable_paise: totalTaxable,
        cgst_paise: totalCgst,
        sgst_paise: totalSgst,
        igst_paise: totalIgst,
        total_paise: expectedGrandTotal,
        document_url: docUrl,
        ...(pointsUsed > 0 || req.member_phone
          ? {
              points_used: pointsUsed,
              points_value_paise: pointsValuePaise,
              to_pay_paise: toPayPaise,
              points_balance: memberBalance ?? 0,
            }
          : {}),
        hold_for: [...holdFor],
        repeated: false,
      },
    };
  }

  private handleDelivered(
    req: InvexaDeliveredRequest,
  ): { status: number; body: InvexaDeliveredResponse | InvexaErrorBody } {
    const key = `${req.order_id}::${req.parcel_id}`;
    const sh = this.shipments.get(key);
    if (!sh) return this.err(404, "shipment_not_found", "Parcel was not billed by Invexa One.");
    if (sh.status === "undelivered") {
      return this.err(409, "already_returned", "Parcel was already marked undelivered.");
    }
    const repeated = sh.status === "delivered";
    sh.status = "delivered";
    if (sh.request.payment_method === "cod") {
      sh.codTracked = true;
      this.courierCodLedger.add(key);
    }
    return {
      status: 200,
      body: {
        order_id: req.order_id,
        parcel_id: req.parcel_id,
        delivered: true,
        repeated,
      },
    };
  }

  private handleBills(
    req: InvexaBillsRequest,
    nowMs: number,
  ): { status: number; body: InvexaBillsResponse | InvexaErrorBody } {
    const key = `${req.order_id}::${req.parcel_id}`;
    const sh = this.shipments.get(key);
    if (!sh) return this.err(404, "shipment_not_found", "Parcel was not billed by Invexa One.");
    const acc = sh.request.member_phone
      ? this.getMemberPointsAccount(sh.request.member_phone, nowMs)
      : null;
    return {
      status: 200,
      body: {
        order_id: req.order_id,
        parcel_id: req.parcel_id,
        status: sh.status,
        ...(acc ? { points_balance: acc.balance } : {}),
        bills: sh.bills.map((b) => ({
          ...b,
          document_url: `${b.document_url}?fresh=${Math.floor(nowMs / 1000)}`,
        })),
      },
    };
  }

  private handleReturns(
    req: InvexaReturnsRequest,
    nowMs: number,
  ): { status: number; body: InvexaReturnsResponse | InvexaErrorBody } {
    const existingRet = this.returns.get(req.return_id);
    const reqHash = stableHash(req);
    if (existingRet) {
      if (existingRet.requestHash !== reqHash) {
        return this.err(409, "id_used", `return_id '${req.return_id}' was sent before with different contents.`);
      }
      return { status: 200, body: { ...existingRet.response, repeated: true } };
    }

    const key = `${req.order_id}::${req.parcel_id}`;
    const sh = this.shipments.get(key);
    if (!sh) return this.err(404, "shipment_not_found", "Parcel was not billed by Invexa One.");

    if (
      (req.refund_method === "upi" || req.refund_method === "bank") &&
      (!req.refund_reference || !/^[A-Za-z0-9]{6,40}$/.test(req.refund_reference.trim()))
    ) {
      return this.err(422, "bad_payload", "UTR refund_reference (6–40 alphanumeric chars) required for upi/bank.");
    }

    const marketCn = this.validateMarketCreditNote(
      sh.channel,
      req.channel_credit_note_number,
      req.channel_credit_note_date,
      nowMs,
    );
    if (!marketCn.ok) {
      return marketCn.res;
    }

    const isIntra = normalizeStateCode(sh.request.customer.state) === this.sellerStateCode;
    let totalReturnPaise = 0;
    let totalTaxable = 0;
    let totalCgst = 0;
    let totalSgst = 0;
    let totalIgst = 0;

    // Validate cumulative line returns first
    const pendingQty = new Map<string, number>();
    for (const rl of req.lines) {
      const orig = sh.request.lines.find((l) => l.line_id === rl.line_id);
      if (!orig) {
        return this.err(422, "unknown_line", `line_id '${rl.line_id}' was not in parcel ${req.parcel_id}.`);
      }
      const already = (sh.returnedQtyByLine.get(rl.line_id) ?? 0) + (pendingQty.get(rl.line_id) ?? 0);
      if (already + rl.qty > orig.qty) {
        return this.err(422, "over_return", `Return qty exceeds billed qty for line '${rl.line_id}'.`);
      }
      pendingQty.set(rl.line_id, (pendingQty.get(rl.line_id) ?? 0) + rl.qty);
    }

    for (const rl of req.lines) {
      const orig = sh.request.lines.find((l) => l.line_id === rl.line_id)!;
      const item = this.items.get(orig.sku.toUpperCase())!;
      const origNetLine = orig.unit_price_paise * orig.qty - (orig.allocated_discount_paise ?? 0);
      const lineReturnPaise = Math.round((origNetLine * rl.qty) / orig.qty);
      totalReturnPaise += lineReturnPaise;
      const sp = this.splitGst(lineReturnPaise, item.gst_rate_bps, isIntra);
      totalTaxable += sp.taxable;
      totalCgst += sp.cgst;
      totalSgst += sp.sgst;
      totalIgst += sp.igst;

      sh.returnedQtyByLine.set(rl.line_id, (sh.returnedQtyByLine.get(rl.line_id) ?? 0) + rl.qty);
      if (rl.condition === "good") {
        item.stock += rl.qty;
      } else {
        this.damagedQuarantineStock.set(
          orig.sku.toUpperCase(),
          (this.damagedQuarantineStock.get(orig.sku.toUpperCase()) ?? 0) + rl.qty,
        );
      }
    }

    // Proportional points return & take-back
    const shareRatio = sh.totalPaise > 0 ? Math.min(1, totalReturnPaise / sh.totalPaise) : 0;
    const pointsReturned = Math.round(sh.pointsUsed * shareRatio);
    const pointsTakenBack = Math.round(sh.pointsEarned * shareRatio);
    let pointsBalance = 0;
    if (sh.request.member_phone) {
      const acc = this.getMemberPointsAccount(sh.request.member_phone, nowMs);
      acc.balance = Math.max(0, acc.balance + pointsReturned - pointsTakenBack);
      pointsBalance = acc.balance;
    }

    // refund_paise: 0 for marketplace; for website = returned billed amount minus points returned value!
    const refundPaise =
      req.refund_method === "marketplace" || req.refund_method === "none"
        ? 0
        : Math.max(0, totalReturnPaise - pointsReturned * this.pointValuePaise);

    const cnNumber = marketCn.cnNumber ?? this.nextCreditNoteNumber(sh.channel);
    const cnDate = marketCn.cnDate ?? new Date(nowMs).toISOString().slice(0, 10);
    if (marketCn.cnNumber) {
      this.usedMarketCreditNotes.set(`${sh.channel}::${marketCn.cnNumber.toUpperCase()}`, `ret::${req.return_id}`);
    }
    const cnUrl = `https://invexaretail.com/docs/mock/${encodeURIComponent(cnNumber.replaceAll("/", "-"))}`;

    sh.bills.push({
      kind: "credit_note",
      number: cnNumber,
      date: cnDate,
      taxable_paise: totalTaxable,
      cgst_paise: totalCgst,
      sgst_paise: totalSgst,
      igst_paise: totalIgst,
      total_paise: totalReturnPaise,
      document_url: cnUrl,
    });

    const resp: InvexaReturnsResponse = {
      return_id: req.return_id,
      credit_note_number: cnNumber,
      credit_note_date: cnDate,
      invoice_number: sh.invoiceNumber,
      taxable_paise: totalTaxable,
      cgst_paise: totalCgst,
      sgst_paise: totalSgst,
      igst_paise: totalIgst,
      total_paise: totalReturnPaise,
      document_url: cnUrl,
      points_returned: pointsReturned,
      points_taken_back: pointsTakenBack,
      points_balance: pointsBalance,
      refund_paise: refundPaise,
      repeated: false,
    };

    this.returns.set(req.return_id, { requestHash: reqHash, response: resp });
    return { status: 200, body: resp };
  }

  private creditFullShipment(
    sh: StoredShipment,
    condition: "good" | "damaged",
    _reason: string,
    nowMs: number = Date.now(),
    marketCnOverride?: { cnNumber: string | null; cnDate: string | null },
  ): InvexaUndeliveredResponse {
    for (const line of sh.request.lines) {
      const item = this.items.get(line.sku.toUpperCase());
      if (item) {
        if (condition === "good") item.stock += line.qty;
        else {
          this.damagedQuarantineStock.set(
            line.sku.toUpperCase(),
            (this.damagedQuarantineStock.get(line.sku.toUpperCase()) ?? 0) + line.qty,
          );
        }
      }
    }

    let pointsBalance = 0;
    if (sh.request.member_phone) {
      const acc = this.getMemberPointsAccount(sh.request.member_phone, nowMs);
      acc.balance = Math.max(0, acc.balance + sh.pointsUsed - sh.pointsEarned);
      pointsBalance = acc.balance;
    }

    const cnNumber = marketCnOverride?.cnNumber ?? this.nextCreditNoteNumber(sh.channel);
    const cnDate = marketCnOverride?.cnDate ?? new Date(nowMs).toISOString().slice(0, 10);
    if (marketCnOverride?.cnNumber) {
      this.usedMarketCreditNotes.set(
        `${sh.channel}::${marketCnOverride.cnNumber.toUpperCase()}`,
        `rto::${sh.request.order_id}::${sh.request.parcel_id}`,
      );
    }
    const cnUrl = `https://invexaretail.com/docs/mock/${encodeURIComponent(cnNumber.replaceAll("/", "-"))}`;

    sh.status = "undelivered";
    sh.bills.push({
      kind: "credit_note",
      number: cnNumber,
      date: cnDate,
      taxable_paise: sh.taxablePaise,
      cgst_paise: sh.cgstPaise,
      sgst_paise: sh.sgstPaise,
      igst_paise: sh.igstPaise,
      total_paise: sh.totalPaise, // Full invoice including delivery/COD charges!
      document_url: cnUrl,
    });

    const isMarketplace = sh.channel !== "website";
    const refundPaise =
      isMarketplace || sh.request.payment_method === "cod"
        ? 0
        : Math.max(0, sh.totalPaise - sh.pointsValuePaise);

    return {
      credit_note_number: cnNumber,
      credit_note_date: cnDate,
      invoice_number: sh.invoiceNumber,
      taxable_paise: sh.taxablePaise,
      cgst_paise: sh.cgstPaise,
      sgst_paise: sh.sgstPaise,
      igst_paise: sh.igstPaise,
      total_paise: sh.totalPaise,
      document_url: cnUrl,
      points_returned: sh.pointsUsed,
      points_taken_back: sh.pointsEarned,
      points_balance: pointsBalance,
      refund_paise: refundPaise,
      repeated: false,
    };
  }

  private handleUndelivered(
    req: InvexaUndeliveredRequest,
    nowMs: number,
  ): { status: number; body: InvexaUndeliveredResponse | InvexaErrorBody } {
    const key = `${req.order_id}::${req.parcel_id}`;
    const sh = this.shipments.get(key);
    if (!sh) return this.err(404, "shipment_not_found", "Parcel was not billed by Invexa One.");
    if (sh.status === "delivered") {
      return this.err(409, "already_delivered", "Parcel was already marked delivered; use returns call instead.");
    }
    if (sh.status === "undelivered") {
      const lastCn = sh.bills.find((b) => b.kind === "credit_note")!;
      const acc = sh.request.member_phone
        ? this.getMemberPointsAccount(sh.request.member_phone, nowMs)
        : null;
      return {
        status: 200,
        body: {
          credit_note_number: lastCn.number,
          credit_note_date: lastCn.date,
          invoice_number: sh.invoiceNumber,
          taxable_paise: lastCn.taxable_paise,
          cgst_paise: lastCn.cgst_paise,
          sgst_paise: lastCn.sgst_paise,
          igst_paise: lastCn.igst_paise,
          total_paise: lastCn.total_paise,
          document_url: lastCn.document_url,
          points_returned: sh.pointsUsed,
          points_taken_back: sh.pointsEarned,
          points_balance: acc?.balance ?? 0,
          refund_paise:
            sh.channel !== "website" || sh.request.payment_method === "cod"
              ? 0
              : Math.max(0, sh.totalPaise - sh.pointsValuePaise),
          repeated: true,
        },
      };
    }

    const marketCn = this.validateMarketCreditNote(
      sh.channel,
      req.channel_credit_note_number,
      req.channel_credit_note_date,
      nowMs,
    );
    if (!marketCn.ok) {
      return marketCn.res;
    }

    const resp = this.creditFullShipment(sh, req.condition, req.reason, nowMs, {
      cnNumber: marketCn.cnNumber,
      cnDate: marketCn.cnDate,
    });
    return { status: 200, body: resp };
  }

  private handlePointsBalance(
    req: InvexaPointsBalanceRequest,
    nowMs: number,
  ): { status: number; body: InvexaPointsBalanceResponse | InvexaErrorBody } {
    const acc = this.getMemberPointsAccount(req.phone, nowMs);
    if (!this.loyaltyEnabled) {
      return {
        status: 200,
        body: {
          points_on: false,
          member: true,
          balance: 0,
          point_value_paise: this.pointValuePaise,
          balance_value_paise: 0,
          min_points: this.minRedeemPoints,
          max_share_bps: this.maxShareBps,
          usable_points: 0,
          expiring: null,
          history: [],
        },
      };
    }
    const maxByOrderShare =
      req.goods_total_paise && req.goods_total_paise > 0
        ? Math.floor(((req.goods_total_paise * this.maxShareBps) / 10_000) / this.pointValuePaise)
        : acc.balance;
    const usable = acc.balance < this.minRedeemPoints ? 0 : Math.min(acc.balance, maxByOrderShare);
    return {
      status: 200,
      body: {
        points_on: true,
        member: true,
        balance: acc.balance,
        point_value_paise: this.pointValuePaise,
        balance_value_paise: acc.balance * this.pointValuePaise,
        min_points: this.minRedeemPoints,
        max_share_bps: this.maxShareBps,
        usable_points: usable,
        expiring: acc.balance >= 40 ? { points: 40, on: "2027-02-01" } : null,
        history: acc.history.slice(0, 10),
      },
    };
  }

  private handlePointsHold(
    req: InvexaPointsHoldRequest,
    nowMs: number,
  ): { status: number; body: InvexaPointsHoldResponse | InvexaErrorBody } {
    if (!this.loyaltyEnabled) {
      return this.err(403, "loyalty_disabled", "Loyalty points are disabled in Invexa One.");
    }
    const normPhone = req.phone.replace(/\D/g, "").slice(-10);
    const acc = this.getMemberPointsAccount(normPhone, nowMs);
    if (acc.blocked) {
      return this.err(403, "customer_blocked", "Customer points account is blocked.");
    }
    const pts = Math.floor(req.points);
    if (pts < this.minRedeemPoints) {
      return this.err(422, "below_min_redeem", `Minimum redeemable points is ${this.minRedeemPoints}.`);
    }
    const maxAllowed = Math.floor(
      ((req.goods_total_paise * this.maxShareBps) / 10_000) / this.pointValuePaise,
    );
    if (pts > maxAllowed) {
      return this.err(422, "redeem_cap", `Maximum usable points for this order is ${maxAllowed}.`);
    }

    const existing = this.pointsHolds.get(req.order_id);
    if (existing && !existing.released) {
      if (existing.confirmed) {
        return this.err(409, "points_released", "Hold already confirmed; release first before changing.");
      }
      // Return old hold before applying updated hold
      acc.balance += existing.remaining_points;
    }

    if (acc.balance < pts) {
      return this.err(409, "insufficient_points", `Balance (${acc.balance}) is less than requested (${pts}).`);
    }

    acc.balance -= pts;
    const heldUntilMs = nowMs + 30 * 60 * 1000; // 30-minute hold per Section 7
    const hold: PointsHold = {
      order_id: req.order_id,
      phone: normPhone,
      points: pts,
      remaining_points: pts,
      value_paise: pts * this.pointValuePaise,
      confirmed: false,
      held_until_ms: heldUntilMs,
      released: false,
    };
    this.pointsHolds.set(req.order_id, hold);

    return {
      status: 200,
      body: {
        order_id: req.order_id,
        points: pts,
        value_paise: hold.value_paise,
        confirmed: false,
        held_until: new Date(heldUntilMs).toISOString(),
        balance: acc.balance,
      },
    };
  }

  private handlePointsConfirm(
    req: InvexaPointsConfirmRequest,
    nowMs: number,
  ): { status: number; body: InvexaPointsConfirmResponse | InvexaErrorBody } {
    const hold = this.pointsHolds.get(req.order_id);
    if (!hold || hold.released) {
      return this.err(404, "points_not_held", `No active points hold for order ${req.order_id}.`);
    }
    hold.confirmed = true;
    hold.held_until_ms = nowMs + 60 * 24 * 60 * 60 * 1000; // Extended up to 60 days per Section 7
    return {
      status: 200,
      body: {
        order_id: hold.order_id,
        points: hold.points,
        value_paise: hold.value_paise,
        confirmed: true,
        held_until: new Date(hold.held_until_ms).toISOString(),
      },
    };
  }

  private handlePointsRelease(
    req: InvexaPointsReleaseRequest,
    nowMs: number,
  ): { status: number; body: InvexaPointsReleaseResponse | InvexaErrorBody } {
    const hold = this.pointsHolds.get(req.order_id);
    if (!hold) {
      return this.err(404, "points_not_held", `No points hold found for order ${req.order_id}.`);
    }
    const acc = this.getMemberPointsAccount(hold.phone, nowMs);
    const toReturn = hold.released ? 0 : hold.remaining_points;
    if (toReturn > 0) {
      acc.balance += toReturn;
      acc.history.unshift({
        at: new Date(nowMs).toISOString(),
        type: "return",
        points: toReturn,
        balance: acc.balance,
      });
    }
    hold.remaining_points = 0;
    hold.released = true;
    return {
      status: 200,
      body: {
        order_id: hold.order_id,
        points_returned: toReturn,
        balance: acc.balance,
      },
    };
  }
}
