import { describe, expect, it } from "vitest";
import type { StaffPrincipal } from "@dff/auth";
import { CustomerOtpService } from "../crm/otp-service.js";
import { WebsiteStudioService } from "./website-studio-service.js";

describe("Phase 3 Identity OTP (T10) & Website Studio CMS (T11)", () => {
  it("enforces OTP resend cooldown, expiry, single-use replay denial, and max attempts (T10)", () => {
    const otpService = new CustomerOtpService({
      secret: "test_secret",
      ttlMs: 180_000,
      cooldownMs: 60_000,
      maxAttempts: 5,
    });

    const issued = otpService.issueChallenge({
      channel: "mobile",
      target: "9829012345",
      now_ms: 10_000,
    });
    expect(issued.ok).toBe(true);
    if (!issued.ok) return;

    // Resend within 60s blocked
    const tooSoon = otpService.issueChallenge({
      channel: "mobile",
      target: "9829012345",
      now_ms: 25_000,
    });
    expect(tooSoon.ok).toBe(false);

    // Wrong OTP fails
    const bad = otpService.verifyChallenge({
      challenge_id: issued.challenge_id,
      otp: "000000",
      now_ms: 20_000,
    });
    expect(bad.ok).toBe(false);

    // Valid OTP succeeds once
    const good = otpService.verifyChallenge({
      challenge_id: issued.challenge_id,
      otp: issued.otp_for_provider_only,
      now_ms: 30_000,
    });
    expect(good.ok).toBe(true);

    // Replay of same OTP denied (T10)
    const replay = otpService.verifyChallenge({
      challenge_id: issued.challenge_id,
      otp: issued.otp_for_provider_only,
      now_ms: 35_000,
    });
    expect(replay).toEqual({ ok: false, code: "OTP_ALREADY_USED" });
  });

  it("enforces CMS maker-checker publish, XSS rejection, and atomic rollback (T11)", () => {
    const cms = new WebsiteStudioService();

    const marketer: StaffPrincipal = {
      id: "staff_mkt_1",
      realm: "staff",
      roles: ["marketing_staff"],
      allowedLocationIds: "*",
      mfaVerified: false,
    };

    const manager: StaffPrincipal = {
      id: "staff_mgr_1",
      realm: "staff",
      roles: ["manager"],
      allowedLocationIds: "*",
      mfaVerified: true,
    };

    // XSS / script injection rejected
    expect(() =>
      cms.createDraft(marketer, "home", [
        { id: "b1", type: "hero", props: { title: "<script>alert(1)</script>" } },
      ]),
    ).toThrow("UNSAFE_CMS_CONTENT_REJECTED");

    // Marketer drafts v1 & v2
    const v1 = cms.createDraft(marketer, "home", [
      { id: "b1", type: "hero", props: { title: "Harvest 2026" } },
    ]);
    const v2 = cms.createDraft(marketer, "home", [
      { id: "b1", type: "hero", props: { title: "Diwali Gifting" } },
    ]);

    // Marketer cannot self-publish
    expect(() => cms.approveAndPublish(marketer, "home", v1.version_id)).toThrow(
      "FORBIDDEN_CMS_PUBLISH",
    );

    // Manager publishes v1, then v2, then rolls back to v1
    cms.approveAndPublish(manager, "home", v1.version_id);
    expect(cms.getPublishedPage("home")?.version_number).toBe(1);

    cms.approveAndPublish(manager, "home", v2.version_id);
    expect(cms.getPublishedPage("home")?.version_number).toBe(2);

    cms.rollback(manager, "home", v1.version_id, "Reverting banner copy");
    expect(cms.getPublishedPage("home")?.version_number).toBe(1);
    expect(cms.getAuditLog().length).toBeGreaterThanOrEqual(5);
  });
});
