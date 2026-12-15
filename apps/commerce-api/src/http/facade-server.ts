import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { randomUUID } from "node:crypto";
import type { ApiErrorEnvelope } from "@dff/contracts";
import { IndianPinSchema } from "@dff/validation";
import type { CatalogueService } from "../modules/catalogue/catalogue-service.js";
import type { CheckoutPaymentService } from "../modules/checkout/checkout-service.js";
import type { BrandedTrackingService } from "../modules/fulfillment/tracking-service.js";

/**
 * Phase 8 — Hardened HTTP REST Facade Server (V1.3 Sections 17, 19, 20)
 * - Security headers on every response (nosniff, DENY, strict-origin-when-cross-origin)
 * - Cache-Control: private, no-store on checkout & tracking endpoints
 * - Uniform ApiErrorEnvelope with request_id (no stack traces)
 * - Zero PIN requirement on GET /v1/products and GET /v1/search (T01)
 */

export interface FacadeDeps {
  catalogue: CatalogueService;
  checkout: CheckoutPaymentService;
  tracking: BrandedTrackingService;
  isReady?: () => boolean;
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

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : {};
}

export function createCommerceFacadeServer(deps: FacadeDeps): Server {
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      const method = req.method ?? "GET";

      if (method === "GET" && url.pathname === "/health") {
        sendJson(res, 200, { status: "ok" }, "no-store");
        return;
      }

      if (method === "GET" && url.pathname === "/ready") {
        const ready = deps.isReady ? deps.isReady() : true;
        if (!ready) {
          sendError(res, 503, "DEPENDENCY_UNAVAILABLE", "Service is not ready.", true);
          return;
        }
        sendJson(res, 200, { status: "ready" }, "no-store");
        return;
      }

      if (method === "GET" && url.pathname === "/v1/products") {
        const category = url.searchParams.get("category") ?? undefined;
        sendJson(
          res,
          200,
          { products: deps.catalogue.listPublishedProducts(category) },
          "public, max-age=60",
        );
        return;
      }

      if (method === "GET" && url.pathname === "/v1/search") {
        const q = url.searchParams.get("q") ?? "";
        sendJson(
          res,
          200,
          { query: q, products: deps.catalogue.searchPublished(q) },
          "public, max-age=30",
        );
        return;
      }

      if (method === "POST" && url.pathname === "/v1/checkout/quote") {
        const body = (await readJsonBody(req)) as {
          cart?: Parameters<CheckoutPaymentService["createQuote"]>[0]["cart"];
          delivery_pin?: string;
          delivery_state?: string;
          payment_preference?: "prepaid" | "cod";
        };

        const pinCheck = IndianPinSchema.safeParse(body.delivery_pin ?? "");
        if (!pinCheck.success || !body.cart) {
          sendError(res, 422, "VALIDATION_ERROR", "Valid cart and 6-digit PIN are required.", false);
          return;
        }

        const quote = await deps.checkout.createQuote({
          cart: body.cart,
          delivery_pin: pinCheck.data,
          delivery_state: body.delivery_state ?? "Rajasthan",
          payment_preference: body.payment_preference ?? "prepaid",
        });
        sendJson(res, 200, quote, "private, no-store");
        return;
      }

      if (method === "GET" && url.pathname.startsWith("/v1/tracking/")) {
        const token = decodeURIComponent(url.pathname.slice("/v1/tracking/".length));
        const result = deps.tracking.getTrackingByGuestToken(token);
        if (!result.ok) {
          sendError(res, 404, result.code, "Tracking link is invalid or expired.", false);
          return;
        }
        sendJson(res, 200, result.data, "private, no-store");
        return;
      }

      sendError(res, 404, "NOT_FOUND", "Route not found.", false);
    } catch {
      sendError(res, 500, "INTERNAL_ERROR", "An unexpected error occurred.", true);
    }
  });
}
