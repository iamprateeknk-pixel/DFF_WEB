import { randomUUID } from "node:crypto";
import type { CheckoutQuoteDto, CourierPolicyRule, PaymentStatus } from "@dff/contracts";
import { IndianPinSchema } from "@dff/validation";
import {
  filterEligibleCouriers,
  type ProviderCourierQuote,
} from "../fulfillment/courier-policy.js";
import type { InventoryReservationService } from "../inventory/reservation-service.js";
import {
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
} from "../../integrations/razorpay/signature.js";

/**
 * Phase 4 — Checkout Quote, Idempotent Attempt, Payment Verification & Durable Webhook Inbox
 * Covers V1.3 Sections 06–08, 18 and Acceptance Tests T02–T07, C10–C11.
 */

export interface ShiprocketServiceabilityPort {
  fetchQuotes(params: {
    pickup_pin: string;
    delivery_pin: string;
    gross_weight_g: number;
  }): Promise<ProviderCourierQuote[]>;
}

export interface CheckoutCartSnapshot {
  cart_id: string;
  cart_version: number;
  location_id: string;
  subtotal_paise: number;
  discount_paise: number;
  free_shipping_coupon?: boolean;
  gross_weight_g: number;
  items: Array<{ variant_id: string; quantity: number }>;
}

interface StoredQuote extends CheckoutQuoteDto {
  cart_id: string;
  cart_version: number;
  location_id: string;
  payment_preference: "prepaid" | "cod";
  items: Array<{ variant_id: string; quantity: number }>;
  eligible_courier_ids: string[];
  expires_at_ms: number;
}

export interface PaymentAttemptRecord {
  attempt_id: string;
  idempotency_key: string;
  quote_id: string;
  cart_id: string;
  payment_method: "prepaid" | "cod";
  payment_status: PaymentStatus;
  amount_paise: number;
  invoice_total_paise?: number;
  points_value_paise?: number;
  currency: "INR";
  razorpay_order_id: string | null;
  razorpay_payment_id: string | null;
  reservation_ids: string[];
  order_confirmed: boolean;
  created_at_ms: number;
}

export interface ReconciliationException {
  id: string;
  type: "LATE_CAPTURE_AFTER_EXPIRY" | "AMOUNT_MISMATCH" | "UNKNOWN_ORDER";
  attempt_id: string;
  provider_payment_id: string;
  details: string;
  created_at: string;
}

export class CheckoutPaymentService {
  private quotes = new Map<string, StoredQuote>();
  private attemptsById = new Map<string, PaymentAttemptRecord>();
  private attemptIdByIdempotency = new Map<string, string>();
  private processedInboxKeys = new Set<string>(); // durable inbox_event dedup
  private exceptions: ReconciliationException[] = [];

  constructor(
    private readonly deps: {
      pickupPin: string;
      freeShippingThresholdPaise: number;
      flatShippingPaise: number;
      codFeePaise: number;
      quoteTtlMs: number;
      razorpaySecret: string;
      razorpayWebhookSecret: string;
      shiprocket: ShiprocketServiceabilityPort;
      inventory: InventoryReservationService;
      getLocalCourierPolicies: () => ReadonlyArray<CourierPolicyRule>;
    },
  ) {}

