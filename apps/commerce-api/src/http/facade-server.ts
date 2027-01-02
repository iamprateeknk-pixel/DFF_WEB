import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { randomUUID } from "node:crypto";
import type { ApiErrorEnvelope, CourierPolicyRule, ParcelStatus } from "@dff/contracts";
import { hasPermission, type StaffPrincipal } from "@dff/auth";
import { CourierPolicyPatchSchema, IndianPinSchema } from "@dff/validation";
import type { CatalogueService } from "../modules/catalogue/catalogue-service.js";
import { runCatalogueCsvImport } from "../modules/catalogue/csv-import.js";
import type { CheckoutPaymentService } from "../modules/checkout/checkout-service.js";
import type { BrandedTrackingService } from "../modules/fulfillment/tracking-service.js";
import type { WarehouseFulfillmentService } from "../modules/fulfillment/warehouse-service.js";
import type { PromotionEngine } from "../modules/promotion/promotion-engine.js";
import type { CustomerOtpService } from "../modules/crm/otp-service.js";
import type { CmsBlock, WebsiteStudioService } from "../modules/cms/website-studio-service.js";
import {
  verifyShiprocketWebhookToken,
  type IntegrationHubRegistry,
} from "../integrations/adapters.js";
import { SlidingWindowRateLimiter } from "../security/rate-limiter.js";
import { handleExtendedCommerceRoutes } from "./extended-routes.js";

/**
 * Complete Hardened /v1/* HTTP REST Facade (V1.3 Sections 17, 19, 20 & Annex 04)
 * - Strict CORS allowlist (never wildcard on credentialed/private routes)
 * - 256 KB max body size guard (413) & malformed JSON guard (400)
 * - Security headers & strict Cache-Control on private/transactional routes
 * - Owner-scoped carts & orders (prevents IDOR 403), optimistic concurrency (409)
 * - Rate limiting on OTP & coupon guessing (429)
 * - Staff RBAC + MFA checks on /v1/admin/* endpoints (403)
 */

const MAX_BODY_BYTES = 256 * 1024;

export interface ServerCartLine {
  variant_id: string;
  sku: string;
  product_name: string;
  unit_price_paise: number;
  gross_weight_g: number;
  quantity: number;
}

export interface ServerCartRecord {
  id: string;
  owner_id: string;
  version: number;
  lines: ServerCartLine[];
  coupon_code: string | null;
  subtotal_paise: number;
  discount_paise: number;
  total_paise: number;
  gross_weight_g: number;
}

export interface ConfirmedOrderRecord {
  order_id: string;
  owner_id: string;
  attempt_id: string;
  payment_method: "prepaid" | "cod";
  payment_status: string;
  razorpay_payment_id?: string | null;
  amount_paise: number;
  invoice_total_paise?: number;
  points_value_paise?: number;
  tracking_token: string;
  channel?: string;
  channel_order_id?: string | null;
  issued_by?: "website" | "invexa";
  member_phone?: string | null;
  points_used?: number;
  customer_name?: string;
  customer_phone?: string;
  customer_email?: string | null;
  delivery_line1?: string;
  delivery_city?: string;
  delivery_state?: string;
  delivery_pincode?: string;
  buyer_gstin?: string | null;
  created_at: string;
}

export interface FacadeDeps {
  catalogue: CatalogueService;
  checkout: CheckoutPaymentService;
  tracking: BrandedTrackingService;
  warehouse?: WarehouseFulfillmentService;
  promotions?: PromotionEngine;
  otp?: CustomerOtpService;
  cms?: WebsiteStudioService;
  integrationHub?: IntegrationHubRegistry;
  inventory?: import("../modules/inventory/reservation-service.js").InventoryReservationService;
  finance?: import("../modules/taxation/financial-document-service.js").FinancialDocumentService;
  loyalty?: import("../modules/loyalty/loyalty-ledger-service.js").LoyaltyLedgerService;
  support?: import("../modules/crm/notification-support-service.js").NotificationAndSupportService;
  accounts?: import("../modules/crm/account-growth-service.js").CustomerAccountAndGrowthService;
  erpBoundary?: import("../modules/omnichannel/erp-sync-service.js").OmnichannelErpBoundaryService;
  growthAnalytics?: import("../modules/omnichannel/growth-analytics-service.js").GrowthAnalyticsService;
  outbox?: import("../modules/integration-hub/outbox-worker.js").DurableOutboxWorker;
  audit?: import("../modules/audit/audit-service.js").AuditTrailService;
  pgRepository?: import("../db/pg-repository.js").DffPostgresRepository;
  courierOrchestrator?: import("../integrations/couriers/multi-courier-orchestrator.js").MultiCourierOrchestrator;
  marketplaceHub?: import("../modules/marketplace/marketplace-hub-service.js").MarketplaceHubService;
  invexaBilling?: import("../integrations/invexa/invexa-billing-service.js").InvexaBillingService;
  courierPolicies?: CourierPolicyRule[];
  shiprocketWebhookToken?: string;
  razorpaySandboxSecret?: string;
  allowSandboxOtpPreview?: boolean;
  allowedCorsOrigins?: string[];
  isReady?: () => boolean;
  resolveStaffPrincipal?: (req: IncomingMessage) => StaffPrincipal | null;
}

class HttpRequestError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly retryable: boolean = false,
  ) {
    super(message);
  }
}

function buildSecurityHeaders(
  req: IncomingMessage,
  allowedOrigins: ReadonlyArray<string>,
  cacheControl: string,
): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": cacheControl,
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
  };
  const origin = req.headers.origin;
  const normalizedOrigin = origin ? origin.trim().replace(/\/+$/, "") : "";
  const isAllowedOrigin =
    Boolean(normalizedOrigin) &&
    allowedOrigins.some((o) => o.trim().replace(/\/+$/, "") === normalizedOrigin);
  if (origin && isAllowedOrigin) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Vary"] = "Origin";
    headers["Access-Control-Allow-Credentials"] = "true";
    headers["Access-Control-Allow-Methods"] = "GET,POST,PATCH,DELETE,OPTIONS";
    headers["Access-Control-Allow-Headers"] =
      "Content-Type,x-dff-cart-owner,x-dff-customer-session,x-dff-staff-token,x-dff-staff-role,x-dff-staff-mfa,x-dff-staff-id,x-dff-staff-locations,x-razorpay-signature,x-api-key";
    if (req.headers["access-control-request-private-network"] === "true") {
      headers["Access-Control-Allow-Private-Network"] = "true";
    }
  }
  return headers;
}

function sendJson(
  req: IncomingMessage,
  res: ServerResponse,
  allowedOrigins: ReadonlyArray<string>,
  statusCode: number,
  body: unknown,
  cacheControl: string = "private, no-store",
): void {
  res.writeHead(statusCode, buildSecurityHeaders(req, allowedOrigins, cacheControl));
  res.end(JSON.stringify(body));
}

