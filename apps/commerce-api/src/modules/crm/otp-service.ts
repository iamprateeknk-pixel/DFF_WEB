import { createHmac, randomInt, randomUUID, timingSafeEqual } from "node:crypto";

/**
 * Phase 3 — Customer OTP Challenge & Verified Identity Engine (V1.3 Section 11, T10)
 * - 3-minute validity (180_000 ms)
 * - Max 5 attempts per challenge
 * - 60-second resend cooldown per normalized identity
 * - Single-use (replay strictly denied)
 * - Never stores or logs plaintext OTP (HMAC-SHA256 hashed with per-challenge salt)
 */

export type OtpChannel = "mobile" | "email";

interface OtpChallengeRecord {
  id: string;
  channel: OtpChannel;
  normalized_target: string;
  otp_hash: string;
  salt: string;
  attempts: number;
  max_attempts: number;
  created_at_ms: number;
  expires_at_ms: number;
  consumed_at_ms: number | null;
}

export class CustomerOtpService {
  private readonly secret: string;
  private readonly ttlMs: number;
  private readonly cooldownMs: number;
  private readonly maxAttempts: number;

  private challenges = new Map<string, OtpChallengeRecord>();
  private lastSentByTarget = new Map<string, number>();

  constructor(options?: {
    secret?: string;
    ttlMs?: number;
    cooldownMs?: number;
    maxAttempts?: number;
  }) {
    this.secret = options?.secret ?? "local-dev-otp-hmac-secret";
    this.ttlMs = options?.ttlMs ?? 3 * 60 * 1000;
    this.cooldownMs = options?.cooldownMs ?? 60 * 1000;
    this.maxAttempts = options?.maxAttempts ?? 5;
  }

  private normalizeTarget(channel: OtpChannel, raw: string): string {
    return channel === "mobile" ? raw.replace(/\D/g, "") : raw.trim().toLowerCase();
  }

  private hashOtp(otp: string, salt: string): string {
    return createHmac("sha256", this.secret).update(`${salt}:${otp}`).digest("hex");
  }

  /**
   * Issues a new 6-digit OTP challenge. Returns plaintext OTP ONLY to the provider adapter
   * (MSG91 / SES) — never to HTTP logs or audit trails.
   */
  issueChallenge(params: {
    channel: OtpChannel;
    target: string;
    now_ms?: number;
  }):
    | { ok: true; challenge_id: string; expires_at_ms: number; otp_for_provider_only: string }
    | { ok: false; code: "RESEND_COOLDOWN"; retry_after_ms: number } {
    const now = params.now_ms ?? Date.now();
    const normalized = this.normalizeTarget(params.channel, params.target);
    const key = `${params.channel}:${normalized}`;

    const lastSent = this.lastSentByTarget.get(key);
    if (lastSent !== undefined && now - lastSent < this.cooldownMs) {
      return {
        ok: false,
        code: "RESEND_COOLDOWN",
        retry_after_ms: this.cooldownMs - (now - lastSent),
      };
    }

    const otp = String(randomInt(100000, 999999));
    const salt = randomUUID();
    const challenge: OtpChallengeRecord = {
      id: randomUUID(),
      channel: params.channel,
      normalized_target: normalized,
      otp_hash: this.hashOtp(otp, salt),
      salt,
      attempts: 0,
      max_attempts: this.maxAttempts,
      created_at_ms: now,
      expires_at_ms: now + this.ttlMs,
      consumed_at_ms: null,
    };

    this.challenges.set(challenge.id, challenge);
    this.lastSentByTarget.set(key, now);

    return {
      ok: true,
      challenge_id: challenge.id,
      expires_at_ms: challenge.expires_at_ms,
      otp_for_provider_only: otp,
    };
  }

  verifyChallenge(params: {
    challenge_id: string;
    otp: string;
    now_ms?: number;
  }):
    | { ok: true; channel: OtpChannel; normalized_target: string }
    | {
        ok: false;
        code: "CHALLENGE_NOT_FOUND" | "OTP_ALREADY_USED" | "OTP_EXPIRED" | "MAX_ATTEMPTS_EXCEEDED" | "OTP_INVALID";
      } {
    const now = params.now_ms ?? Date.now();
    const record = this.challenges.get(params.challenge_id);
    if (!record) return { ok: false, code: "CHALLENGE_NOT_FOUND" };
    if (record.consumed_at_ms !== null) return { ok: false, code: "OTP_ALREADY_USED" };
    if (now > record.expires_at_ms) return { ok: false, code: "OTP_EXPIRED" };
    if (record.attempts >= record.max_attempts) return { ok: false, code: "MAX_ATTEMPTS_EXCEEDED" };

    record.attempts += 1;

    const expected = Buffer.from(record.otp_hash, "utf8");
    const provided = Buffer.from(this.hashOtp(params.otp.trim(), record.salt), "utf8");
    const valid = expected.length === provided.length && timingSafeEqual(expected, provided);

    if (!valid) {
      return { ok: false, code: "OTP_INVALID" };
    }

    record.consumed_at_ms = now;
    return {
      ok: true,
      channel: record.channel,
      normalized_target: record.normalized_target,
    };
  }
}
