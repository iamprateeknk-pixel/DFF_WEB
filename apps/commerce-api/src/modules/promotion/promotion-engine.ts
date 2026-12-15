import { allocateDiscountPaise, type AllocatedLineDiscount, type EligibleLineItem } from "./discount-allocator.js";

/**
 * Phase 2 — Server-Authoritative Promotion & Coupon Engine (V1.3 Sections 26–27, C01–C12)
 * Enforces schedules (UTC), visibility isolation, min spend, max cap, stacking group,
 * and atomic final-use reservation to prevent concurrent cap over-redemption (C07).
 */

export interface PromotionRule {
  id: string;
  code: string;
  type: "percentage" | "fixed" | "free_shipping";
  value: number; // bps for percentage (e.g. 1000 = 10%), paise for fixed, 0 for free_shipping
  min_spend_paise: number;
  max_discount_paise: number | null;
  visibility: "public" | "private";
  allowed_customer_ids?: string[];
  stacking_group: string;
  priority: number;
  status: "draft" | "approved" | "active" | "paused" | "expired";
  starts_at: string; // UTC ISO
  ends_at: string; // UTC ISO
  max_total_uses: number | null;
  max_uses_per_customer: number | null;
  creative: {
    mode: "with-image" | "text-only";
    headline: string;
    terms: string;
    desktop_image_ref?: string;
    mobile_image_ref?: string;
    alt_text?: string;
  };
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

export interface PromotionRejection {
  ok: false;
  code:
    | "COUPON_NOT_FOUND"
    | "COUPON_INACTIVE"
    | "COUPON_EXPIRED"
    | "COUPON_NOT_ELIGIBLE"
    | "MIN_SPEND_NOT_MET"
    | "USAGE_LIMIT_REACHED"
    | "STACKING_CONFLICT";
  message: string;
}

export class PromotionEngine {
  private rules = new Map<string, PromotionRule>();
  private totalUses = new Map<string, number>(); // promotion_id -> reserved + consumed count
  private customerUses = new Map<string, number>(); // `${promotion_id}::${customer_id}` -> count

  upsertRule(rule: PromotionRule): void {
    this.rules.set(rule.code.trim().toUpperCase(), structuredClone(rule));
  }

  /** Emergency pause immediately blocks new redemptions (C12). */
  pauseRule(code: string): boolean {
    const rule = this.rules.get(code.trim().toUpperCase());
    if (!rule) return false;
    rule.status = "paused";
    rule.version += 1;
    return true;
  }

  /** Lists only active, in-schedule public offers (never leaks private offers — C05). */
  listPublicActiveOffers(now: Date = new Date()): PromotionRule[] {
    const nowMs = now.getTime();
    return [...this.rules.values()]
      .filter((r) => r.status === "active" && r.visibility === "public")
      .filter((r) => nowMs >= Date.parse(r.starts_at) && nowMs <= Date.parse(r.ends_at))
      .sort((a, b) => a.priority - b.priority)
      .map((r) => structuredClone(r));
  }

  evaluate(params: {
    code: string;
    customer_id?: string | null;
    lines: ReadonlyArray<EligibleLineItem>;
    existing_stacking_groups?: string[];
    now?: Date;
  }): PromotionEvaluationResult | PromotionRejection {
    const normalized = params.code.trim().toUpperCase();
    const rule = this.rules.get(normalized);
    if (!rule) {
      return { ok: false, code: "COUPON_NOT_FOUND", message: "Coupon code is invalid." };
    }

    if (rule.status !== "active") {
      return { ok: false, code: "COUPON_INACTIVE", message: "Coupon is currently not active." };
    }

    const nowMs = (params.now ?? new Date()).getTime();
    if (nowMs < Date.parse(rule.starts_at) || nowMs > Date.parse(rule.ends_at)) {
      return { ok: false, code: "COUPON_EXPIRED", message: "Coupon is outside its validity window." };
    }

    if (
      rule.visibility === "private" &&
      rule.allowed_customer_ids &&
      rule.allowed_customer_ids.length > 0 &&
      (!params.customer_id || !rule.allowed_customer_ids.includes(params.customer_id))
    ) {
      return {
        ok: false,
        code: "COUPON_NOT_ELIGIBLE",
        message: "This private offer is not eligible for your account.",
      };
    }

    if (params.existing_stacking_groups?.includes(rule.stacking_group)) {
      return {
        ok: false,
        code: "STACKING_CONFLICT",
        message: "This coupon cannot be combined with an already applied offer.",
      };
    }

    const totalEligible = params.lines.reduce((s, l) => s + l.eligible_subtotal_paise, 0);
    if (totalEligible < rule.min_spend_paise) {
      return {
        ok: false,
        code: "MIN_SPEND_NOT_MET",
        message: `Minimum order value of ₹${(rule.min_spend_paise / 100).toFixed(2)} required.`,
      };
    }

    const usedTotal = this.totalUses.get(rule.id) ?? 0;
    if (rule.max_total_uses !== null && usedTotal >= rule.max_total_uses) {
      return { ok: false, code: "USAGE_LIMIT_REACHED", message: "Coupon usage limit has been reached." };
    }

    if (params.customer_id && rule.max_uses_per_customer !== null) {
      const custKey = `${rule.id}::${params.customer_id}`;
      const custUsed = this.customerUses.get(custKey) ?? 0;
      if (custUsed >= rule.max_uses_per_customer) {
        return {
          ok: false,
          code: "USAGE_LIMIT_REACHED",
          message: "You have already used this coupon the maximum number of times.",
        };
      }
    }

    let rawDiscount = 0;
    if (rule.type === "percentage") {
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