function sendError(
  req: IncomingMessage,
  res: ServerResponse,
  allowedOrigins: ReadonlyArray<string>,
  statusCode: number,
  code: string,
  message: string,
  retryable: boolean,
): void {
  const envelope: ApiErrorEnvelope = {
    code,
    message,
    request_id: randomUUID(),
    retryable,
  };
  sendJson(req, res, allowedOrigins, statusCode, envelope, "private, no-store");
}

async function readRawBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > MAX_BODY_BYTES) {
      throw new HttpRequestError(413, "PAYLOAD_TOO_LARGE", "Request body exceeds 256 KB limit.");
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const raw = await readRawBody(req);
  if (!raw.trim()) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new HttpRequestError(400, "INVALID_JSON", "Request body must be a JSON object.");
    }
    return parsed as Record<string, unknown>;
  } catch (err) {
    if (err instanceof HttpRequestError) throw err;
    throw new HttpRequestError(400, "INVALID_JSON", "Malformed JSON request body.");
  }
}

function recalculateCart(cart: ServerCartRecord, promotions?: PromotionEngine): ServerCartRecord {
  cart.subtotal_paise = cart.lines.reduce((s, l) => s + l.unit_price_paise * l.quantity, 0);
  cart.gross_weight_g = cart.lines.reduce((s, l) => s + l.gross_weight_g * l.quantity, 0);
  cart.discount_paise = 0;

  if (cart.coupon_code && promotions) {
    const evalRes = promotions.evaluate({
      code: cart.coupon_code,
      customer_id: cart.owner_id,
      lines: cart.lines.map((l) => ({
        line_id: l.variant_id,
        eligible_subtotal_paise: l.unit_price_paise * l.quantity,
      })),
    });
    if (evalRes.ok) {
      cart.discount_paise = evalRes.discount_paise;
    } else {
      cart.coupon_code = null;
    }
  }

  cart.total_paise = Math.max(0, cart.subtotal_paise - cart.discount_paise);
  return cart;
}

