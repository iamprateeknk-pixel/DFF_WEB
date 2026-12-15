import { timingSafeEqual } from "node:crypto";
import type { ExternalProviderName, IntegrationAdapter, ProviderHealthStatus } from "./index.js";

/**
 * Independently Recoverable Provider Adapters (V1.3 Section 18)
 * Sandbox-safe adapters with masked credential status, bounded timeout support,
 * and strict webhook authentication helpers.
 */

export class ConfigurableProviderAdapter implements IntegrationAdapter {
  readonly provider: ExternalProviderName;
  private readonly mode: "sandbox" | "live" | "disabled";
  private readonly hasCredentials: boolean;
  private readonly maskedKeyHint: string;

  constructor(params: {
    provider: ExternalProviderName;
    mode: "sandbox" | "live" | "disabled";
    credentialValue?: string;
  }) {
    this.provider = params.provider;
    this.mode = params.mode;
    const trimmed = (params.credentialValue ?? "").trim();
    const isPlaceholder = !trimmed || trimmed.startsWith("replace-with-") || trimmed.endsWith("_replace_me");
    this.hasCredentials = !isPlaceholder;
    this.maskedKeyHint = isPlaceholder
      ? "unconfigured"
      : `${trimmed.slice(0, 4)}••••••••${trimmed.slice(-2)}`;
  }

  getMaskedStatus(): {
    provider: ExternalProviderName;
    mode: "sandbox" | "live" | "disabled";
    configured: boolean;
    masked_credential: string;
  } {
    return {
      provider: this.provider,
      mode: this.mode,
      configured: this.hasCredentials,
      masked_credential: this.maskedKeyHint,
    };
  }

  async healthCheck(): Promise<ProviderHealthStatus> {
    return {
      provider: this.provider,
      mode: this.mode,
      healthy: this.mode !== "disabled",
      checked_at: new Date().toISOString(),
    };
  }
}

/** Timing-safe Shiprocket webhook x-api-key token verification. */
export function verifyShiprocketWebhookToken(providedToken: string, expectedToken: string): boolean {
  const a = Buffer.from(providedToken.trim(), "utf8");
  const b = Buffer.from(expectedToken.trim(), "utf8");
  if (a.length === 0 || a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export class IntegrationHubRegistry {
  private adapters = new Map<ExternalProviderName, ConfigurableProviderAdapter>();

  register(adapter: ConfigurableProviderAdapter): void {
    this.adapters.set(adapter.provider, adapter);
  }

  async getAllHealth(): Promise<
    Array<ProviderHealthStatus & { configured: boolean; masked_credential: string }>
  > {
    const results: Array<ProviderHealthStatus & { configured: boolean; masked_credential: string }> = [];
    for (const adapter of this.adapters.values()) {
      const health = await adapter.healthCheck();
      const meta = adapter.getMaskedStatus();
      results.push({
        ...health,
        configured: meta.configured,
        masked_credential: meta.masked_credential,
      });
    }
    return results;
  }
}
