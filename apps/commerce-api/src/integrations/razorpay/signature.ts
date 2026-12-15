import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Server-Side Razorpay Signature Verification (V1.3 Section 08 & ADR-0003).
 * Always uses the server-held razorpay_order_id — never trust client-supplied order IDs.
 */
export function verifyRazorpayPaymentSignature(params: {
  serverRazorpayOrderId: string;
  razorpayPaymentId: string;
  providedSignatureHex: string;
  webhookOrKeySecret: string;
}): boolean {
  const payload = `${params.serverRazorpayOrderId}|${params.razorpayPaymentId}`;
  const expectedHex = createHmac("sha256", params.webhookOrKeySecret)
    .update(payload)
    .digest("hex");

  const expectedBuf = Buffer.from(expectedHex, "utf8");
  const providedBuf = Buffer.from(params.providedSignatureHex.trim(), "utf8");

  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }

  return timingSafeEqual(expectedBuf, providedBuf);
}

/**
 * Raw-Body Razorpay Webhook Verification (V1.3 Section 18).
 */
export function verifyRazorpayWebhookSignature(params: {
  rawBody: string | Buffer;
  providedSignatureHex: string;
  webhookSecret: string;
}): boolean {
  const expectedHex = createHmac("sha256", params.webhookSecret)
    .update(params.rawBody)
    .digest("hex");

  const expectedBuf = Buffer.from(expectedHex, "utf8");
  const providedBuf = Buffer.from(params.providedSignatureHex.trim(), "utf8");

  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }

  return timingSafeEqual(expectedBuf, providedBuf);
}
