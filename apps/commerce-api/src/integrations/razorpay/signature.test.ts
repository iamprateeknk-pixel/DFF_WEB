import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
} from "./signature.js";

describe("Razorpay Server-Side Signature Verification (T07)", () => {
  const secret = "test_razorpay_secret_key";

  it("accepts valid payment signature computed with server-held order ID", () => {
    const orderId = "order_P0Test123";
    const paymentId = "pay_P0Test456";
    const sig = createHmac("sha256", secret).update(`${orderId}|${paymentId}`).digest("hex");

    expect(
      verifyRazorpayPaymentSignature({
        serverRazorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        providedSignatureHex: sig,
        webhookOrKeySecret: secret,
      }),
    ).toBe(true);
  });

  it("rejects tampered payment signature or mismatched server order ID", () => {
    const sig = createHmac("sha256", secret)
      .update("order_ClientTampered|pay_P0Test456")
      .digest("hex");

    expect(
      verifyRazorpayPaymentSignature({
        serverRazorpayOrderId: "order_ServerAuthoritative",
        razorpayPaymentId: "pay_P0Test456",
        providedSignatureHex: sig,
        webhookOrKeySecret: secret,
      }),
    ).toBe(false);
  });

  it("verifies raw-body webhook HMAC signature", () => {
    const rawBody = JSON.stringify({ event: "payment.captured", payload: { id: "pay_1" } });
    const sig = createHmac("sha256", secret).update(rawBody).digest("hex");

    expect(
      verifyRazorpayWebhookSignature({
        rawBody,
        providedSignatureHex: sig,
        webhookSecret: secret,
      }),
    ).toBe(true);
  });
});
