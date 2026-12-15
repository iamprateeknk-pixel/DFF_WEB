import type { CourierPolicyRule } from "@dff/contracts";

export interface ProviderCourierQuote {
  provider_service_id: string;
  service_name: string;
  freight_paise: number;
  eta_days: number;
  cod_supported: boolean;
}

export interface PolicyEvaluationContext {
  destination_pin: string;
  destination_state: string;
  gross_weight_g: number;
  payment_preference: "prepaid" | "cod";
}

/**
 * Local DFF Courier Policy Engine (ADR-0002 / V1.3 Section 07).
 * Hard-filters provider quotes against DFF's authoritative local policy rules.
 * Disabled couriers are NEVER eligible for checkout quotes, fallback, or dispatch AWB.
 */
export function filterEligibleCouriers(
  providerQuotes: ReadonlyArray<ProviderCourierQuote>,
  localPolicies: ReadonlyArray<CourierPolicyRule>,
  context: PolicyEvaluationContext,
): ProviderCourierQuote[] {
  const policyByServiceId = new Map<string, CourierPolicyRule>();
  for (const policy of localPolicies) {
    policyByServiceId.set(policy.provider_service_id, policy);
  }

  const normalizedState = context.destination_state.trim().toLowerCase();

  const eligible: Array<{ quote: ProviderCourierQuote; priority: number }> = [];

  for (const quote of providerQuotes) {
    const policy = policyByServiceId.get(quote.provider_service_id);
    // Deny by default: unknown or disabled courier services are excluded
    if (!policy || !policy.enabled) {
      continue;
    }

    if (policy.excluded_pins.includes(context.destination_pin)) {
      continue;
    }

    if (policy.excluded_states.some((s) => s.trim().toLowerCase() === normalizedState)) {
      continue;
    }

    if (policy.max_weight_g !== null && context.gross_weight_g > policy.max_weight_g) {
      continue;
    }

    if (policy.max_freight_paise !== null && quote.freight_paise > policy.max_freight_paise) {
      continue;
    }

    if (context.payment_preference === "cod" && (!policy.cod_allowed || !quote.cod_supported)) {
      continue;
    }

    eligible.push({ quote, priority: policy.priority });
  }

  // Deterministic ranking: lower priority number first, then lower freight, then faster ETA
  eligible.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    if (a.quote.freight_paise !== b.quote.freight_paise) {
      return a.quote.freight_paise - b.quote.freight_paise;
    }
    return a.quote.eta_days - b.quote.eta_days;
  });

  return eligible.map((entry) => entry.quote);
}
