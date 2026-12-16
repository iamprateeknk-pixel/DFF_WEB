import { allocateDiscountPaise, type AllocatedLineDiscount, type EligibleLineItem } from "./discount-allocator.js";

/**
 * Phase 2/3 — Server-Authoritative Promotion, C03 Visual Creative & Telemetry Engine
 * (V1.3 Sections 26–27, C01–C12)
 */

export type PromotionPlacement =
  | "announcement"
  | "homepage"
  | "category"
  | "product"
  | "cart"
  | "checkout"
  | "account_rewards";

export interface PromotionCreative {
  mode: "with-image" | "text-only";
  headline: string;
  terms: string;
  desktop_image_ref?: string;
  mobile_image_ref?: string;
  alt_text?: string;
  focal_point_x?: number; // 0-100% (C03)
  focal_point_y?: number; // 0-100% (C03)
  crop_desktop?: string; // e.g. "16:5"
  crop_mobile?: string; // e.g. "4:3"
  cta_label?: string;
  bg_hex?: string;
  text_hex?: string;
}

export interface PromotionRule {
  id: string;
  code: string;
  type: "percentage" | "fixed" | "free_shipping" | "first_order" | "bundle_qty";
  value: number; // bps for percentage/first_order/bundle_qty, paise for fixed, 0 for free_shipping
  min_spend_paise: number;
  max_discount_paise: number | null;
  min_quantity?: number;
  eligible_payment_method?: "prepaid" | "cod" | "any";
  visibility: "public" | "private";
  placements?: PromotionPlacement[];
  allowed_customer_ids?: string[];
  stacking_group: string;
  priority: number;
  status: "draft" | "approved" | "active" | "paused" | "expired";
  starts_at: string; // UTC ISO
  ends_at: string; // UTC ISO
  max_total_uses: number | null;
  max_uses_per_customer: number | null;
  creative: PromotionCreative;
  version: number;
}

export interface PromotionEvaluationResult {
  ok: true;
  promotion_id: string;
  promotion_version: number;
  code: string;
  discount_paise: number;
  free_shipping: boolean;
  line_allocations: AllocatedLineDiscount[];
}

export type PromotionRejectionCode =
  | "COUPON_NOT_FOUND"
  | "COUPON_INACTIVE"
  | "COUPON_EXPIRED"
  | "COUPON_NOT_ELIGIBLE"
  | "MIN_SPEND_NOT_MET"
  | "USAGE_LIMIT_REACHED"
  | "STACKING_CONFLICT";

export interface PromotionRejection {
  ok: false;
  code: PromotionRejectionCode;
  message: string;
}

export interface PromotionTelemetryReport {
  code: string;
  status: PromotionRule["status"];
  visibility: PromotionRule["visibility"];
  impressions: number;
  code_copies: number;
  apply_attempts: number;
  rejections_by_reason: Record<string, number>;
  redeemed_orders: number;
  discount_cost_paise: number;
}

export class PromotionEngine {
  private rules = new Map<string, PromotionRule>();
  private totalUses = new Map<string, number>();
  private customerUses = new Map<string, number>();
  private telemetry = new Map<string, PromotionTelemetryReport>();

  private ensureTelemetry(rule: PromotionRule): PromotionTelemetryReport {
    const key = rule.code.trim().toUpperCase();
    const existing = this.telemetry.get(key);
    if (existing) {
      existing.status = rule.status;
      existing.visibility = rule.visibility;
      return existing;
    }
    const created: PromotionTelemetryReport = {
      code: key,
      status: rule.status,
      visibility: rule.visibility,
      impressions: 0,
      code_copies: 0,
      apply_attempts: 0,
      rejections_by_reason: {},
      redeemed_orders: 0,
      discount_cost_paise: 0,
    };
    this.telemetry.set(key, created);
    return created;
  }

  upsertRule(rule: PromotionRule): PromotionRule {
    const normalized = {
      ...structuredClone(rule),
      code: rule.code.trim().toUpperCase(),
    };
    this.rules.set(normalized.code, normalized);
    this.ensureTelemetry(normalized);
    return structuredClone(normalized);
  }

