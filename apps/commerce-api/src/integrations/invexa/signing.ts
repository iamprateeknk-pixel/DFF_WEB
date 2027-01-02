import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Invexa One Request Signing & Verification (Developer Guide v3, Section 4)
 * Headers:
 *   content-type: application/json
 *   x-invexa-timestamp: Unix time in seconds, at most 5 minutes old
 *   x-invexa-signature: sha256= + hex HMAC-SHA256 of `${timestamp}.${rawBody}`
 *
 * Official Test Vector (Section 4):
 *   key = "test-key-do-not-use"
 *   timestamp = "1798700000"
 *   body = '{"return_id":"RET-1"}'
 *   hex = "4cc7b368ef59b285eb5f447afe238b293489ec032abbb64b9113bb3c483a6814"
 */

export function computeInvexaSignatureHex(
  key: string,
  timestampSec: string,
  rawBody: string,
): string {
  return createHmac("sha256", key).update(`${timestampSec}.${rawBody}`).digest("hex");
}

export function buildInvexaSignedHeaders(
  key: string,
  rawBody: string,
  nowMs: number = Date.now(),
): {
  "content-type": "application/json";
  "x-invexa-timestamp": string;
  "x-invexa-signature": string;
} {
  const ts = String(Math.floor(nowMs / 1000));
  const sig = computeInvexaSignatureHex(key, ts, rawBody);
  return {
    "content-type": "application/json",
    "x-invexa-timestamp": ts,
    "x-invexa-signature": `sha256=${sig}`,
  };
}

export function verifyInvexaSignedHeaders(params: {
  key: string;
  timestampHeader: string;
  signatureHeader: string;
  rawBody: string;
  nowMs?: number;
  maxAgeSeconds?: number;
}): { ok: true } | { ok: false; code: "bad_signature" | "old_request" } {
  const tsNum = Number(params.timestampHeader);
  if (!Number.isInteger(tsNum) || tsNum <= 0) {
    return { ok: false, code: "old_request" };
  }
  const nowSec = Math.floor((params.nowMs ?? Date.now()) / 1000);
  const maxAge = params.maxAgeSeconds ?? 300; // 5 minutes per Section 4
  if (Math.abs(nowSec - tsNum) > maxAge) {
    return { ok: false, code: "old_request" };
  }

  const provided = params.signatureHeader.trim();
  if (!provided.startsWith("sha256=")) {
    return { ok: false, code: "bad_signature" };
  }
  const providedHex = provided.slice("sha256=".length);
  const expectedHex = computeInvexaSignatureHex(
    params.key,
    params.timestampHeader.trim(),
    params.rawBody,
  );

  const a = Buffer.from(providedHex, "utf8");
  const b = Buffer.from(expectedHex, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { ok: false, code: "bad_signature" };
  }
  return { ok: true };
}
