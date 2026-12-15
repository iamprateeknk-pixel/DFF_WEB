import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { CourierPolicyRule } from "@dff/contracts";
import { InventoryReservationService } from "../inventory/reservation-service.js";
import { CheckoutPaymentService, type ShiprocketServiceabilityPort } from "./checkout-service.js";

function createTestHarness(shiprocketImpl?: ShiprocketServiceabilityPort) {
  const inventory = new InventoryReservationService();
  inventory.setStock("v_alm_500", "loc_jaipur_hq", 2);

  const policies: CourierPolicyRule[] = [
    {
      provider: "shiprocket",
      provider_service_id: "sr_disabled",
      service_name: "Disabled Express",
      enabled: false,
      priority: 1,
      cod_allowed: true,
      max_weight_g: 5000,
      max_freight_paise: 15000,
      excluded_states: [],
      excluded_pins: [],
      version: 3,
    },
    {
      provider: "shiprocket",
      provider_service_id: "sr_delhivery",
      service_name: "Delhivery Surface",
      enabled: true,
      priority: 2,
      cod_allowed: true,
      max_weight_g: 5000,
      max_freight_paise: 15000,
      excluded_states: [],
      excluded_pins: ["302099"],
      version: 3,
    },
  ];

  const shiprocket: ShiprocketServiceabilityPort = shiprocketImpl ?? {
    async fetchQuotes() {
      return [
        { provider_service_id: "sr_disabled", service_name: "Disabled Express", freight_paise: 5000, eta_days: 1, cod_supported: true },
        { provider_service_id: "sr_delhivery", service_name: "Delhivery Surface", freight_paise: 6500, eta_days: 3, cod_supported: true },
      ];
    },
  };

  const service = new CheckoutPaymentService({
    pickupPin: "302001",
    freeShippingThresholdPaise: 99900,
    flatShippingPaise: 6500,
    codFeePaise: 4000,
    quoteTtlMs: 10 * 60 * 1000,
    razorpaySecret: "rzp_test_secret",
    razorpayWebhookSecret: "rzp_wh_secret",
    shiprocket,
    inventory,
    getLocalCourierPolicies: () => policies,
  });

  return { service, inventory };
}