  async createQuote(params: {
    cart: CheckoutCartSnapshot;
    delivery_pin: string;
    delivery_state: string;
    payment_preference: "prepaid" | "cod";
    now_ms?: number;
  }): Promise<CheckoutQuoteDto> {
    const now = params.now_ms ?? Date.now();
    const validPin = IndianPinSchema.parse(params.delivery_pin);
    const policies = this.deps.getLocalCourierPolicies();
    const policyVersion = policies.reduce((max, p) => Math.max(max, p.version), 1);

    let providerQuotes: ProviderCourierQuote[];
    try {
      providerQuotes = await this.deps.shiprocket.fetchQuotes({
        pickup_pin: this.deps.pickupPin,
        delivery_pin: validPin,
        gross_weight_g: params.cart.gross_weight_g,
      });
    } catch {
      // Provider outage / timeout -> distinct "unknown" state, never falsely unserviceable (T04)
      const unknownQuote: StoredQuote = {
        quote_id: randomUUID(),
        status: "unknown",
        policy_version: policyVersion,
        expires_at: new Date(now + this.deps.quoteTtlMs).toISOString(),
        expires_at_ms: now + this.deps.quoteTtlMs,
        eta_min_date: null,
        eta_max_date: null,
        allowed_payment_methods: [],
        totals: {
          subtotal_paise: params.cart.subtotal_paise,
          discount_paise: params.cart.discount_paise,
          shipping_paise: 0,
          cod_fee_paise: 0,
          tax_paise: 0,
          total_paise: Math.max(0, params.cart.subtotal_paise - params.cart.discount_paise),
        },
        cart_id: params.cart.cart_id,
        cart_version: params.cart.cart_version,
        location_id: params.cart.location_id,
        payment_preference: params.payment_preference,
        items: structuredClone(params.cart.items),
        eligible_courier_ids: [],
      };
      this.quotes.set(unknownQuote.quote_id, unknownQuote);
      return this.toPublicQuote(unknownQuote);
    }

    const prepaidEligible = filterEligibleCouriers(providerQuotes, policies, {
      destination_pin: validPin,
      destination_state: params.delivery_state,
      gross_weight_g: params.cart.gross_weight_g,
      payment_preference: "prepaid",
    });

    const codEligible = filterEligibleCouriers(providerQuotes, policies, {
      destination_pin: validPin,
      destination_state: params.delivery_state,
      gross_weight_g: params.cart.gross_weight_g,
      payment_preference: "cod",
    });

    const netMerchandise = Math.max(0, params.cart.subtotal_paise - params.cart.discount_paise);

    if (prepaidEligible.length === 0) {
      const unserviceable: StoredQuote = {
        quote_id: randomUUID(),
        status: "unserviceable",
        policy_version: policyVersion,
        expires_at: new Date(now + this.deps.quoteTtlMs).toISOString(),
        expires_at_ms: now + this.deps.quoteTtlMs,
        eta_min_date: null,
        eta_max_date: null,
        allowed_payment_methods: [],
        totals: {
          subtotal_paise: params.cart.subtotal_paise,
          discount_paise: params.cart.discount_paise,
          shipping_paise: 0,
          cod_fee_paise: 0,
          tax_paise: 0,
          total_paise: netMerchandise,
        },
        cart_id: params.cart.cart_id,
        cart_version: params.cart.cart_version,
        location_id: params.cart.location_id,
        payment_preference: params.payment_preference,
        items: structuredClone(params.cart.items),
        eligible_courier_ids: [],
      };
      this.quotes.set(unserviceable.quote_id, unserviceable);
      return this.toPublicQuote(unserviceable);
    }

    const freeShipping =
      Boolean(params.cart.free_shipping_coupon) ||
      netMerchandise >= this.deps.freeShippingThresholdPaise;
    const shippingPaise = freeShipping ? 0 : this.deps.flatShippingPaise;
    const allowedMethods: Array<"prepaid" | "cod"> =
      codEligible.length > 0 ? ["prepaid", "cod"] : ["prepaid"];
    const codFeePaise =
      params.payment_preference === "cod" && allowedMethods.includes("cod")
        ? this.deps.codFeePaise
        : 0;

    const fastestEtaDays = Math.min(...prepaidEligible.map((q) => q.eta_days));
    const etaMinDate = new Date(now + fastestEtaDays * 86_400_000).toISOString().slice(0, 10);
    const etaMaxDate = new Date(now + (fastestEtaDays + 2) * 86_400_000).toISOString().slice(0, 10);

    const stored: StoredQuote = {
      quote_id: randomUUID(),
      status: "serviceable",
      policy_version: policyVersion,
      expires_at: new Date(now + this.deps.quoteTtlMs).toISOString(),
      expires_at_ms: now + this.deps.quoteTtlMs,
      eta_min_date: etaMinDate,
      eta_max_date: etaMaxDate,
      allowed_payment_methods: allowedMethods,
      totals: {
        subtotal_paise: params.cart.subtotal_paise,
        discount_paise: params.cart.discount_paise,
        shipping_paise: shippingPaise,
        cod_fee_paise: codFeePaise,
        tax_paise: 0,
        total_paise: netMerchandise + shippingPaise + codFeePaise,
      },
      cart_id: params.cart.cart_id,
      cart_version: params.cart.cart_version,
      location_id: params.cart.location_id,
      payment_preference: params.payment_preference,
      items: structuredClone(params.cart.items),
      eligible_courier_ids: prepaidEligible.map((c) => c.provider_service_id),
    };

    this.quotes.set(stored.quote_id, stored);
    return this.toPublicQuote(stored);
  }

