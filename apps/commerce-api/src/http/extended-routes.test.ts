import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import type { CourierPolicyRule } from "@dff/contracts";
import { CatalogueService } from "../modules/catalogue/catalogue-service.js";
import { InventoryReservationService } from "../modules/inventory/reservation-service.js";
import { PromotionEngine } from "../modules/promotion/promotion-engine.js";
import { CheckoutPaymentService } from "../modules/checkout/checkout-service.js";
import { BrandedTrackingService } from "../modules/fulfillment/tracking-service.js";
import { WarehouseFulfillmentService } from "../modules/fulfillment/warehouse-service.js";
import { CustomerOtpService } from "../modules/crm/otp-service.js";
import { NotificationAndSupportService } from "../modules/crm/notification-support-service.js";
import { CustomerAccountAndGrowthService } from "../modules/crm/account-growth-service.js";
import { WebsiteStudioService } from "../modules/cms/website-studio-service.js";
import { FinancialDocumentService } from "../modules/taxation/financial-document-service.js";
import { LoyaltyLedgerService } from "../modules/loyalty/loyalty-ledger-service.js";
import { OmnichannelErpBoundaryService } from "../modules/omnichannel/erp-sync-service.js";
import { DurableOutboxWorker } from "../modules/integration-hub/outbox-worker.js";
import { AuditTrailService } from "../modules/audit/audit-service.js";
import { createStaffPrincipalResolver, issueSignedStaffToken } from "../security/staff-auth.js";
import { createCommerceFacadeServer } from "./facade-server.js";

