import { describe, expect, it } from "vitest";
import { dffColors } from "@dff/design-tokens";
import { contrastRatio, formatUtcToIst, getStatusTone, meetsWcagAA } from "./index.js";

describe("@dff/ui WCAG 2.2 Contrast, IST Formatting & Status Tones", () => {
  it("validates Modern Heritage Commerce V3 brand token contrast rules (V1.3 Sec 03)", () => {
    // Primary navy on ivory & white passes AA/AAA easily
    expect(meetsWcagAA(dffColors.brandNavy, dffColors.ivory)).toBe(true);
    expect(meetsWcagAA(dffColors.brandNavy, dffColors.white)).toBe(true);
    // Gold on dark navy passes AA
    expect(meetsWcagAA(dffColors.brandGold, dffColors.brandNavy)).toBe(true);
    // Gold as tiny body text on light ivory does NOT pass AA (per spec warning)
    expect(meetsWcagAA(dffColors.brandGold, dffColors.ivory, false)).toBe(false);
    expect(contrastRatio("#020515", "#FFFFFF")).toBeGreaterThan(18);
  });

  it("formats UTC ISO timestamps to IST and maps commerce status tones", () => {
    const formatted = formatUtcToIst("2026-12-15T12:00:00Z");
    expect(formatted).toContain("IST");
    expect(formatted).toContain("2026");

    expect(getStatusTone("delivered")).toBe("success");
    expect(getStatusTone("quarantined")).toBe("warning");
    expect(getStatusTone("unserviceable")).toBe("danger");
  });
});