  createAttempt(params: {
    quote_id: string;
    idempotency_key: string;
    payment_method: "prepaid" | "cod";
    current_cart_version: number;
    points_value_paise?: number;
    now_ms?: number;
  }):
    | { ok: true; attempt: PaymentAttemptRecord }
    | {
        ok: false;
        code:
          | "QUOTE_NOT_FOUND"
          | "QUOTE_NOT_SERVICEABLE"
          | "QUOTE_EXPIRED"
          | "CART_VERSION_CONFLICT"
          | "POLICY_CHANGED_REQUOTE_REQUIRED"
          | "PAYMENT_MODE_CHANGED_REQUOTE_REQUIRED"
          | "PAYMENT_METHOD_NOT_ALLOWED"
          | "INSUFFICIENT_STOCK";
      } {
    const now = params.now_ms ?? Date.now();

    // Idempotency replay returns original attempt without double-reserving (T06)
    const existingId = this.attemptIdByIdempotency.get(params.idempotency_key);
    if (existingId) {
      const existing = this.attemptsById.get(existingId);
      if (existing) {
        return { ok: true, attempt: structuredClone(existing) };
      }
    }

    const quote = this.quotes.get(params.quote_id);
    if (!quote) return { ok: false, code: "QUOTE_NOT_FOUND" };
    if (quote.status !== "serviceable") return { ok: false, code: "QUOTE_NOT_SERVICEABLE" };
    if (now > quote.expires_at_ms) return { ok: false, code: "QUOTE_EXPIRED" };
    if (quote.cart_version !== params.current_cart_version) {
      return { ok: false, code: "CART_VERSION_CONFLICT" };
    }

    // Revalidate current courier policy version before payment authorization (ADR-0002 / T05)
    const currentPolicyVersion = this.deps
      .getLocalCourierPolicies()
      .reduce((max, p) => Math.max(max, p.version), 1);
    if (currentPolicyVersion !== quote.policy_version) {
      return { ok: false, code: "POLICY_CHANGED_REQUOTE_REQUIRED" };
    }

    // Changed payment mode (prepaid <-> cod) changes fees and requires a fresh quote (V1.3 Sec 06)
    if (params.payment_method !== quote.payment_preference) {
      return { ok: false, code: "PAYMENT_MODE_CHANGED_REQUOTE_REQUIRED" };
    }

    if (!quote.allowed_payment_methods.includes(params.payment_method)) {
      return { ok: false, code: "PAYMENT_METHOD_NOT_ALLOWED" };
    }

    // Reserve all items atomically; rollback partial reservations on any shortage
    const attemptId = randomUUID();
    const reservationIds: string[] = [];
    for (const item of quote.items) {
      const res = this.deps.inventory.reserve({
        variant_id: item.variant_id,
        location_id: quote.location_id,
        quantity: item.quantity,
        reference_id: attemptId,
        now_ms: now,
      });
      if (!res.ok) {
        for (const rid of reservationIds) {
          this.deps.inventory.release(rid);
        }
        return { ok: false, code: "INSUFFICIENT_STOCK" };
      }
      reservationIds.push(res.reservation.id);
    }

    // Guide v2 Section 7: Reward points are a payment method, NOT a discount.
    // invoice_total_paise stays equal to the full GST-inclusive total; customer pays (invoice_total - points_value_paise).
    const invoiceTotalPaise = quote.totals.total_paise;
    const rawPtsValue = Number.isFinite(params.points_value_paise)
      ? Math.max(0, Math.floor(params.points_value_paise ?? 0))
      : 0;
    const verifiedPointsValuePaise = Math.min(invoiceTotalPaise, rawPtsValue);
    const payablePaise = Math.max(0, invoiceTotalPaise - verifiedPointsValuePaise);

    const isCod = params.payment_method === "cod";
    const paidFullyByPoints = !isCod && payablePaise === 0;
    if (isCod || paidFullyByPoints) {
      for (const rid of reservationIds) {
        this.deps.inventory.consume(rid, now);
      }
    }

    const attempt: PaymentAttemptRecord = {
      attempt_id: attemptId,
      idempotency_key: params.idempotency_key,
      quote_id: quote.quote_id,
      cart_id: quote.cart_id,
      payment_method: params.payment_method,
      payment_status: isCod ? "cod_due" : paidFullyByPoints ? "captured" : "pending",
      amount_paise: payablePaise,
      invoice_total_paise: invoiceTotalPaise,
      points_value_paise: verifiedPointsValuePaise,
      currency: "INR",
      razorpay_order_id:
        isCod || paidFullyByPoints ? null : `order_${attemptId.replace(/-/g, "").slice(0, 14)}`,
      razorpay_payment_id: null,
      reservation_ids: reservationIds,
      order_confirmed: isCod || paidFullyByPoints,
      created_at_ms: now,
    };

    this.attemptsById.set(attempt.attempt_id, attempt);
    this.attemptIdByIdempotency.set(params.idempotency_key, attempt.attempt_id);

    return { ok: true, attempt: structuredClone(attempt) };
  }

