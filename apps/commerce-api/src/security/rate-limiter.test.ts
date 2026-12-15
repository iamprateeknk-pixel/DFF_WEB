import { describe, expect, it } from "vitest";
import { SlidingWindowRateLimiter } from "./rate-limiter.js";

describe("SlidingWindowRateLimiter (OTP & Coupon Abuse Protection)", () => {
  it("blocks requests exceeding window limit and resets after window elapses", () => {
    const limiter = new SlidingWindowRateLimiter(3, 60_000);

    expect(limiter.check("ip_1", 1_000).allowed).toBe(true);
    expect(limiter.check("ip_1", 2_000).allowed).toBe(true);
    expect(limiter.check("ip_1", 3_000).allowed).toBe(true);

    const blocked = limiter.check("ip_1", 4_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterMs).toBeGreaterThan(0);

    // Independent client key is unaffected
    expect(limiter.check("ip_2", 4_000).allowed).toBe(true);

    // After 60s window passes, ip_1 is allowed again
    expect(limiter.check("ip_1", 62_000).allowed).toBe(true);
  });
});