export function createCommerceFacadeServer(deps: FacadeDeps): Server {
  const carts = new Map<string, ServerCartRecord>();
  const orders = new Map<string, ConfirmedOrderRecord>();
  const otpRateLimiter = new SlidingWindowRateLimiter(5, 60_000);
  const couponRateLimiter = new SlidingWindowRateLimiter(10, 60_000);
  const allowedOrigins = deps.allowedCorsOrigins ?? [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
  ];

  const getAvailQty = deps.inventory
    ? (variantId: string) => deps.inventory!.getAvailableToPromise(variantId, "loc_jaipur_hq")
    : undefined;

  const createOrderFromConfirmedAttempt = (params: {
    ownerId: string;
    attemptId: string;
    paymentMethod: "prepaid" | "cod";
    paymentStatus: string;
    amountPaise: number;
    invoiceTotalPaise?: number;
    pointsValuePaise?: number;
    razorpayPaymentId?: string | null;
    cityState?: string;
    memberPhone?: string | null;
    pointsUsed?: number;
    pointsHoldOrderId?: string | null;
    customerName?: string;
    customerPhone?: string;
    customerEmail?: string | null;
    deliveryLine1?: string;
    deliveryCity?: string;
    deliveryState?: string;
    deliveryPincode?: string;
    buyerGstin?: string | null;
  }): ConfirmedOrderRecord => {
    const existing = [...orders.values()].find((o) => o.attempt_id === params.attemptId);
    if (existing) return existing;

    const invexaActive = Boolean(deps.invexaBilling?.isBillingEnabled());
    const orderId =
      params.pointsHoldOrderId?.trim() ||
      `DFF-${new Date().getUTCFullYear()}-${randomUUID().slice(0, 6).toUpperCase()}`;
    const parcelId = `PCL-${orderId}`;
    deps.tracking.registerParcel({
      parcel_id: parcelId,
      order_id: orderId,
      carrier_name: "Pending Dispatch (Enabled DFF Policy)",
      awb_number: "PENDING",
      recipient_city_state: params.cityState ?? "India",
    });
    const trackingToken = deps.tracking.createGuestToken(
      orderId,
      Date.now() + 30 * 24 * 60 * 60 * 1000,
    );

    if (invexaActive) {
      // Section 3: Stop making local GST invoices at order confirmation when Invexa One bills at ship time.
      // Section 7: Confirm any held Invexa reward points (keeps hold up to 60 days until parcel ships).
      if ((params.pointsUsed ?? 0) > 0 && deps.invexaBilling) {
        void deps.invexaBilling.confirmPoints(orderId);
      }
      if (deps.finance && params.paymentMethod === "cod") {
        deps.finance.setCodOrderDue(orderId);
      }
    } else if (deps.finance) {
      const issuedInv = deps.finance.issueGstInvoice({
        order_id: orderId,
        fiscal_year: "FY26-27",
        seller_state_code: "08",
        buyer_state_code: (params.cityState ?? "").toLowerCase().includes("rajasthan") ? "08" : "27",
        lines: [
          {
            sku: "DFF-VERIFIED-ORDER",
            hsn_code: "08021200",
            quantity: 1,
            unit_price_paise: params.amountPaise,
            discount_paise: 0,
            gst_rate_bps: 500,
            price_includes_tax: true,
          },
        ],
      });
      deps.invexaBilling?.markLegacyWebsiteOrder(orderId);
      if (deps.pgRepository) {
        const seqMatch = /\/(\d+)$/.exec(issuedInv.invoice_number);
        void deps.pgRepository
          .insertInvoiceSnapshot({
            id: issuedInv.id,
            order_id: issuedInv.order_id,
            fiscal_year: issuedInv.fiscal_year,
            sequence_number: seqMatch ? Number(seqMatch[1]) : 1,
            invoice_number: issuedInv.invoice_number,
            grand_total_paise: issuedInv.snapshot.grand_total_paise,
            snapshot: issuedInv.snapshot,
            issued_at: issuedInv.issued_at,
          })
          .catch(() => undefined);
      }
      if (params.paymentMethod === "cod") {
        deps.finance.setCodOrderDue(orderId);
      }
    }

    if (deps.warehouse) {
      deps.warehouse.createTask({
        order_id: orderId,
        location_id: "loc_jaipur_hq",
        expected_sku: "DFF-MAMRA-500G",
        expected_qty: 1,
      });
    }

    // Section 7: Keep local dff_loyalty_ledger switched off when Invexa One owns unified reward points!
    if (!invexaActive && deps.loyalty && params.ownerId && params.ownerId !== "guest") {
      const earnedPts = Math.max(1, Math.floor(params.amountPaise / 10000));
      const appended = deps.loyalty.append({
        customer_id: params.ownerId,
        type: "earn",
        points: earnedPts,
        reference_key: `earn:${orderId}`,
      });
      if (appended.ok && !appended.deduplicated && deps.pgRepository) {
        void deps.pgRepository
          .insertLoyaltyEntry({
            id: appended.entry.id,
            customer_id: appended.entry.customer_id,
            entry_type: appended.entry.type,
            delta_points: appended.entry.delta_points,
            reference_key: appended.entry.reference_key,
            created_at: appended.entry.created_at,
          })
          .catch(() => undefined);
      }
    }

    if (deps.erpBoundary) {
      deps.erpBoundary.recordVerifiedPurchase({
        order_id: orderId,
        gross_paise: params.amountPaise,
        discount_paise: 0,
      });
    }

    if (deps.growthAnalytics) {
      const exclTax = Math.round(params.amountPaise / 1.05);
      deps.growthAnalytics.recordOrderProfit({
        order_id: orderId,
        gross_merchandise_excl_tax_paise: exclTax,
        discount_paise: 0,
        cogs_paise: Math.round(exclTax * 0.58),
        packaging_paise: 3500,
        freight_paise: 6500,
        gateway_fee_paise: params.paymentMethod === "prepaid" ? Math.round(params.amountPaise * 0.02) : 0,
        ad_cost_paise: 0,
      });
    }

    if (deps.outbox) {
      const ev = deps.outbox.enqueue({
        event_type: "order.confirmed",
        correlation_id: orderId,
        payload: { order_id: orderId, payment_method: params.paymentMethod, amount_paise: params.amountPaise },
      });
      if (deps.pgRepository) {
        void deps.pgRepository
          .insertOutboxEvent({
            id: ev.id,
            event_type: ev.event_type,
            correlation_id: ev.correlation_id,
            payload: ev.payload,
          })
          .catch(() => undefined);
      }
    }

    const record: ConfirmedOrderRecord = {
      order_id: orderId,
      owner_id: params.ownerId,
      attempt_id: params.attemptId,
      payment_method: params.paymentMethod,
      payment_status: params.paymentStatus,
      razorpay_payment_id: params.razorpayPaymentId ?? null,
      amount_paise: params.amountPaise,
      invoice_total_paise: params.invoiceTotalPaise ?? params.amountPaise,
      points_value_paise: params.pointsValuePaise ?? 0,
      tracking_token: trackingToken,
      channel: "website",
      channel_order_id: null,
      issued_by: invexaActive ? "invexa" : "website",
      member_phone: params.memberPhone ?? null,
      points_used: params.pointsUsed ?? 0,
      customer_name: params.customerName ?? "DFF Customer",
      customer_phone: params.customerPhone ?? params.memberPhone ?? "9829012345",
      customer_email: params.customerEmail ?? null,
      delivery_line1: params.deliveryLine1 ?? "MI Road, Jaipur",
      delivery_city: params.deliveryCity ?? "Jaipur",
      delivery_state: params.deliveryState ?? "Rajasthan",
      delivery_pincode: params.deliveryPincode ?? "302001",
      buyer_gstin: params.buyerGstin ?? null,
      created_at: new Date().toISOString(),
    };
    orders.set(orderId, record);
    return record;
  };

  return createServer(async (req, res) => {
    const json = (status: number, body: unknown, cache?: string) =>
      sendJson(req, res, allowedOrigins, status, body, cache);
    const err = (status: number, code: string, msg: string, retryable: boolean) =>
      sendError(req, res, allowedOrigins, status, code, msg, retryable);

    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      const method = req.method ?? "GET";
      const path = url.pathname;
      const clientKey = String(req.headers["x-forwarded-for"] ?? req.socket.remoteAddress ?? "local");

      // CORS Preflight
      if (method === "OPTIONS") {
        res.writeHead(204, buildSecurityHeaders(req, allowedOrigins, "no-store"));
        res.end();
        return;
      }

      // 1. Health & Readiness
      if (method === "GET" && path === "/health") {
        json(200, { status: "ok" }, "no-store");
        return;
      }
      if (method === "GET" && path === "/ready") {
        const ready = deps.isReady ? deps.isReady() : true;
        if (!ready) {
          err(503, "DEPENDENCY_UNAVAILABLE", "Service is not ready.", true);
          return;
        }
        json(200, { status: "ready" }, "no-store");
        return;
      }

      // 2. Public Catalogue & Search (Zero PIN gate — T01)
      if (method === "GET" && path === "/v1/products") {
        const category = url.searchParams.get("category") ?? undefined;
        json(
          200,
          { products: deps.catalogue.listPublishedProducts(category, getAvailQty) },
          "public, max-age=60",
        );
        return;
      }
      const productSlugMatch = /^\/v1\/products\/([^/]+)$/.exec(path);
      if (productSlugMatch && method === "GET") {
        const slug = decodeURIComponent(productSlugMatch[1]!);
        const found = deps.catalogue
          .listPublishedProducts(undefined, getAvailQty)
          .find((p) => p.slug === slug);
        if (!found) {
          err(404, "PRODUCT_NOT_FOUND", "Published product not found.", false);
          return;
        }
        json(200, { product: found }, "public, max-age=60");
        return;
      }
      if (method === "GET" && path === "/v1/search") {
        const q = url.searchParams.get("q") ?? "";
        json(
          200,
          { query: q, products: deps.catalogue.searchPublished(q, getAvailQty) },
          "public, max-age=30",
        );
        return;
      }

      // 3. Owner-Scoped Carts, Eligible Offers & Coupons
      if (method === "POST" && path === "/v1/carts") {
        const ownerId = String(req.headers["x-dff-cart-owner"] ?? randomUUID());
        const cart: ServerCartRecord = {
          id: `cart_${randomUUID().slice(0, 12)}`,
          owner_id: ownerId,
          version: 1,
          lines: [],
          coupon_code: null,
          subtotal_paise: 0,
          discount_paise: 0,
          total_paise: 0,
          gross_weight_g: 0,
        };
        carts.set(cart.id, cart);
        json(201, { cart }, "private, no-store");
        return;
      }

      const cartMatch = /^\/v1\/carts\/([^/]+)$/.exec(path);
      if (cartMatch) {
        const cartId = decodeURIComponent(cartMatch[1]!);
        const cart = carts.get(cartId);
        if (!cart) {
          err(404, "CART_NOT_FOUND", "Cart not found.", false);
          return;
        }
        const callerOwner = String(req.headers["x-dff-cart-owner"] ?? "");
        if (!callerOwner || callerOwner !== cart.owner_id) {
          err(403, "FORBIDDEN_CART_ACCESS", "You do not own this cart.", false);
          return;
        }

        if (method === "GET") {
          json(200, { cart }, "private, no-store");
          return;
        }

        if (method === "PATCH") {
          const body = await readJsonBody(req);
          const expectedVersion = Number(body.expected_version);
          if (expectedVersion !== cart.version) {
            err(409, "CART_VERSION_CONFLICT", "Cart was modified concurrently.", true);
            return;
          }
          const variantId = String(body.variant_id ?? "");
          const qty = Number(body.quantity);
          if (!variantId || !Number.isInteger(qty) || qty < 0) {
            err(422, "VALIDATION_ERROR", "Valid variant_id and integer quantity >= 0 required.", false);
            return;
          }
          const found = deps.catalogue.getVariantById(variantId);
          if (!found || found.product.status !== "published" || found.variant.archived) {
            err(404, "VARIANT_NOT_FOUND", "Published variant not found.", false);
            return;
          }
          cart.lines = cart.lines.filter((l) => l.variant_id !== variantId);
          if (qty > 0) {
            cart.lines.push({
              variant_id: found.variant.id,
              sku: found.variant.sku,
              product_name: found.product.name,
              unit_price_paise: found.variant.price_paise,
              gross_weight_g: found.variant.gross_weight_g,
              quantity: qty,
            });
          }
          cart.version += 1;
          recalculateCart(cart, deps.promotions);
          json(200, { cart }, "private, no-store");
          return;
        }
      }

      const cartOffersMatch = /^\/v1\/carts\/([^/]+)\/offers$/.exec(path);
      if (cartOffersMatch && method === "GET") {
        const cartId = decodeURIComponent(cartOffersMatch[1]!);
        const cart = carts.get(cartId);
        if (!cart) {
          err(404, "CART_NOT_FOUND", "Cart not found.", false);
          return;
        }
        const callerOwner = String(req.headers["x-dff-cart-owner"] ?? "");
        if (!callerOwner || callerOwner !== cart.owner_id) {
          err(403, "FORBIDDEN_CART_ACCESS", "You do not own this cart.", false);
          return;
        }
        const offers = deps.promotions ? deps.promotions.listPublicActiveOffers() : [];
        json(200, { offers }, "private, no-store");
        return;
      }

      const cartCouponMatch = /^\/v1\/carts\/([^/]+)\/coupons$/.exec(path);
      if (cartCouponMatch && method === "POST") {
        const rate = couponRateLimiter.check(`coupon:${clientKey}`);
        if (!rate.allowed) {
          err(429, "RATE_LIMITED", "Too many coupon attempts. Please wait.", true);
          return;
        }
        const cartId = decodeURIComponent(cartCouponMatch[1]!);
        const cart = carts.get(cartId);
        if (!cart) {
          err(404, "CART_NOT_FOUND", "Cart not found.", false);
          return;
        }
        const callerOwner = String(req.headers["x-dff-cart-owner"] ?? "");
        if (!callerOwner || callerOwner !== cart.owner_id) {
          err(403, "FORBIDDEN_CART_ACCESS", "You do not own this cart.", false);
          return;
        }
        if (!deps.promotions) {
          err(503, "PROMOTIONS_UNAVAILABLE", "Promotions engine unavailable.", true);
          return;
        }
        const body = await readJsonBody(req);
        const code = String(body.code ?? "");
        const evalRes = deps.promotions.evaluate({
          code,
          customer_id: cart.owner_id,
          lines: cart.lines.map((l) => ({
            line_id: l.variant_id,
            eligible_subtotal_paise: l.unit_price_paise * l.quantity,
          })),
        });
        if (!evalRes.ok) {
          err(422, evalRes.code, evalRes.message, false);
          return;
        }
        cart.coupon_code = evalRes.code;
        cart.version += 1;
        recalculateCart(cart, deps.promotions);
        json(200, { cart, applied: evalRes }, "private, no-store");
        return;
      }

      const cartCouponDeleteMatch = /^\/v1\/carts\/([^/]+)\/coupons\/([^/]+)$/.exec(path);
      if (cartCouponDeleteMatch && method === "DELETE") {
        const cartId = decodeURIComponent(cartCouponDeleteMatch[1]!);
        const code = decodeURIComponent(cartCouponDeleteMatch[2]!).toUpperCase();
        const cart = carts.get(cartId);
        if (!cart) {
          err(404, "CART_NOT_FOUND", "Cart not found.", false);
          return;
        }
        const callerOwner = String(req.headers["x-dff-cart-owner"] ?? "");
        if (!callerOwner || callerOwner !== cart.owner_id) {
          err(403, "FORBIDDEN_CART_ACCESS", "You do not own this cart.", false);
          return;
        }
        if (cart.coupon_code === code) {
          cart.coupon_code = null;
          cart.version += 1;
          recalculateCart(cart, deps.promotions);
        }
        json(200, { cart }, "private, no-store");
        return;
      }

      // 4. Checkout Quote, Attempt, Payment Verification & Orders
      if (method === "POST" && path === "/v1/checkout/quote") {
        const body = await readJsonBody(req);
        const pinCheck = IndianPinSchema.safeParse(String(body.delivery_pin ?? ""));
        if (!pinCheck.success || !body.cart || typeof body.cart !== "object") {
          err(422, "VALIDATION_ERROR", "Valid cart and 6-digit PIN are required.", false);
          return;
        }
        const quote = await deps.checkout.createQuote({
          cart: body.cart as Parameters<CheckoutPaymentService["createQuote"]>[0]["cart"],
          delivery_pin: pinCheck.data,
          delivery_state: String(body.delivery_state ?? "Rajasthan"),
          payment_preference: body.payment_preference === "cod" ? "cod" : "prepaid",
        });
        json(200, quote, "private, no-store");
        return;
      }

      if (method === "POST" && path === "/v1/checkout/attempt") {
        const body = await readJsonBody(req);
        const ownerId = String(req.headers["x-dff-cart-owner"] ?? "guest");
        const holdOrderId =
          typeof body.points_hold_order_id === "string" && body.points_hold_order_id.trim()
            ? body.points_hold_order_id.trim()
            : null;
        // Security: Never trust client-supplied points rupee offset; derive strictly from server-side Invexa hold!
        const verifiedHold =
          holdOrderId && deps.invexaBilling?.isBillingEnabled()
            ? deps.invexaBilling.getActivePointsHold(holdOrderId)
            : null;
        const verifiedPointsValuePaise = verifiedHold?.value_paise ?? 0;
        const verifiedPointsUsed = verifiedHold?.points ?? 0;

        const resAttempt = deps.checkout.createAttempt({
          quote_id: String(body.quote_id ?? ""),
          idempotency_key: String(body.idempotency_key ?? ""),
          payment_method: body.payment_method === "cod" ? "cod" : "prepaid",
          current_cart_version: Number(body.current_cart_version ?? 0),
          points_value_paise: verifiedPointsValuePaise,
        });
        if (!resAttempt.ok) {
          const status = resAttempt.code === "QUOTE_NOT_FOUND" ? 404 : 409;
          err(status, resAttempt.code, `Checkout attempt rejected: ${resAttempt.code}`, false);
          return;
        }

        let order: ConfirmedOrderRecord | null = null;
        if (resAttempt.attempt.order_confirmed) {
          order = createOrderFromConfirmedAttempt({
            ownerId,
            attemptId: resAttempt.attempt.attempt_id,
            paymentMethod: resAttempt.attempt.payment_method,
            paymentStatus: resAttempt.attempt.payment_status,
            amountPaise: resAttempt.attempt.amount_paise,
            invoiceTotalPaise: resAttempt.attempt.invoice_total_paise ?? resAttempt.attempt.amount_paise,
            pointsValuePaise: resAttempt.attempt.points_value_paise ?? verifiedPointsValuePaise,
            cityState: typeof body.city_state === "string" ? body.city_state : undefined,
            memberPhone:
              verifiedHold?.phone ?? (typeof body.member_phone === "string" ? body.member_phone : null),
            pointsUsed: verifiedPointsUsed,
            pointsHoldOrderId: verifiedHold ? holdOrderId : null,
            customerName: typeof body.customer_name === "string" ? body.customer_name : undefined,
            customerPhone: typeof body.customer_phone === "string" ? body.customer_phone : undefined,
            customerEmail: typeof body.customer_email === "string" ? body.customer_email : null,
            deliveryLine1: typeof body.delivery_line1 === "string" ? body.delivery_line1 : undefined,
            deliveryCity: typeof body.delivery_city === "string" ? body.delivery_city : undefined,
            deliveryState: typeof body.delivery_state === "string" ? body.delivery_state : undefined,
            deliveryPincode: typeof body.delivery_pincode === "string" ? body.delivery_pincode : undefined,
            buyerGstin: typeof body.buyer_gstin === "string" ? body.buyer_gstin : null,
          });
        }
        const rawKeyId = (process.env.RAZORPAY_KEY_ID ?? "").trim();
        const isConfiguredKey =
          rawKeyId.startsWith("rzp_") && !rawKeyId.includes("replace_me");
        json(
          201,
          {
            attempt: resAttempt.attempt,
            order,
            razorpay_checkout: {
              key_id: isConfiguredKey ? rawKeyId : null,
              mode: isConfiguredKey ? "razorpay_hosted" : "sandbox_modal",
            },
          },
          "private, no-store",
        );
        return;
      }

      if (method === "POST" && path === "/v1/payments/verify") {
        const body = await readJsonBody(req);
        const ownerId = String(req.headers["x-dff-cart-owner"] ?? "guest");
        const verifyRes = deps.checkout.verifyPaymentCallback({
          attempt_id: String(body.attempt_id ?? ""),
          razorpay_payment_id: String(body.razorpay_payment_id ?? ""),
          razorpay_signature: String(body.razorpay_signature ?? ""),
          provider_captured_amount_paise: Number(body.provider_captured_amount_paise ?? 0),
          provider_currency: String(body.provider_currency ?? "INR"),
        });
        if (!verifyRes.ok) {
          // Section 7: Release held points on payment failure!
          if (typeof body.points_hold_order_id === "string" && deps.invexaBilling?.isBillingEnabled()) {
            void deps.invexaBilling.releasePoints(body.points_hold_order_id);
          }
          const status = verifyRes.code === "ATTEMPT_NOT_FOUND" ? 404 : 422;
          err(status, verifyRes.code, `Payment verification failed: ${verifyRes.code}`, false);
          return;
        }
        let order: ConfirmedOrderRecord | null = null;
        if (verifyRes.status === "confirmed") {
          const holdOrderId =
            typeof body.points_hold_order_id === "string" && body.points_hold_order_id.trim()
              ? body.points_hold_order_id.trim()
              : null;
          const verifiedHold =
            holdOrderId && deps.invexaBilling?.isBillingEnabled()
              ? deps.invexaBilling.getActivePointsHold(holdOrderId)
              : null;
          order = createOrderFromConfirmedAttempt({
            ownerId,
            attemptId: verifyRes.attempt.attempt_id,
            paymentMethod: verifyRes.attempt.payment_method,
            paymentStatus: verifyRes.attempt.payment_status,
            amountPaise: verifyRes.attempt.amount_paise,
            invoiceTotalPaise: verifyRes.attempt.invoice_total_paise ?? verifyRes.attempt.amount_paise,
            pointsValuePaise: verifyRes.attempt.points_value_paise ?? verifiedHold?.value_paise ?? 0,
            razorpayPaymentId: String(body.razorpay_payment_id ?? ""),
            cityState: typeof body.city_state === "string" ? body.city_state : undefined,
            memberPhone:
              verifiedHold?.phone ?? (typeof body.member_phone === "string" ? body.member_phone : null),
            pointsUsed: verifiedHold?.points ?? 0,
            pointsHoldOrderId: verifiedHold ? holdOrderId : null,
            customerName: typeof body.customer_name === "string" ? body.customer_name : undefined,
            customerPhone: typeof body.customer_phone === "string" ? body.customer_phone : undefined,
            customerEmail: typeof body.customer_email === "string" ? body.customer_email : null,
            deliveryLine1: typeof body.delivery_line1 === "string" ? body.delivery_line1 : undefined,
            deliveryCity: typeof body.delivery_city === "string" ? body.delivery_city : undefined,
            deliveryState: typeof body.delivery_state === "string" ? body.delivery_state : undefined,
            deliveryPincode: typeof body.delivery_pincode === "string" ? body.delivery_pincode : undefined,
            buyerGstin: typeof body.buyer_gstin === "string" ? body.buyer_gstin : null,
          });
        }
        json(200, { status: verifyRes.status, attempt: verifyRes.attempt, order }, "private, no-store");
        return;
      }

      const orderMatch = /^\/v1\/orders\/([^/]+)$/.exec(path);
      if (orderMatch && method === "GET") {
        const orderId = decodeURIComponent(orderMatch[1]!);
        const order = orders.get(orderId);
        if (!order) {
          err(404, "ORDER_NOT_FOUND", "Order not found.", false);
          return;
        }
        const callerOwner = String(req.headers["x-dff-cart-owner"] ?? "");
        if (!callerOwner || callerOwner !== order.owner_id) {
          err(403, "FORBIDDEN_ORDER_ACCESS", "You do not have access to this order.", false);
          return;
        }
        json(200, { order }, "private, no-store");
        return;
      }

      // 5. Webhooks (Razorpay HMAC & Shiprocket Token)
      if (method === "POST" && path === "/v1/webhooks/razorpay") {
        const rawBody = await readRawBody(req);
        const sig = String(req.headers["x-razorpay-signature"] ?? "");
        let parsed: Record<string, unknown> = {};
        try {
          parsed = rawBody ? (JSON.parse(rawBody) as Record<string, unknown>) : {};
        } catch {
          err(400, "INVALID_JSON", "Malformed webhook JSON.", false);
          return;
        }
        const whRes = deps.checkout.ingestRazorpayWebhook({
          event_id: String(parsed.event_id ?? ""),
          raw_body: rawBody,
          signature_header: sig,
          attempt_id: String(parsed.attempt_id ?? ""),
          razorpay_payment_id: String(parsed.razorpay_payment_id ?? ""),
          amount_paise: Number(parsed.amount_paise ?? 0),
          currency: String(parsed.currency ?? "INR"),
        });
        if (!whRes.ok) {
          err(401, whRes.code, "Invalid webhook signature.", false);
          return;
        }
        json(202, whRes, "private, no-store");
        return;
      }

      if (method === "POST" && path === "/v1/webhooks/shiprocket") {
        const providedToken = String(req.headers["x-api-key"] ?? "");
        const expectedToken = deps.shiprocketWebhookToken ?? "";
        if (!expectedToken || !verifyShiprocketWebhookToken(providedToken, expectedToken)) {
          err(401, "INVALID_SHIPROCKET_WEBHOOK_TOKEN", "Unauthorized Shiprocket webhook.", false);
          return;
        }
        const body = await readJsonBody(req);
        const ingestRes = deps.tracking.ingestEvent({
          parcel_id: String(body.parcel_id ?? ""),
          provider_event_key: String(body.provider_event_key ?? ""),
          status: String(body.status ?? "in_transit") as ParcelStatus,
          description: String(body.description ?? "Carrier scan update"),
          occurred_at: String(body.occurred_at ?? new Date().toISOString()),
        });
        if (!ingestRes.ok) {
          err(404, ingestRes.code, "Parcel not found.", false);
          return;
        }
        const parcelId = String(body.parcel_id ?? "");
        const nextStatus = String(body.status ?? "in_transit") as ParcelStatus;
        deps.warehouse?.syncParcelStatus(parcelId, nextStatus);
        // Guide v3 Section 6 (Test #18): Automatically fire Invexa `delivered` call on carrier delivery scan!
        let invexaDelivered: unknown = null;
        if (nextStatus === "delivered" && deps.invexaBilling?.isBillingEnabled()) {
          const matchedFulfillment = deps.warehouse?.findFulfillmentByParcelOrAwb(parcelId);
          const billedRec =
            (matchedFulfillment?.parcel_id
              ? deps.invexaBilling.getParcelBilling(matchedFulfillment.order_id, matchedFulfillment.parcel_id)
              : null) ??
            deps.invexaBilling.listAllParcelBillings().find((p) => p.parcel_id === parcelId) ??
            null;
          if (billedRec && billedRec.billing_status === "billed" && !billedRec.delivered) {
            const delRes = await deps.invexaBilling.markDelivered(billedRec.order_id, billedRec.parcel_id);
            invexaDelivered = delRes.answer;
          }
        }
        json(202, { ...ingestRes, ...(invexaDelivered ? { invexa_delivered: invexaDelivered } : {}) }, "private, no-store");
        return;
      }

      // 6. Customer OTP Request & Verify (Rate-Limited)
      if (method === "POST" && path === "/v1/auth/otp/request" && deps.otp) {
        const rate = otpRateLimiter.check(`otp:${clientKey}`);
        if (!rate.allowed) {
          err(429, "RATE_LIMITED", "Too many OTP requests. Try again later.", true);
          return;
        }
        const body = await readJsonBody(req);
        const channel = body.channel === "email" ? "email" : "mobile";
        const target = String(body.target ?? "");
        const issued = deps.otp.issueChallenge({ channel, target });
        if (!issued.ok) {
          err(429, issued.code, "Please wait before requesting another OTP.", true);
          return;
        }
        const includeSandboxOtp =
          Boolean(deps.allowSandboxOtpPreview) && process.env.NODE_ENV !== "production";
        json(
          200,
          {
            challenge_id: issued.challenge_id,
            expires_at_ms: issued.expires_at_ms,
            ...(includeSandboxOtp ? { sandbox_otp_preview: issued.otp_for_provider_only } : {}),
          },
          "private, no-store",
        );
        return;
      }

      if (method === "POST" && path === "/v1/auth/otp/verify" && deps.otp) {
        const body = await readJsonBody(req);
        const verified = deps.otp.verifyChallenge({
          challenge_id: String(body.challenge_id ?? ""),
          otp: String(body.otp ?? ""),
        });
        if (!verified.ok) {
          err(401, verified.code, "OTP verification failed.", false);
          return;
        }
        const accountAuth = deps.accounts
          ? deps.accounts.authenticateVerifiedIdentity({
              channel: verified.channel,
              normalized_target: verified.normalized_target,
            })
          : null;
        json(
          200,
          {
            verified: true,
            channel: verified.channel,
            customer_session_id:
              accountAuth?.customer.customer_id ?? `cust_${randomUUID().slice(0, 12)}`,
            ...(accountAuth
              ? {
                  customer_session_token: accountAuth.session_token,
                  customer: accountAuth.customer,
                }
              : {}),
          },
          "private, no-store",
        );
        return;
      }

      // 7. Scoped Redacted Guest Tracking
      if (method === "GET" && path.startsWith("/v1/tracking/")) {
        const token = decodeURIComponent(path.slice("/v1/tracking/".length));
        const result = deps.tracking.getTrackingByGuestToken(token);
        if (!result.ok) {
          err(404, result.code, "Tracking link is invalid or expired.", false);
          return;
        }
        json(200, result.data, "private, no-store");
        return;
      }

      // 8. Staff Admin Endpoints (Deny-by-Default RBAC + MFA)
      if (method === "GET" && path === "/v1/admin/courier-policies" && deps.courierPolicies) {
        const principal = deps.resolveStaffPrincipal?.(req) ?? null;
        if (
          !principal ||
          (!hasPermission(principal, "shipping.manage") &&
            !hasPermission(principal, "shipping.assign"))
        ) {
          err(403, "FORBIDDEN", "Missing shipping permission or MFA.", false);
          return;
        }
        json(200, { policies: deps.courierPolicies }, "private, no-store");
        return;
      }

      const adminPolicyMatch = /^\/v1\/admin\/courier-policies\/([^/]+)$/.exec(path);
      if (adminPolicyMatch && method === "PATCH" && deps.courierPolicies) {
        const principal = deps.resolveStaffPrincipal?.(req) ?? null;
        if (!principal || !hasPermission(principal, "shipping.manage")) {
          err(403, "FORBIDDEN", "Missing shipping.manage permission or MFA.", false);
          return;
        }
        const serviceId = decodeURIComponent(adminPolicyMatch[1]!);
        const existing = deps.courierPolicies.find((p) => p.provider_service_id === serviceId);
        if (!existing) {
          err(404, "COURIER_NOT_FOUND", "Courier service not found.", false);
          return;
        }
        const body = await readJsonBody(req);
        const parsed = CourierPolicyPatchSchema.safeParse(body);
        if (!parsed.success) {
          err(422, "VALIDATION_ERROR", "Invalid courier policy update payload.", false);
          return;
        }
        if (parsed.data.expected_version !== existing.version) {
          err(409, "POLICY_VERSION_CONFLICT", "Courier policy was updated concurrently.", true);
          return;
        }
        const beforeSnapshot = structuredClone(existing);
        existing.enabled = parsed.data.enabled;
        existing.priority = parsed.data.priority;
        existing.cod_allowed = parsed.data.cod_allowed;
        if (parsed.data.max_weight_g !== undefined) existing.max_weight_g = parsed.data.max_weight_g;
        if (parsed.data.max_freight_paise !== undefined) {
          existing.max_freight_paise = parsed.data.max_freight_paise;
        }
        existing.excluded_states = parsed.data.excluded_states;
        existing.excluded_pins = parsed.data.excluded_pins;
        existing.version += 1;
        if (deps.pgRepository) {
          void deps.pgRepository.upsertCourierPolicy(existing).catch(() => undefined);
        }
        deps.audit?.record({
          actor_id: principal.id,
          actor_realm: "staff",
          action: "shipping.courier_policy.updated",
          resource_type: "courier_policy",
          resource_id: existing.provider_service_id,
          reason: parsed.data.reason ?? null,
          before: beforeSnapshot,
          after: existing,
        });
        json(200, { policy: existing }, "private, no-store");
        return;
      }

      const parcelAssignMatch = /^\/v1\/admin\/parcels\/([^/]+)\/assign$/.exec(path);
      if (parcelAssignMatch && method === "POST" && deps.warehouse && deps.courierPolicies) {
        const principal = deps.resolveStaffPrincipal?.(req) ?? null;
        if (!principal || !hasPermission(principal, "shipping.assign")) {
          err(403, "FORBIDDEN", "Missing shipping.assign permission.", false);
          return;
        }
        const fulfillmentId = decodeURIComponent(parcelAssignMatch[1]!);
        const body = await readJsonBody(req);
        const serviceId = String(body.courier_service_id ?? "");
        const existingFulfillment = deps.warehouse.getFulfillment(fulfillmentId);

        let shipmentInfo: Awaited<
          ReturnType<
            NonNullable<FacadeDeps["courierOrchestrator"]>["createShipmentAndAwb"]
          >
        > | null = null;
        let pickupInfo: Awaited<
          ReturnType<NonNullable<FacadeDeps["courierOrchestrator"]>["schedulePickup"]>
        > | null = null;
        let resolvedAwb =
          typeof body.awb_number === "string" && body.awb_number.trim()
            ? body.awb_number.trim()
            : `AWB-${randomUUID().slice(0, 8).toUpperCase()}`;

        const matchedPolicy = deps.courierPolicies.find(
          (p) => p.provider_service_id === serviceId && p.enabled,
        );

        if (
          deps.courierOrchestrator &&
          existingFulfillment &&
          existingFulfillment.fulfillment_status === "qc_passed" &&
          matchedPolicy
        ) {
          const provider = deps.courierOrchestrator.resolveProviderForService(
            serviceId,
            deps.courierPolicies,
          );
          shipmentInfo = await deps.courierOrchestrator.createShipmentAndAwb(
            provider,
            {
              order_id: existingFulfillment.order_id,
              fulfillment_id: fulfillmentId,
              provider_service_id: serviceId,
              pickup_pin: String(body.pickup_pin ?? "302001"),
              delivery_pin: String(body.delivery_pin ?? "302001"),
              delivery_city: String(body.delivery_city ?? "Jaipur"),
              delivery_state: String(body.delivery_state ?? "Rajasthan"),
              recipient_name: String(body.recipient_name ?? "DFF Customer"),
              recipient_phone: String(body.recipient_phone ?? "9829012345"),
              address_line1: String(body.address_line1 ?? "MI Road, Jaipur"),
              gross_weight_g: existingFulfillment.packed_gross_weight_g ?? 560,
              payment_method: body.payment_method === "cod" ? "cod" : "prepaid",
              order_total_paise: Number(body.order_total_paise ?? 162500),
              items: [
                {
                  sku: existingFulfillment.expected_sku,
                  name: existingFulfillment.expected_sku,
                  quantity: existingFulfillment.expected_qty,
                  unit_price_paise: Number(body.order_total_paise ?? 162500),
                },
              ],
            },
          );
          if (!(typeof body.awb_number === "string" && body.awb_number.trim())) {
            resolvedAwb = shipmentInfo.awb_number;
          }
          pickupInfo = await deps.courierOrchestrator.schedulePickup(provider, resolvedAwb);
        }

        const assigned = deps.warehouse.assignAwb({
          fulfillment_id: fulfillmentId,
          courier_service_id: serviceId,
          awb_number: resolvedAwb,
          policies: deps.courierPolicies,
        });
        if (!assigned.ok) {
          const status = assigned.code === "NOT_FOUND" ? 404 : 422;
          err(status, assigned.code, `AWB assignment blocked: ${assigned.code}`, false);
          return;
        }
        if (assigned.record.parcel_id && matchedPolicy) {
          deps.tracking.registerParcel({
            parcel_id: assigned.record.parcel_id,
            order_id: assigned.record.order_id,
            carrier_name: matchedPolicy.service_name,
            awb_number: resolvedAwb,
            recipient_city_state: `${String(body.delivery_city ?? "Jaipur")}, ${String(body.delivery_state ?? "Rajasthan")}`,
            estimated_delivery_date: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000)
              .toISOString()
              .slice(0, 10),
          });
        }

        // Section 5 & Section 8: When INVEXA_BILLING_ENABLED=true, send Ship call after AWB assignment
        // (before /handover). If only the courier or AWB changes AFTER billing, update website only — NEVER make a second bill!
        let invexaBillingResult: unknown = null;
        let courierAwbChangedAfterBilling = false;
        if (
          deps.invexaBilling?.isBillingEnabled() &&
          !deps.invexaBilling.isLegacyWebsiteOrder(assigned.record.order_id) &&
          assigned.record.parcel_id
        ) {
          const existingBill = deps.invexaBilling.getParcelBilling(
            assigned.record.order_id,
            assigned.record.parcel_id,
          );
          if (existingBill && existingBill.billing_status === "billed") {
            invexaBillingResult = existingBill;
            courierAwbChangedAfterBilling = true;
          } else {
            const linkedOrder = orders.get(assigned.record.order_id);
            const fullInvoiceTotal = Number(
              body.order_total_paise ??
                linkedOrder?.invoice_total_paise ??
                linkedOrder?.amount_paise ??
                162500,
            );
            const qty = Math.max(1, assigned.record.expected_qty);
            const perPackPrice = Math.round(fullInvoiceTotal / qty);
            const payMethod =
              linkedOrder?.payment_method ?? (body.payment_method === "cod" ? "cod" : "prepaid");
            const shipCall = await deps.invexaBilling.billShipment({
              order_id: assigned.record.order_id,
              parcel_id: assigned.record.parcel_id,
              ordered_at: linkedOrder?.created_at ?? new Date().toISOString(),
              payment_method: payMethod,
              ...(payMethod === "prepaid"
                ? {
                    payment_id:
                      linkedOrder?.razorpay_payment_id ||
                      (typeof body.payment_id === "string" && body.payment_id.startsWith("pay_")
                        ? body.payment_id
                        : `pay_DFF${assigned.record.order_id.replace(/[^A-Za-z0-9]/g, "").slice(-10)}`),
                  }
                : {}),
              customer: {
                name: String(body.recipient_name ?? linkedOrder?.customer_name ?? "DFF Customer"),
                phone: String(body.recipient_phone ?? linkedOrder?.customer_phone ?? "9829012345"),
                email: linkedOrder?.customer_email ?? null,
                line1: String(body.address_line1 ?? linkedOrder?.delivery_line1 ?? "MI Road, Jaipur"),
                line2: "",
                city: String(body.delivery_city ?? linkedOrder?.delivery_city ?? "Jaipur"),
                state: String(body.delivery_state ?? linkedOrder?.delivery_state ?? "Rajasthan"),
                pincode: String(body.delivery_pin ?? linkedOrder?.delivery_pincode ?? "302001"),
                gstin: linkedOrder?.buyer_gstin ?? (typeof body.buyer_gstin === "string" ? body.buyer_gstin : null),
              },
              carrier: matchedPolicy?.service_name ?? serviceId,
              awb: resolvedAwb,
              lines: [
                {
                  line_id: "L1",
                  sku: assigned.record.expected_sku,
                  qty,
                  unit_price_paise: perPackPrice,
                  allocated_discount_paise: 0,
                },
              ],
              ...(linkedOrder?.member_phone ? { member_phone: linkedOrder.member_phone } : {}),
              ...(linkedOrder?.points_used ? { points_used: linkedOrder.points_used } : {}),
              shipping_paise: 0,
              cod_fee_paise: 0,
              grand_total_paise: perPackPrice * qty,
            });
            invexaBillingResult = shipCall.record;
          }
        }

        deps.audit?.record({
          actor_id: principal.id,
          actor_realm: "staff",
          action: courierAwbChangedAfterBilling
            ? "shipping.awb.updated_without_rebill"
            : "shipping.awb.assigned",
          resource_type: "fulfillment",
          resource_id: fulfillmentId,
          after: {
            fulfillment: assigned.record,
            shipment: shipmentInfo,
            pickup: pickupInfo,
            invexa_billing: invexaBillingResult,
            courier_awb_updated_without_rebill: courierAwbChangedAfterBilling,
          },
        });
        json(
          200,
          {
            fulfillment: assigned.record,
            shipment: shipmentInfo,
            pickup: pickupInfo,
            invexa_billing: invexaBillingResult,
            courier_awb_updated_without_rebill: courierAwbChangedAfterBilling,
          },
          "private, no-store",
        );
        return;
      }

      if (method === "GET" && path === "/v1/admin/exceptions") {
        const principal = deps.resolveStaffPrincipal?.(req) ?? null;
        if (
          !principal ||
          (!hasPermission(principal, "orders.read") &&
            !hasPermission(principal, "finance.reconcile"))
        ) {
          err(403, "FORBIDDEN", "Missing exception queue access permission.", false);
          return;
        }
        json(200, { exceptions: deps.checkout.getExceptions() }, "private, no-store");
        return;
      }

      if (method === "POST" && path === "/v1/admin/catalogue/csv-import") {
        const principal = deps.resolveStaffPrincipal?.(req) ?? null;
        if (!principal || !hasPermission(principal, "catalogue.write")) {
          err(403, "FORBIDDEN", "Missing catalogue.write permission.", false);
          return;
        }
        const body = await readJsonBody(req);
        const dryRun = body.dry_run !== false;
        const summary = runCatalogueCsvImport({
          csv_text: String(body.csv_text ?? ""),
          catalogue: deps.catalogue,
          dry_run: dryRun,
        });
        if (!dryRun) {
          deps.audit?.record({
            actor_id: principal.id,
            actor_realm: "staff",
            action: "catalogue.csv.imported",
            resource_type: "catalogue_csv",
            resource_id: `rows_${summary.imported_rows}`,
            after: summary,
          });
        }
        json(200, summary, "private, no-store");
        return;
      }

      const promoPauseMatch = /^\/v1\/admin\/promotions\/([^/]+)\/pause$/.exec(path);
      if (promoPauseMatch && method === "POST" && deps.promotions) {
        const principal = deps.resolveStaffPrincipal?.(req) ?? null;
        if (!principal || !hasPermission(principal, "promotions.approve")) {
          err(403, "FORBIDDEN", "Missing promotions.approve permission.", false);
          return;
        }
        const code = decodeURIComponent(promoPauseMatch[1]!);
        const paused = deps.promotions.pauseRule(code);
        if (!paused) {
          err(404, "PROMOTION_NOT_FOUND", "Promotion code not found.", false);
          return;
        }
        deps.audit?.record({
          actor_id: principal.id,
          actor_realm: "staff",
          action: "promotion.emergency_paused",
          resource_type: "promotion",
          resource_id: code.toUpperCase(),
        });
        json(200, { code: code.toUpperCase(), status: "paused" }, "private, no-store");
        return;
      }

      const cmsDraftMatch = /^\/v1\/admin\/cms\/([^/]+)\/draft$/.exec(path);
      if (cmsDraftMatch && method === "POST" && deps.cms) {
        const principal = deps.resolveStaffPrincipal?.(req) ?? null;
        if (!principal) {
          err(403, "FORBIDDEN", "Staff authentication required.", false);
          return;
        }
        const slug = decodeURIComponent(cmsDraftMatch[1]!);
        const body = await readJsonBody(req);
        try {
          const version = deps.cms.createDraft(principal, slug, (body.blocks ?? []) as CmsBlock[]);
          deps.audit?.record({
            actor_id: principal.id,
            actor_realm: "staff",
            action: "cms.draft.created",
            resource_type: "cms_page",
            resource_id: `${slug}:v${version.version_number}`,
          });
          json(201, { version }, "private, no-store");
        } catch (e) {
          const msg = e instanceof Error ? e.message : "CMS_ERROR";
          err(msg.startsWith("FORBIDDEN") ? 403 : 422, msg, msg, false);
        }
        return;
      }

      const cmsPublishMatch = /^\/v1\/admin\/cms\/([^/]+)\/publish$/.exec(path);
      if (cmsPublishMatch && method === "POST" && deps.cms) {
        const principal = deps.resolveStaffPrincipal?.(req) ?? null;
        if (!principal) {
          err(403, "FORBIDDEN", "Staff authentication required.", false);
          return;
        }
        const slug = decodeURIComponent(cmsPublishMatch[1]!);
        const body = await readJsonBody(req);
        try {
          const version = deps.cms.approveAndPublish(principal, slug, String(body.version_id ?? ""));
          deps.audit?.record({
            actor_id: principal.id,
            actor_realm: "staff",
            action: "cms.page.published",
            resource_type: "cms_page",
            resource_id: `${slug}:v${version.version_number}`,
          });
          json(200, { version }, "private, no-store");
        } catch (e) {
          const msg = e instanceof Error ? e.message : "CMS_ERROR";
          err(msg.startsWith("FORBIDDEN") ? 403 : 404, msg, msg, false);
        }
        return;
      }

      if (method === "GET" && path === "/v1/admin/integrations/health" && deps.integrationHub) {
        const principal = deps.resolveStaffPrincipal?.(req) ?? null;
        if (!principal || !hasPermission(principal, "settings.technical")) {
          err(403, "FORBIDDEN", "Missing settings.technical permission or MFA.", false);
          return;
        }
        const providers = await deps.integrationHub.getAllHealth();
        json(200, { providers }, "private, no-store");
        return;
      }

      const handledExtended = await handleExtendedCommerceRoutes({
        req,
        res,
        url,
        method,
        path,
        deps,
        carts,
        orders,
        readJsonBody,
        recalculateCart: (c) => recalculateCart(c, deps.promotions),
        json,
        err,
      });
      if (handledExtended) {
        return;
      }

      err(404, "NOT_FOUND", "Route not found.", false);
    } catch (e) {
      if (e instanceof HttpRequestError) {
        err(e.statusCode, e.code, e.message, e.retryable);
        return;
      }
      err(500, "INTERNAL_ERROR", "An unexpected error occurred.", true);
    }
  });
}