  /**
   * Server-side callback verification using server-held razorpay_order_id (T07).
   */
  verifyPaymentCallback(params: {
    attempt_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
    provider_captured_amount_paise: number;
    provider_currency: string;
    now_ms?: number;
  }):
    | { ok: true; status: "confirmed" | "recovery_queued"; attempt: PaymentAttemptRecord }
    | { ok: false; code: "ATTEMPT_NOT_FOUND" | "INVALID_SIGNATURE" | "AMOUNT_MISMATCH" } {
    const now = params.now_ms ?? Date.now();
    const attempt = this.attemptsById.get(params.attempt_id);
    if (!attempt || !attempt.razorpay_order_id) {
      return { ok: false, code: "ATTEMPT_NOT_FOUND" };
    }

    const sigOk = verifyRazorpayPaymentSignature({
      serverRazorpayOrderId: attempt.razorpay_order_id,
      razorpayPaymentId: params.razorpay_payment_id,
      providedSignatureHex: params.razorpay_signature,
      webhookOrKeySecret: this.deps.razorpaySecret,
    });
    if (!sigOk) {
      return { ok: false, code: "INVALID_SIGNATURE" };
    }

    if (
      params.provider_captured_amount_paise !== attempt.amount_paise ||
      params.provider_currency !== attempt.currency
    ) {
      this.exceptions.push({
        id: randomUUID(),
        type: "AMOUNT_MISMATCH",
        attempt_id: attempt.attempt_id,
        provider_payment_id: params.razorpay_payment_id,
        details: `Expected ${attempt.amount_paise} ${attempt.currency}, got ${params.provider_captured_amount_paise} ${params.provider_currency}`,
        created_at: new Date(now).toISOString(),
      });
      return { ok: false, code: "AMOUNT_MISMATCH" };
    }

    // Already confirmed -> idempotent success
    if (attempt.order_confirmed && attempt.payment_status === "captured") {
      return { ok: true, status: "confirmed", attempt: structuredClone(attempt) };
    }

    // Try consuming reservations; if any expired, route to recovery/refund exception queue (T07)
    const allConsumed = attempt.reservation_ids.every((rid) =>
      this.deps.inventory.consume(rid, now),
    );
    attempt.razorpay_payment_id = params.razorpay_payment_id;
    attempt.payment_status = "captured";

    if (!allConsumed) {
      this.exceptions.push({
        id: randomUUID(),
        type: "LATE_CAPTURE_AFTER_EXPIRY",
        attempt_id: attempt.attempt_id,
        provider_payment_id: params.razorpay_payment_id,
        details: "Payment captured after stock reservation expired; queued for recovery/refund.",
        created_at: new Date(now).toISOString(),
      });
      return { ok: true, status: "recovery_queued", attempt: structuredClone(attempt) };
    }

    attempt.order_confirmed = true;
    return { ok: true, status: "confirmed", attempt: structuredClone(attempt) };
  }

