import { randomUUID } from "node:crypto";

/**
 * Phase 7 (P1) — Consent-Gated Abandoned Cart Recovery & Contribution Margin Analytics
 * Source: V1.3 Section 14
 * - Abandoned cart recovery targets IDENTIFIED, CONSENTING customers only
 * - Enforces frequency cap, opt-out suppression, deduplication, and order attribution
 * - Contribution Margin = Net Revenue (excl. GST) - COGS - Packaging - Freight - Gateway Fee - Discounts - Ad Cost
 */

export interface AbandonedCartCandidate {
  cart_id: string;
  customer_id: string;
  subtotal_paise: number;
  abandoned_at_ms: number;
  marketing_consented: boolean;
  recovered_order_id?: string | null;
}

export interface AbandonedCartDispatchResult {
  cart_id: string;
  customer_id: string;
  status: "sent" | "suppressed_no_consent" | "suppressed_frequency_cap" | "deduplicated";
  sent_at?: string;
}

export interface OrderProfitInput {
  order_id: string;
  gross_merchandise_excl_tax_paise: number;
  discount_paise: number;
  cogs_paise: number;
  packaging_paise: number;
  freight_paise: number;
  gateway_fee_paise: number;
  ad_cost_paise: number;
}

export interface OrderContributionMargin {
  order_id: string;
  net_revenue_excl_tax_paise: number;
  total_variable_cost_paise: number;
  contribution_margin_paise: number;
  contribution_margin_bps: number; // 10000 bps = 100%
}

export class GrowthAnalyticsService {
  private abandonedCarts = new Map<string, AbandonedCartCandidate>();
  private sentCartIds = new Set<string>();
  private lastSentByCustomerMs = new Map<string, number>();
  private dispatchHistory: AbandonedCartDispatchResult[] = [];
  private orderProfits = new Map<string, OrderContributionMargin>();

  constructor(private readonly frequencyCapMs: number = 24 * 60 * 60 * 1000) {}

  registerAbandonedCart(candidate: AbandonedCartCandidate): void {
    this.abandonedCarts.set(candidate.cart_id, { ...candidate });
  }

  attributeRecovery(cartId: string, orderId: string): boolean {
    const cart = this.abandonedCarts.get(cartId);
    if (!cart) return false;
    cart.recovered_order_id = orderId;
    return true;
  }

  /**
   * Dispatches recovery reminders strictly to consenting customers within frequency caps.
   * Never sends unsolicited reminders to unconsented or guest shoppers (V1.3 Sec 14).
   */
  runRecoveryBatch(nowMs: number = Date.now()): AbandonedCartDispatchResult[] {
    const results: AbandonedCartDispatchResult[] = [];

    for (const cart of this.abandonedCarts.values()) {
      if (cart.recovered_order_id) continue;

      if (this.sentCartIds.has(cart.cart_id)) {
        results.push({
          cart_id: cart.cart_id,
          customer_id: cart.customer_id,
          status: "deduplicated",
        });
        continue;
      }

      if (!cart.marketing_consented) {
        const res: AbandonedCartDispatchResult = {
          cart_id: cart.cart_id,
          customer_id: cart.customer_id,
          status: "suppressed_no_consent",
        };
        this.dispatchHistory.push(res);
        results.push(res);
        continue;
      }

      const lastSent = this.lastSentByCustomerMs.get(cart.customer_id);
      if (lastSent !== undefined && nowMs - lastSent < this.frequencyCapMs) {
        const res: AbandonedCartDispatchResult = {
          cart_id: cart.cart_id,
          customer_id: cart.customer_id,
          status: "suppressed_frequency_cap",
        };
        this.dispatchHistory.push(res);
        results.push(res);
        continue;
      }

      this.sentCartIds.add(cart.cart_id);
      this.lastSentByCustomerMs.set(cart.customer_id, nowMs);
      const res: AbandonedCartDispatchResult = {
        cart_id: cart.cart_id,
        customer_id: cart.customer_id,
        status: "sent",
        sent_at: new Date(nowMs).toISOString(),
      };
      this.dispatchHistory.push(res);
      results.push(res);
    }

    return results;
  }

  listAbandonedCarts(): Array<AbandonedCartCandidate & { reminder_sent: boolean }> {
    return [...this.abandonedCarts.values()].map((c) => ({
      ...c,
      reminder_sent: this.sentCartIds.has(c.cart_id),
    }));
  }

  /** Computes exact integer-paise contribution margin excluding GST (V1.3 Sec 14). */
  recordOrderProfit(input: OrderProfitInput): OrderContributionMargin {
    const netRev = Math.max(0, input.gross_merchandise_excl_tax_paise - input.discount_paise);
    const totalVarCost =
      input.cogs_paise +
      input.packaging_paise +
      input.freight_paise +
      input.gateway_fee_paise +
      input.ad_cost_paise;
    const margin = netRev - totalVarCost;
    const marginBps = netRev > 0 ? Math.round((margin * 10000) / netRev) : 0;

    const record: OrderContributionMargin = {
      order_id: input.order_id || `ORD-${randomUUID().slice(0, 6)}`,
      net_revenue_excl_tax_paise: netRev,
      total_variable_cost_paise: totalVarCost,
      contribution_margin_paise: margin,
      contribution_margin_bps: marginBps,
    };
    this.orderProfits.set(record.order_id, record);
    return { ...record };
  }

  getProfitSummary(): {
    orders_analyzed: number;
    total_net_revenue_excl_tax_paise: number;
    total_variable_cost_paise: number;
    total_contribution_margin_paise: number;
    average_margin_bps: number;
    orders: OrderContributionMargin[];
  } {
    const orders = [...this.orderProfits.values()];
    const totalRev = orders.reduce((s, o) => s + o.net_revenue_excl_tax_paise, 0);
    const totalCost = orders.reduce((s, o) => s + o.total_variable_cost_paise, 0);
    const totalMargin = totalRev - totalCost;
    const avgBps = totalRev > 0 ? Math.round((totalMargin * 10000) / totalRev) : 0;

    return {
      orders_analyzed: orders.length,
      total_net_revenue_excl_tax_paise: totalRev,
      total_variable_cost_paise: totalCost,
      total_contribution_margin_paise: totalMargin,
      average_margin_bps: avgBps,
      orders,
    };
  }
}