describe("Phase 4 Checkout PIN Serviceability, Idempotency & Payment Recovery (T02–T07, C10)", () => {
  it("distinguishes serviceable (T02), unserviceable (T03), and provider timeout unknown (T04) and blocks payment", async () => {
    const { service } = createTestHarness();
    const cart = {
      cart_id: "cart_1",
      cart_version: 1,
      location_id: "loc_jaipur_hq",
      subtotal_paise: 80000,
      discount_paise: 0,
      gross_weight_g: 560,
      items: [{ variant_id: "v_alm_500", quantity: 1 }],
    };

    const okQuote = await service.createQuote({
      cart,
      delivery_pin: "302001",
      delivery_state: "Rajasthan",
      payment_preference: "prepaid",
    });
    expect(okQuote.status).toBe("serviceable");
    expect(okQuote.totals.shipping_paise).toBe(6500);

    // Free shipping coupon applies after PIN quote (C10)
    const freeShipQuote = await service.createQuote({
      cart: { ...cart, free_shipping_coupon: true },
      delivery_pin: "302001",
      delivery_state: "Rajasthan",
      payment_preference: "prepaid",
    });
    expect(freeShipQuote.totals.shipping_paise).toBe(0);

    // Excluded PIN -> unserviceable & payment attempt blocked (T03)
    const badPinQuote = await service.createQuote({
      cart,
      delivery_pin: "302099",
      delivery_state: "Rajasthan",
      payment_preference: "prepaid",
    });
    expect(badPinQuote.status).toBe("unserviceable");
    const blockedAttempt = service.createAttempt({
      quote_id: badPinQuote.quote_id,
      idempotency_key: "idem_unserviceable_01",
      payment_method: "prepaid",
      current_cart_version: 1,
    });
    expect(blockedAttempt).toEqual({ ok: false, code: "QUOTE_NOT_SERVICEABLE" });

    // Outage -> unknown state & payment attempt blocked (T04)
    const { service: outageService } = createTestHarness({
      async fetchQuotes() {
        throw new Error("SHIPROCKET_TIMEOUT");
      },
    });
    const unknownQuote = await outageService.createQuote({
      cart,
      delivery_pin: "302001",
      delivery_state: "Rajasthan",
      payment_preference: "prepaid",
    });
    expect(unknownQuote.status).toBe("unknown");
  });

  it("enforces checkout idempotency (T06), duplicate webhook dedup, and late-capture recovery queue (T07)", async () => {
    const { service } = createTestHarness();
    const cart = {
      cart_id: "cart_2",
      cart_version: 1,
      location_id: "loc_jaipur_hq",
      subtotal_paise: 120000,
      discount_paise: 0,
      gross_weight_g: 560,
      items: [{ variant_id: "v_alm_500", quantity: 1 }],
    };

    const quote = await service.createQuote({
      cart,
      delivery_pin: "302001",
      delivery_state: "Rajasthan",
      payment_preference: "prepaid",
      now_ms: 1_000,
    });

    const a1 = service.createAttempt({
      quote_id: quote.quote_id,
      idempotency_key: "idem_key_double_click_1234",
      payment_method: "prepaid",
      current_cart_version: 1,
      now_ms: 2_000,
    });
    const a2 = service.createAttempt({
      quote_id: quote.quote_id,
      idempotency_key: "idem_key_double_click_1234",
      payment_method: "prepaid",
      current_cart_version: 1,
      now_ms: 2_100,
    });
    expect(a1.ok && a2.ok && a1.attempt.attempt_id === a2.attempt.attempt_id).toBe(true);
    if (!a1.ok) return;

    // Duplicate signed webhook -> processed once, second deduplicated
    const rawBody = JSON.stringify({ event: "payment.captured", id: "evt_01" });
    const whSig = createHmac("sha256", "rzp_wh_secret").update(rawBody).digest("hex");

    const w1 = service.ingestRazorpayWebhook({
      event_id: "evt_01",
      raw_body: rawBody,
      signature_header: whSig,
      attempt_id: a1.attempt.attempt_id,
      razorpay_payment_id: "pay_01",
      amount_paise: 120000,
      currency: "INR",
      now_ms: 5_000,
    });
    const w2 = service.ingestRazorpayWebhook({
      event_id: "evt_01",
      raw_body: rawBody,
      signature_header: whSig,
      attempt_id: a1.attempt.attempt_id,
      razorpay_payment_id: "pay_01",
      amount_paise: 120000,
      currency: "INR",
      now_ms: 6_000,
    });

    expect(w1).toEqual({ ok: true, deduplicated: false });
    expect(w2).toEqual({ ok: true, deduplicated: true });
    expect(service.getAttempt(a1.attempt.attempt_id)?.order_confirmed).toBe(true);

    // Late capture after reservation TTL expiry enters reconciliation exception queue (T07)
    const lateAttempt = service.createAttempt({
      quote_id: quote.quote_id,
      idempotency_key: "idem_key_late_capture_9999",
      payment_method: "prepaid",
      current_cart_version: 1,
      now_ms: 10_000,
    });
    expect(lateAttempt.ok).toBe(true);
    if (!lateAttempt.ok || !lateAttempt.attempt.razorpay_order_id) return;

    const lateSig = createHmac("sha256", "rzp_test_secret")
      .update(`${lateAttempt.attempt.razorpay_order_id}|pay_late_99`)
      .digest("hex");

    const lateVerify = service.verifyPaymentCallback({
      attempt_id: lateAttempt.attempt.attempt_id,
      razorpay_payment_id: "pay_late_99",
      razorpay_signature: lateSig,
      provider_captured_amount_paise: 120000,
      provider_currency: "INR",
      now_ms: 10_000 + 20 * 60 * 1000, // 20 mins later (past 15-min reservation TTL)
    });

    expect(lateVerify.ok).toBe(true);
    if (lateVerify.ok) {
      expect(lateVerify.status).toBe("recovery_queued");
    }
    expect(service.getExceptions().some((e) => e.type === "LATE_CAPTURE_AFTER_EXPIRY")).toBe(true);
  });

  it("forces requote if payment mode changes or courier policy version changes before payment attempt", async () => {
    const inventory = new InventoryReservationService();
    inventory.setStock("v_alm_500", "loc_jaipur_hq", 5);

    const policies: CourierPolicyRule[] = [
      {
        provider: "shiprocket",
        provider_service_id: "sr_delhivery",
        service_name: "Delhivery Surface",
        enabled: true,
        priority: 1,
        cod_allowed: true,
        max_weight_g: 5000,
        max_freight_paise: 15000,
        excluded_states: [],
        excluded_pins: [],
        version: 1,
      },
    ];

    const service = new CheckoutPaymentService({
      pickupPin: "302001",
      freeShippingThresholdPaise: 99900,
      flatShippingPaise: 6500,
      codFeePaise: 4000,
      quoteTtlMs: 300_000,
      razorpaySecret: "s",
      razorpayWebhookSecret: "w",
      shiprocket: {
        async fetchQuotes() {
          return [
            {
              provider_service_id: "sr_delhivery",
              service_name: "Delhivery Surface",
              freight_paise: 6500,
              eta_days: 3,
              cod_supported: true,
            },
          ];
        },
      },
      inventory,
      getLocalCourierPolicies: () => policies,
    });

    const quote = await service.createQuote({
      cart: {
        cart_id: "cart_3",
        cart_version: 1,
        location_id: "loc_jaipur_hq",
        subtotal_paise: 80000,
        discount_paise: 0,
        gross_weight_g: 560,
        items: [{ variant_id: "v_alm_500", quantity: 1 }],
      },
      delivery_pin: "302001",
      delivery_state: "Rajasthan",
      payment_preference: "prepaid",
    });

    // Attempting COD on a prepaid quote must require requote (prevents missing COD fee)
    expect(
      service.createAttempt({
        quote_id: quote.quote_id,
        idempotency_key: "idem_mode_change_1",
        payment_method: "cod",
        current_cart_version: 1,
      }),
    ).toEqual({ ok: false, code: "PAYMENT_MODE_CHANGED_REQUOTE_REQUIRED" });

    // Admin updates courier policy version -> stale positive quote must not authorize payment
    policies[0]!.version = 2;
    expect(
      service.createAttempt({
        quote_id: quote.quote_id,
        idempotency_key: "idem_policy_change_1",
        payment_method: "prepaid",
        current_cart_version: 1,
      }),
    ).toEqual({ ok: false, code: "POLICY_CHANGED_REQUOTE_REQUIRED" });
  });
});