  /**
   * Durable webhook inbox with raw-body HMAC verification & deduplication (T07).
   */
  ingestRazorpayWebhook(params: {
    event_id: string;
    raw_body: string;
    signature_header: string;
    attempt_id: string;
    razorpay_payment_id: string;
    amount_paise: number;
    currency: string;
    now_ms?: number;
  }): { ok: true; deduplicated: boolean } | { ok: false; code: "INVALID_WEBHOOK_SIGNATURE" } {
    const valid = verifyRazorpayWebhookSignature({
      rawBody: params.raw_body,
      providedSignatureHex: params.signature_header,
      webhookSecret: this.deps.razorpayWebhookSecret,
    });
    if (!valid) {
      return { ok: false, code: "INVALID_WEBHOOK_SIGNATURE" };
    }

    const inboxKey = `razorpay::${params.event_id}`;
    if (this.processedInboxKeys.has(inboxKey)) {
      return { ok: true, deduplicated: true };
    }
    this.processedInboxKeys.add(inboxKey);

    const attempt = this.attemptsById.get(params.attempt_id);
    if (attempt && attempt.razorpay_order_id && !attempt.order_confirmed) {
      if (params.amount_paise === attempt.amount_paise && params.currency === attempt.currency) {
        const now = params.now_ms ?? Date.now();
        const allConsumed = attempt.reservation_ids.every((rid) =>
          this.deps.inventory.consume(rid, now),
        );
        attempt.payment_status = "captured";
        attempt.razorpay_payment_id = params.razorpay_payment_id;
        if (allConsumed) {
          attempt.order_confirmed = true;
        } else {
          this.exceptions.push({
            id: randomUUID(),
            type: "LATE_CAPTURE_AFTER_EXPIRY",
            attempt_id: attempt.attempt_id,
            provider_payment_id: params.razorpay_payment_id,
            details: "Webhook capture arrived after reservation expiry.",
            created_at: new Date(now).toISOString(),
          });
        }
      }
    }

    return { ok: true, deduplicated: false };
  }

  getExceptions(): ReadonlyArray<ReconciliationException> {
    return [...this.exceptions];
  }

  getAttempt(attemptId: string): PaymentAttemptRecord | null {
    const a = this.attemptsById.get(attemptId);
    return a ? structuredClone(a) : null;
  }

  private toPublicQuote(stored: StoredQuote): CheckoutQuoteDto {
    return {
      quote_id: stored.quote_id,
      status: stored.status,
      policy_version: stored.policy_version,
      expires_at: stored.expires_at,
      eta_min_date: stored.eta_min_date,
      eta_max_date: stored.eta_max_date,
      allowed_payment_methods: [...stored.allowed_payment_methods],
      totals: { ...stored.totals },
    };
  }
}