  publishRule(code: string): PromotionRule | null {
    const rule = this.rules.get(code.trim().toUpperCase());
    if (!rule) return null;
    rule.status = "active";
    rule.version += 1;
    this.ensureTelemetry(rule);
    return structuredClone(rule);
  }

  /** Emergency pause immediately blocks new redemptions (C12). */
  pauseRule(code: string): boolean {
    const rule = this.rules.get(code.trim().toUpperCase());
    if (!rule) return false;
    rule.status = "paused";
    rule.version += 1;
    this.ensureTelemetry(rule);
    return true;
  }

  listAllRules(): PromotionRule[] {
    return [...this.rules.values()]
      .sort((a, b) => a.priority - b.priority)
      .map((r) => structuredClone(r));
  }

  /** Lists only active, in-schedule public offers (never leaks private offers — C05). */
  listPublicActiveOffers(now: Date = new Date(), placement?: PromotionPlacement): PromotionRule[] {
    const nowMs = now.getTime();
    return [...this.rules.values()]
      .filter((r) => r.status === "active" && r.visibility === "public")
      .filter((r) => nowMs >= Date.parse(r.starts_at) && nowMs <= Date.parse(r.ends_at))
      .filter((r) => !placement || !r.placements || r.placements.includes(placement))
      .sort((a, b) => a.priority - b.priority)
      .map((r) => structuredClone(r));
  }

  recordImpression(code: string): void {
    const rule = this.rules.get(code.trim().toUpperCase());
    if (!rule) return;
    this.ensureTelemetry(rule).impressions += 1;
  }

  recordCopy(code: string): void {
    const rule = this.rules.get(code.trim().toUpperCase());
    if (!rule) return;
    this.ensureTelemetry(rule).code_copies += 1;
  }

  recordConfirmedRedemption(code: string, discountPaise: number): void {
    const rule = this.rules.get(code.trim().toUpperCase());
    if (!rule) return;
    const t = this.ensureTelemetry(rule);
    t.redeemed_orders += 1;
    t.discount_cost_paise += Math.max(0, discountPaise);
  }

  getCampaignReports(): PromotionTelemetryReport[] {
    for (const rule of this.rules.values()) {
      this.ensureTelemetry(rule);
    }
    return [...this.telemetry.values()].map((r) => structuredClone(r));
  }

