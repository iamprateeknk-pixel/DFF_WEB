import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { randomUUID } from "node:crypto";
import type { ApiErrorEnvelope, CourierPolicyRule } from "@dff/contracts";
import { hasPermission, type StaffPrincipal } from "@dff/auth";
import { CourierPolicyPatchSchema, IndianPinSchema } from "@dff/validation";
import type { CatalogueService } from "../modules/catalogue/catalogue-service.js";
import type { CheckoutPaymentService } from "../modules/checkout/checkout-service.js";
import type { BrandedTrackingService } from "../modules/fulfillment/tracking-service.js";
import type { PromotionEngine } from "../modules/promotion/promotion-engine.js";
import type { CustomerOtpService } from "../modules/crm/otp-service.js";
import { SlidingWindowRateLimiter } from "../security/rate-limiter.js";

/**
 * Full Hardened /v1/* HTTP REST Facade (V1.3 Sections 17, 19, 20 & Annex 04)
 * - 256 KB max body size guard (413) & malformed JSON guard (400)
 * - Security headers & strict Cache-Control on private/transactional routes
 * - Owner-scoped carts (prevents IDOR 403), optimistic concurrency (409)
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

export interface FacadeDeps {
  catalogue: CatalogueService;
  checkout: CheckoutPaymentService;
  tracking: BrandedTrackingService;
  promotions?: PromotionEngine;
  otp?: CustomerOtpService;
  courierPolicies?: CourierPolicyRule[];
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

function sendJson(
  res: ServerResponse,
  statusCode: number,
  body: unknown,
  cacheControl: string = "private, no-store",
): void {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": cacheControl,
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
  });
  res.end(JSON.stringify(body));
}

function sendError(
  res: ServerResponse,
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
  sendJson(res, statusCode, envelope, "private, no-store");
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
  const otpRateLimiter = new SlidingWindowRateLimiter(5, 60_000);
  const couponRateLimiter = new SlidingWindowRateLimiter(10, 60_000);

  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      const method = req.method ?? "GET";
      const path = url.pathname;
      const clientKey = String(req.headers["x-forwarded-for"] ?? req.socket.remoteAddress ?? "local");

      // 1. Health & Readiness
      if (method === "GET" && path === "/health") {
        sendJson(res, 200, { status: "ok" }, "no-store");
        return;
      }
      if (method === "GET" && path === "/ready") {
        const ready = deps.isReady ? deps.isReady() : true;
        if (!ready) {
          sendError(res, 503, "DEPENDENCY_UNAVAILABLE", "Service is not ready.", true);
          return;
        }
        sendJson(res, 200, { status: "ready" }, "no-store");
        return;
      }

      // 2. Public Catalogue & Search (Zero PIN gate — T01)
      if (method === "GET" && path === "/v1/products") {
        const category = url.searchParams.get("category") ?? undefined;
        sendJson(
          res,
          200,
          { products: deps.catalogue.listPublishedProducts(category) },
          "public, max-age=60",
        );
        return;
      }
      if (method === "GET" && path === "/v1/search") {
        const q = url.searchParams.get("q") ?? "";
        sendJson(
          res,
          200,
          { query: q, products: deps.catalogue.searchPublished(q) },
          "public, max-age=30",
        );
        return;
      }

      // 3. Owner-Scoped Carts & Coupons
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
        sendJson(res, 201, { cart }, "private, no-store");
        return;
      }

      const cartMatch = /^\/v1\/carts\/([^/]+)$/.exec(path);
      if (cartMatch) {
        const cartId = decodeURIComponent(cartMatch[1]!);
        const cart = carts.get(cartId);
        if (!cart) {
          sendError(res, 404, "CART_NOT_FOUND", "Cart not found.", false);
          return;
        }
        const callerOwner = String(req.headers["x-dff-cart-owner"] ?? "");
        if (!callerOwner || callerOwner !== cart.owner_id) {
          sendError(res, 403, "FORBIDDEN_CART_ACCESS", "You do not own this cart.", false);
          return;
        }

        if (method === "GET") {
          sendJson(res, 200, { cart }, "private, no-store");
          return;
        }

        if (method === "PATCH") {
          const body = await readJsonBody(req);
          const expectedVersion = Number(body.expected_version);
          if (expectedVersion !== cart.version) {
            sendError(res, 409, "CART_VERSION_CONFLICT", "Cart was modified concurrently.", true);
            return;
          }
          const variantId = String(body.variant_id ?? "");
          const qty = Number(body.quantity);
          if (!variantId || !Number.isInteger(qty) || qty < 0) {
            sendError(res, 422, "VALIDATION_ERROR", "Valid variant_id and integer quantity >= 0 required.", false);
            return;
          }
          const found = deps.catalogue.getVariantById(variantId);
          if (!found || found.product.status !== "published" || found.variant.archived) {
            sendError(res, 404, "VARIANT_NOT_FOUND", "Published variant not found.", false);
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
          sendJson(res, 200, { cart }, "private, no-store");
          return;
        }
      }

      const cartCouponMatch = /^\/v1\/carts\/([^/]+)\/coupons$/.exec(path);
      if (cartCouponMatch && method === "POST") {
        const rate = couponRateLimiter.check(`coupon:${clientKey}`);
        if (!rate.allowed) {
          sendError(res, 429, "RATE_LIMITED", "Too many coupon attempts. Please wait.", true);
          return;
        }
        const cartId = decodeURIComponent(cartCouponMatch[1]!);
        const cart = carts.get(cartId);
        if (!cart) {
          sendError(res, 404, "CART_NOT_FOUND", "Cart not found.", false);
          return;
        }
        const callerOwner = String(req.headers["x-dff-cart-owner"] ?? "");
        if (!callerOwner || callerOwner !== cart.owner_id) {
          sendError(res, 403, "FORBIDDEN_CART_ACCESS", "You do not own this cart.", false);
          return;
        }
        if (!deps.promotions) {
          sendError(res, 503, "PROMOTIONS_UNAVAILABLE", "Promotions engine unavailable.", true);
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
          sendError(res, 422, evalRes.code, evalRes.message, false);
          return;
        }
        cart.coupon_code = evalRes.code;
        cart.version += 1;
        recalculateCart(cart, deps.promotions);
        sendJson(res, 200, { cart, applied: evalRes }, "private, no-store");
        return;
      }

      // 4. Checkout Quote, Attempt & Payment Verification
      if (method === "POST" && path === "/v1/checkout/quote") {
        const body = await readJsonBody(req);
        const pinCheck = IndianPinSchema.safeParse(String(body.delivery_pin ?? ""));
        if (!pinCheck.success || !body.cart || typeof body.cart !== "object") {
          sendError(res, 422, "VALIDATION_ERROR", "Valid cart and 6-digit PIN are required.", false);
          return;
        }
        const quote = await deps.checkout.createQuote({
          cart: body.cart as Parameters<CheckoutPaymentService["createQuote"]>[0]["cart"],
          delivery_pin: pinCheck.data,
          delivery_state: String(body.delivery_state ?? "Rajasthan"),
          payment_preference: body.payment_preference === "cod" ? "cod" : "prepaid",
        });
        sendJson(res, 200, quote, "private, no-store");
        return;
      }

      if (method === "POST" && path === "/v1/checkout/attempt") {
        const body = await readJsonBody(req);
        const resAttempt = deps.checkout.createAttempt({
          quote_id: String(body.quote_id ?? ""),
          idempotency_key: String(body.idempotency_key ?? ""),
          payment_method: body.payment_method === "cod" ? "cod" : "prepaid",
          current_cart_version: Number(body.current_cart_version ?? 0),
        });
        if (!resAttempt.ok) {
          const status = resAttempt.code === "QUOTE_NOT_FOUND" ? 404 : 409;
          sendError(res, status, resAttempt.code, `Checkout attempt rejected: ${resAttempt.code}`, false);
          return;
        }
        sendJson(res, 201, { attempt: resAttempt.attempt }, "private, no-store");
        return;
      }

      if (method === "POST" && path === "/v1/webhooks/razorpay") {
        const rawBody = await readRawBody(req);
        const sig = String(req.headers["x-razorpay-signature"] ?? "");
        let parsed: Record<string, unknown> = {};
        try {
          parsed = rawBody ? (JSON.parse(rawBody) as Record<string, unknown>) : {};
        } catch {
          sendError(res, 400, "INVALID_JSON", "Malformed webhook JSON.", false);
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
          sendError(res, 401, whRes.code, "Invalid webhook signature.", false);
          return;
        }
        sendJson(res, 202, whRes, "private, no-store");
        return;
      }

      // 5. Customer OTP Auth (Rate-Limited)
      if (method === "POST" && path === "/v1/auth/otp/request" && deps.otp) {
        const rate = otpRateLimiter.check(`otp:${clientKey}`);
        if (!rate.allowed) {
          sendError(res, 429, "RATE_LIMITED", "Too many OTP requests. Try again later.", true);
          return;
        }
        const body = await readJsonBody(req);
        const channel = body.channel === "email" ? "email" : "mobile";
        const target = String(body.target ?? "");
        const issued = deps.otp.issueChallenge({ channel, target });
        if (!issued.ok) {
          sendError(res, 429, issued.code, "Please wait before requesting another OTP.", true);
          return;
        }
        // Never leak plaintext OTP in HTTP response
        sendJson(
          res,
          200,
          { challenge_id: issued.challenge_id, expires_at_ms: issued.expires_at_ms },
          "private, no-store",
        );
        return;
      }

      // 6. Scoped Redacted Guest Tracking
      if (method === "GET" && path.startsWith("/v1/tracking/")) {
        const token = decodeURIComponent(path.slice("/v1/tracking/".length));
        const result = deps.tracking.getTrackingByGuestToken(token);
        if (!result.ok) {
          sendError(res, 404, result.code, "Tracking link is invalid or expired.", false);
          return;
        }
        sendJson(res, 200, result.data, "private, no-store");
        return;
      }

      // 7. Staff Admin Courier Policy (RBAC + Optimistic Concurrency)
      const adminPolicyMatch = /^\/v1\/admin\/courier-policies\/([^/]+)$/.exec(path);
      if (adminPolicyMatch && method === "PATCH" && deps.courierPolicies) {
        const principal = deps.resolveStaffPrincipal?.(req) ?? null;
        if (!principal || !hasPermission(principal, "shipping.manage")) {
          sendError(res, 403, "FORBIDDEN", "Missing shipping.manage permission or MFA.", false);
          return;
        }
        const serviceId = decodeURIComponent(adminPolicyMatch[1]!);
        const existing = deps.courierPolicies.find((p) => p.provider_service_id === serviceId);
        if (!existing) {
          sendError(res, 404, "COURIER_NOT_FOUND", "Courier service not found.", false);
          return;
        }
        const body = await readJsonBody(req);
        const parsed = CourierPolicyPatchSchema.safeParse(body);
        if (!parsed.success) {
          sendError(res, 422, "VALIDATION_ERROR", "Invalid courier policy update payload.", false);
          return;
        }
        if (parsed.data.expected_version !== existing.version) {
          sendError(res, 409, "POLICY_VERSION_CONFLICT", "Courier policy was updated concurrently.", true);
          return;
        }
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
        sendJson(res, 200, { policy: existing }, "private, no-store");
        return;
      }

      sendError(res, 404, "NOT_FOUND", "Route not found.", false);
    } catch (err) {
      if (err instanceof HttpRequestError) {
        sendError(res, err.statusCode, err.code, err.message, err.retryable);
        return;
      }
      sendError(res, 500, "INTERNAL_ERROR", "An unexpected error occurred.", true);
    }
  });
}