describe("Extended V1.3 Domain Services & Full-Surface REST Endpoints", () => {
  let server: Server;
  let baseUrl = "";
  const staffSecret = "test-staff-secret";
  const razorpaySecret = "test-rzp-secret";

  beforeAll(async () => {
    const catalogue = new CatalogueService(
      [{ id: "cat_almonds", slug: "almonds", name: "Almonds", parent_id: null, visible: true }],
      [
        {
          id: "prod_mamra",
          slug: "iranian-mamra-almonds",
          name: "Iranian Mamra Almonds",
          category_id: "cat_almonds",
          status: "published",
          aliases: ["badam"],
          description: "Graded Mamra almonds.",
          food_profile: {
            ingredients: "100% Mamra Almonds",
            allergens: "Tree Nuts",
            storage: "Cool dry place",
            shelf_life: "6 months",
            origin: "Iran",
            grade: "Bold",
            fssai_verified_date: "2026-11-15",
          },
          variants: [
            {
              id: "var_mamra_500",
              sku: "DFF-MAMRA-500G",
              barcode: null,
              label: "500 g",
              net_weight_g: 500,
              gross_weight_g: 560,
              mrp_paise: 185000,
              price_paise: 162500,
              hsn_code: "08021200",
              gst_rate_bps: 500,
              archived: false,
            },
          ],
        },
      ],
    );

    const inventory = new InventoryReservationService();
    inventory.setStock("var_mamra_500", "loc_jaipur_hq", 10);

    const courierPolicies: CourierPolicyRule[] = [
      {
        provider: "shiprocket",
        provider_service_id: "sr_delhivery",
        service_name: "Delhivery Surface",
        enabled: true,
        priority: 1,
        cod_allowed: true,
        max_weight_g: 10000,
        max_freight_paise: 15000,
        excluded_states: [],
        excluded_pins: ["302099"],
        version: 1,
      },
    ];

    const checkout = new CheckoutPaymentService({
      pickupPin: "302001",
      freeShippingThresholdPaise: 99900,
      flatShippingPaise: 6500,
      codFeePaise: 4000,
      quoteTtlMs: 600_000,
      razorpaySecret,
      razorpayWebhookSecret: "wh-secret",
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
      getLocalCourierPolicies: () => courierPolicies,
    });

    server = createCommerceFacadeServer({
      catalogue,
      checkout,
      tracking: new BrandedTrackingService("track-secret"),
      warehouse: new WarehouseFulfillmentService(),
      promotions: new PromotionEngine(),
      otp: new CustomerOtpService({ secret: "otp-secret", cooldownMs: 10 }),
      cms: new WebsiteStudioService(),
      inventory,
      finance: new FinancialDocumentService(),
      loyalty: new LoyaltyLedgerService(),
      support: new NotificationAndSupportService(),
      accounts: new CustomerAccountAndGrowthService({ sessionSecret: "cust-sess-secret" }),
      erpBoundary: new OmnichannelErpBoundaryService(),
      outbox: new DurableOutboxWorker(),
      audit: new AuditTrailService(),
      courierPolicies,
      razorpaySandboxSecret: razorpaySecret,
      allowSandboxOtpPreview: true,
      resolveStaffPrincipal: createStaffPrincipalResolver({
        secret: staffSecret,
        allowSandboxHeaders: true,
      }),
    });

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const port = (server.address() as AddressInfo).port;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("exposes ATP stock on /v1/products, serves merchant feed, and rejects unverified product reviews (Sec 02/05)", async () => {
    const prodRes = await fetch(`${baseUrl}/v1/products`);
    expect(prodRes.status).toBe(200);
    const prodBody = (await prodRes.json()) as {
      products: Array<{ variants: Array<{ available_qty?: number }> }>;
    };
    expect(prodBody.products[0]?.variants[0]?.available_qty).toBe(10);

    const feedRes = await fetch(`${baseUrl}/v1/merchant-feed.json`);
    expect(feedRes.status).toBe(200);
    const feed = (await feedRes.json()) as { items: Array<{ id: string; availability: string }> };
    expect(feed.items[0]?.id).toBe("DFF-MAMRA-500G");
    expect(feed.items[0]?.availability).toBe("in_stock");

    // Fabricated / unverified order review MUST fail with 422 ORDER_NOT_VERIFIED
    const fakeReview = await fetch(`${baseUrl}/v1/products/iranian-mamra-almonds/reviews`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        verified_order_id: "FAKE-ORDER-999",
        rating: 5,
        title: "Fake",
        comment: "Should be blocked",
      }),
    });
    expect(fakeReview.status).toBe(422);
    const fakeErr = (await fakeReview.json()) as { code: string };
    expect(fakeErr.code).toBe("ORDER_NOT_VERIFIED");
  });

  it("verifies OTP customer login, prevents identity linking collision (T10), merges cart, and completes prepaid Razorpay order + GST invoice", async () => {
    // Customer A logs in via mobile OTP
    const otpReqA = await fetch(`${baseUrl}/v1/auth/otp/request`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channel: "mobile", target: "9829011111" }),
    });
    const otpBodyA = (await otpReqA.json()) as { challenge_id: string; sandbox_otp_preview: string };
    expect(otpBodyA.sandbox_otp_preview).toMatch(/^\d{6}$/);

    const verifyA = await fetch(`${baseUrl}/v1/auth/otp/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        challenge_id: otpBodyA.challenge_id,
        otp: otpBodyA.sandbox_otp_preview,
      }),
    });
    expect(verifyA.status).toBe(200);
    const authA = (await verifyA.json()) as {
      customer_session_token: string;
      customer: { customer_id: string };
    };
    expect(authA.customer_session_token.length).toBeGreaterThan(20);

    // Customer B logs in via email OTP
    const otpReqB = await fetch(`${baseUrl}/v1/auth/otp/request`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channel: "email", target: "buyerB@example.com" }),
    });
    const otpBodyB = (await otpReqB.json()) as { challenge_id: string; sandbox_otp_preview: string };
    const verifyB = await fetch(`${baseUrl}/v1/auth/otp/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        challenge_id: otpBodyB.challenge_id,
        otp: otpBodyB.sandbox_otp_preview,
      }),
    });
    const authB = (await verifyB.json()) as { customer_session_token: string };

    // Customer A tries to link buyerB@example.com -> MUST reject with 409 IDENTITY_COLLISION_REAUTH_REQUIRED (T10)
    await new Promise((r) => setTimeout(r, 15));
    const linkCollisionOtp = await fetch(`${baseUrl}/v1/auth/otp/request`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channel: "email", target: "buyerB@example.com" }),
    });
    const linkCollisionBody = (await linkCollisionOtp.json()) as {
      challenge_id: string;
      sandbox_otp_preview: string;
    };
    const collisionRes = await fetch(`${baseUrl}/v1/account/link-identity`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-dff-customer-session": authA.customer_session_token,
      },
      body: JSON.stringify({
        challenge_id: linkCollisionBody.challenge_id,
        otp: linkCollisionBody.sandbox_otp_preview,
      }),
    });
    expect(collisionRes.status).toBe(409);

    // Guest cart created and merged into Customer A
    const guestCartRes = await fetch(`${baseUrl}/v1/carts`, {
      method: "POST",
      headers: { "x-dff-cart-owner": "anon_guest_42" },
    });
    const { cart: guestCart } = (await guestCartRes.json()) as { cart: { id: string } };
    const mergeRes = await fetch(`${baseUrl}/v1/carts/${guestCart.id}/merge`, {
      method: "POST",
      headers: { "x-dff-customer-session": authA.customer_session_token },
    });
    expect(mergeRes.status).toBe(200);

    // Full Prepaid Razorpay Checkout -> Quote -> Attempt -> Sandbox Sign -> Verify -> Invoice + Loyalty + Review!
    const quoteRes = await fetch(`${baseUrl}/v1/checkout/quote`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        delivery_pin: "302001",
        delivery_state: "Rajasthan",
        payment_preference: "prepaid",
        cart: {
          cart_id: guestCart.id,
          cart_version: 2,
          location_id: "loc_jaipur_hq",
          subtotal_paise: 162500,
          discount_paise: 0,
          gross_weight_g: 560,
          items: [{ variant_id: "var_mamra_500", quantity: 1 }],
        },
      }),
    });
    const quote = (await quoteRes.json()) as { quote_id: string; status: string };
    expect(quote.status).toBe("serviceable");

    const attemptRes = await fetch(`${baseUrl}/v1/checkout/attempt`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-dff-cart-owner": authA.customer.customer_id,
      },
      body: JSON.stringify({
        quote_id: quote.quote_id,
        idempotency_key: "idem_prepaid_e2e_1",
        payment_method: "prepaid",
        current_cart_version: 2,
        city_state: "Jaipur, Rajasthan",
      }),
    });
    expect(attemptRes.status).toBe(201);
    const { attempt } = (await attemptRes.json()) as { attempt: { attempt_id: string } };

    const signRes = await fetch(`${baseUrl}/v1/payments/sandbox-sign`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ attempt_id: attempt.attempt_id }),
    });
    const signed = (await signRes.json()) as {
      razorpay_payment_id: string;
      razorpay_signature: string;
      amount_paise: number;
    };

    const verifyPayRes = await fetch(`${baseUrl}/v1/payments/verify`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-dff-cart-owner": authA.customer.customer_id,
      },
      body: JSON.stringify({
        attempt_id: attempt.attempt_id,
        razorpay_payment_id: signed.razorpay_payment_id,
        razorpay_signature: signed.razorpay_signature,
        provider_captured_amount_paise: signed.amount_paise,
        provider_currency: "INR",
      }),
    });
    expect(verifyPayRes.status).toBe(200);
    const verifiedOrder = (await verifyPayRes.json()) as {
      status: string;
      order: { order_id: string; tracking_token: string };
    };
    expect(verifiedOrder.status).toBe("confirmed");

    // Cross-customer IDOR on GST invoice MUST be denied with 403
    const idorInv = await fetch(`${baseUrl}/v1/orders/${verifiedOrder.order.order_id}/invoice`, {
      headers: { "x-dff-customer-session": authB.customer_session_token },
    });
    expect(idorInv.status).toBe(403);

    // Owner Customer A can fetch GST invoice, loyalty points, and submit purchase-linked review
    const ownerInv = await fetch(`${baseUrl}/v1/orders/${verifiedOrder.order.order_id}/invoice`, {
      headers: { "x-dff-customer-session": authA.customer_session_token },
    });
    expect(ownerInv.status).toBe(200);

    const profileRes = await fetch(`${baseUrl}/v1/account/profile`, {
      headers: { "x-dff-customer-session": authA.customer_session_token },
    });
    const profileBody = (await profileRes.json()) as {
      loyalty: { balance_points: number };
      orders: Array<{ order_id: string }>;
    };
    expect(profileBody.loyalty.balance_points).toBe(16);
    expect(profileBody.orders[0]?.order_id).toBe(verifiedOrder.order.order_id);

    const realReview = await fetch(`${baseUrl}/v1/products/iranian-mamra-almonds/reviews`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        verified_order_id: verifiedOrder.order.order_id,
        customer_display_name: "Verified Shopper A",
        rating: 5,
        title: "Fresh harvest",
        comment: "Exact weight and crisp kernels.",
      }),
    });
    expect(realReview.status).toBe(201);
  });

  it("enforces staff RBAC + MFA, maker-checker promotion approval, warehouse pick->handover->tracking sync, and append-only audit trail", async () => {
    // 1. Owner without MFA MUST be denied 403
    const noMfaRes = await fetch(`${baseUrl}/v1/admin/overview`, {
      headers: { "x-dff-staff-role": "owner", "x-dff-staff-mfa": "false" },
    });
    expect(noMfaRes.status).toBe(403);

    // 2. Marketing staff can draft C03 promotion, but cannot directly activate (maker-checker 403)
    const activeDeny = await fetch(`${baseUrl}/v1/admin/promotions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-dff-staff-role": "marketing_staff",
      },
      body: JSON.stringify({
        code: "DIWALI200",
        type: "fixed",
        value: 20000,
        status: "active",
      }),
    });
    expect(activeDeny.status).toBe(403);

    const draftOk = await fetch(`${baseUrl}/v1/admin/promotions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-dff-staff-role": "marketing_staff",
      },
      body: JSON.stringify({
        code: "DIWALI200",
        type: "fixed",
        value: 20000,
        min_spend_paise: 150000,
        status: "draft",
        creative: {
          mode: "with-image",
          headline: "Diwali Heritage Offer",
          terms: "Min ₹1,500",
          focal_point_x: 45,
          focal_point_y: 55,
          crop_mobile: "4:3",
        },
      }),
    });
    expect(draftOk.status).toBe(201);

    // 3. Signed Owner Token approves promotion, creates new Category & SKU, runs warehouse -> handover, and verifies audit log
    const ownerToken = issueSignedStaffToken(
      {
        id: "owner_signed_1",
        realm: "staff",
        roles: ["owner"],
        allowedLocationIds: "*",
        mfaVerified: true,
      },
      staffSecret,
    );
    const ownerHeaders = {
      "Content-Type": "application/json",
      "x-dff-staff-token": ownerToken,
    };

    const pubPromo = await fetch(`${baseUrl}/v1/admin/promotions/DIWALI200/publish`, {
      method: "POST",
      headers: ownerHeaders,
    });
    expect(pubPromo.status).toBe(200);

    const newCat = await fetch(`${baseUrl}/v1/admin/categories`, {
      method: "POST",
      headers: ownerHeaders,
      body: JSON.stringify({ slug: "pistachios", name: "Pistachios" }),
    });
    expect(newCat.status).toBe(201);
    const { category } = (await newCat.json()) as { category: { id: string } };

    const newProd = await fetch(`${baseUrl}/v1/admin/products`, {
      method: "POST",
      headers: ownerHeaders,
      body: JSON.stringify({
        slug: "iranian-roasted-pistachios",
        name: "Iranian Roasted Pistachios",
        category_id: category.id,
        sku: "DFF-PISTA-250G",
        aliases: "pista, पिस्ता",
        net_weight_g: 250,
        gross_weight_g: 295,
        mrp_paise: 52000,
        price_paise: 46500,
        initial_stock: 30,
      }),
    });
    expect(newProd.status).toBe(201);

    // Search immediately finds the newly published SKU by Hindi/Hinglish alias "pista" (Sec 05 Acceptance Gate!)
    const searchRes = await fetch(`${baseUrl}/v1/search?q=pista`);
    const searchBody = (await searchRes.json()) as { products: Array<{ slug: string }> };
    expect(searchBody.products[0]?.slug).toBe("iranian-roasted-pistachios");

    // Warehouse Pick -> Pack -> QC -> Assign Eligible AWB -> Confirm Carrier Handover
    const fListRes = await fetch(`${baseUrl}/v1/admin/fulfillments`, { headers: ownerHeaders });
    const fList = (await fListRes.json()) as {
      fulfillments: Array<{ fulfillment_id: string; expected_sku: string }>;
    };
    const task = fList.fulfillments[0]!;

    expect(
      (
        await fetch(`${baseUrl}/v1/admin/fulfillments/${task.fulfillment_id}/pick`, {
          method: "POST",
          headers: ownerHeaders,
          body: JSON.stringify({
            scanned_sku: task.expected_sku,
            lot_id: "LOT-99",
            lot_expiry_iso: "2027-09-01",
          }),
        })
      ).status,
    ).toBe(200);

    expect(
      (
        await fetch(`${baseUrl}/v1/admin/fulfillments/${task.fulfillment_id}/pack`, {
          method: "POST",
          headers: ownerHeaders,
          body: JSON.stringify({ scanned_sku: task.expected_sku, gross_weight_g: 562 }),
        })
      ).status,
    ).toBe(200);

    expect(
      (
        await fetch(`${baseUrl}/v1/admin/fulfillments/${task.fulfillment_id}/qc`, {
          method: "POST",
          headers: ownerHeaders,
          body: JSON.stringify({}),
        })
      ).status,
    ).toBe(200);

    expect(
      (
        await fetch(`${baseUrl}/v1/admin/parcels/${task.fulfillment_id}/assign`, {
          method: "POST",
          headers: ownerHeaders,
          body: JSON.stringify({ courier_service_id: "sr_delhivery", awb_number: "DLV-E2E-771" }),
        })
      ).status,
    ).toBe(200);

    const handoverRes = await fetch(
      `${baseUrl}/v1/admin/fulfillments/${task.fulfillment_id}/handover`,
      {
        method: "POST",
        headers: ownerHeaders,
        body: JSON.stringify({}),
      },
    );
    expect(handoverRes.status).toBe(200);

    // Finance quotation + delivery challan + settlement reconciliation
    expect(
      (
        await fetch(`${baseUrl}/v1/admin/finance/quotations`, {
          method: "POST",
          headers: ownerHeaders,
          body: JSON.stringify({
            customer_or_company: "Rajputana Hospitality Ltd.",
            contact_email: "gifting@rajputana.in",
            quantity: 50,
          }),
        })
      ).status,
    ).toBe(201);

    expect(
      (
        await fetch(`${baseUrl}/v1/admin/finance/challans`, {
          method: "POST",
          headers: ownerHeaders,
          body: JSON.stringify({ movement_type: "branch_transfer", quantity: 12 }),
        })
      ).status,
    ).toBe(201);

    // Audit trail recorded all mutations
    const auditRes = await fetch(`${baseUrl}/v1/admin/audit-events`, { headers: ownerHeaders });
    expect(auditRes.status).toBe(200);
    const auditBody = (await auditRes.json()) as { events: Array<{ action: string }> };
    expect(auditBody.events.length).toBeGreaterThanOrEqual(6);
    expect(auditBody.events.some((e) => e.action === "fulfillment.handover")).toBe(true);
  });
});