  evaluate(params: {
    code: string;
    customer_id?: string | null;
    lines: ReadonlyArray<EligibleLineItem>;
    total_quantity?: number;
    payment_method?: "prepaid" | "cod";
    existing_stacking_groups?: string[];
    now?: Date;
  }): PromotionEvaluationResult | PromotionRejection {
    const normalized = params.code.trim().toUpperCase();
    const rule = this.rules.get(normalized);
    if (!rule) {
      return { ok: false, code: "COUPON_NOT_FOUND", message: "Coupon code is invalid." };
    }

    const report = this.ensureTelemetry(rule);
    report.apply_attempts += 1;
    const reject = (code: PromotionRejectionCode, message: string): PromotionRejection => {
      report.rejections_by_reason[code] = (report.rejections_by_reason[code] ?? 0) + 1;
      return { ok: false, code, message };
    };

    if (rule.status !== "active") {
      return reject("COUPON_INACTIVE", "Coupon is currently not active.");
    }

    const nowMs = (params.now ?? new Date()).getTime();
    if (nowMs < Date.parse(rule.starts_at) || nowMs > Date.parse(rule.ends_at)) {
      return reject("COUPON_EXPIRED", "Coupon is outside its validity window.");
    }

    if (
      rule.visibility === "private" &&
      rule.allowed_customer_ids &&
      rule.allowed_customer_ids.length > 0 &&
      (!params.customer_id || !rule.allowed_customer_ids.includes(params.customer_id))
    ) {
      return reject("COUPON_NOT_ELIGIBLE", "This private offer is not eligible for your account.");
    }

    if (
      rule.eligible_payment_method &&
      rule.eligible_payment_method !== "any" &&
      params.payment_method &&
      rule.eligible_payment_method !== params.payment_method
    ) {
      return reject(
        "COUPON_NOT_ELIGIBLE",
        `Coupon is valid only on ${rule.eligible_payment_method} orders.`,
      );
    }

    if (rule.min_quantity && (params.total_quantity ?? params.lines.length) < rule.min_quantity) {
      return reject(
        "COUPON_NOT_ELIGIBLE",
        `Minimum ${rule.min_quantity} pack units required for this bundle offer.`,
      );
    }

    if (params.existing_stacking_groups?.includes(rule.stacking_group)) {
      return reject(
        "STACKING_CONFLICT",
        "This coupon cannot be combined with an already applied offer.",
      );
    }

    const totalEligible = params.lines.reduce((s, l) => s + l.eligible_subtotal_paise, 0);
    if (totalEligible < rule.min_spend_paise) {
      return reject(
        "MIN_SPEND_NOT_MET",
        `Minimum order value of ₹${(rule.min_spend_paise / 100).toFixed(2)} required.`,
      );
    }

    const usedTotal = this.totalUses.get(rule.id) ?? 0;
    if (rule.max_total_uses !== null && usedTotal >= rule.max_total_uses) {
      return reject("USAGE_LIMIT_REACHED", "Coupon usage limit has been reached.");
    }

    if (params.customer_id && rule.max_uses_per_customer !== null) {
      const custKey = `${rule.id}::${params.customer_id}`;
      const custUsed = this.customerUses.get(custKey) ?? 0;
      if (custUsed >= rule.max_uses_per_customer) {
        return reject(
          "USAGE_LIMIT_REACHED",
          "You have already used this coupon the maximum number of times.",
        );
      }
    }

    let rawDiscount = 0;
    if (rule.type === "percentage" || rule.type === "first_order" || rule.type === "bundle_qty") {
      rawDiscount = Math.round((totalEligible * rule.value) / 10000);
    } else if (rule.type === "fixed") {
      rawDiscount = rule.value;
    }

    if (rule.max_discount_paise !== null) {
      rawDiscount = Math.min(rawDiscount, rule.max_discount_paise);
    }
    const cappedDiscount = Math.min(rawDiscount, totalEligible);
    const line_allocations = allocateDiscountPaise(params.lines, cappedDiscount);

    return {
      ok: true,
      promotion_id: rule.id,
      promotion_version: rule.version,
      code: rule.code,
      discount_paise: line_allocations.reduce((s, a) => s + a.discount_paise, 0),
      free_shipping: rule.type === "free_shipping",
      line_allocations,
    };
  }

  /**
   * Atomically reserves one usage slot for a coupon (prevents concurrent final-use race C07).
   */
  reserveUsage(code: string, customerId?: string | null): boolean {
    const rule = this.rules.get(code.trim().toUpperCase());
    if (!rule || rule.status !== "active") return false;

    const usedTotal = this.totalUses.get(rule.id) ?? 0;
    if (rule.max_total_uses !== null && usedTotal >= rule.max_total_uses) {
      return false;
    }

    if (customerId && rule.max_uses_per_customer !== null) {
      const custKey = `${rule.id}::${customerId}`;
      const custUsed = this.customerUses.get(custKey) ?? 0;
      if (custUsed >= rule.max_uses_per_customer) {
        return false;
      }
      this.customerUses.set(custKey, custUsed + 1);
    }

    this.totalUses.set(rule.id, usedTotal + 1);
    return true;
  }

  releaseUsage(code: string, customerId?: string | null): void {
    const rule = this.rules.get(code.trim().toUpperCase());
    if (!rule) return;
    const usedTotal = this.totalUses.get(rule.id) ?? 0;
    this.totalUses.set(rule.id, Math.max(0, usedTotal - 1));
    if (customerId) {
      const custKey = `${rule.id}::${customerId}`;
      const custUsed = this.customerUses.get(custKey) ?? 0;
      this.customerUses.set(custKey, Math.max(0, custUsed - 1));
    }
  }
}
