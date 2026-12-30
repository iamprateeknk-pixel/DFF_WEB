import type { CourierPolicyRule, CourierProvider } from "@dff/contracts";
import type { ShiprocketServiceabilityPort } from "../../modules/checkout/checkout-service.js";
import {
  filterEligibleCouriers,
  type ProviderCourierQuote,
} from "../../modules/fulfillment/courier-policy.js";
import type { BrandedTrackingService } from "../../modules/fulfillment/tracking-service.js";
import { BlueDartCourierAdapter } from "./bluedart-adapter.js";
import { DelhiveryCourierAdapter } from "./delhivery-adapter.js";
import { ShipmozoCourierAdapter } from "./shipmozo-adapter.js";
import { ShiprocketCourierAdapter } from "./shiprocket-adapter.js";
import type {
  CourierProviderAdapter,
  CourierRateOption,
  CourierRateQuery,
  CreatedShipmentResult,
  CreateShipmentRequest,
  LiveTrackingResult,
  PickupScheduleResult,
} from "./types.js";

/**
 * Multi-Courier Orchestrator (Blue Dart, Delhivery, Shiprocket, Shipmozo)
 * - Aggregates live/sandbox quotes across all 4 providers in parallel
 * - Enforces DFF Local Courier Allow/Deny Policy (T05) on every quote & dispatch
 * - Creates packing manifests, AWBs & labels on the selected provider
 * - Syncs live tracking & normalizes webhooks directly into customer BrandedTrackingService
 */
export class MultiCourierOrchestrator implements ShiprocketServiceabilityPort {
  private readonly adapters = new Map<CourierProvider, CourierProviderAdapter>();
  private readonly shipmentsByAwb = new Map<
    string,
    CreatedShipmentResult & { parcel_id?: string; pickup?: PickupScheduleResult }
  >();

  constructor(adapters?: CourierProviderAdapter[]) {
    const defaults: CourierProviderAdapter[] = adapters ?? [
      new ShiprocketCourierAdapter({
        email: process.env.SHIPROCKET_EMAIL,
        password: process.env.SHIPROCKET_PASSWORD,
        webhookToken: process.env.SHIPROCKET_WEBHOOK_TOKEN,
      }),
      new ShipmozoCourierAdapter({
        publicKey: process.env.SHIPMOZO_PUBLIC_KEY,
        privateKey: process.env.SHIPMOZO_PRIVATE_KEY,
        webhookToken: process.env.SHIPMOZO_WEBHOOK_TOKEN,
      }),
      new DelhiveryCourierAdapter({
        apiToken: process.env.DELHIVERY_API_TOKEN,
        pickupLocationName: process.env.DELHIVERY_PICKUP_LOCATION,
        webhookToken: process.env.DELHIVERY_WEBHOOK_TOKEN,
      }),
      new BlueDartCourierAdapter({
        loginId: process.env.BLUEDART_LOGIN_ID,
        licenceKey: process.env.BLUEDART_LICENCE_KEY,
        customerCode: process.env.BLUEDART_CUSTOMER_CODE,
        jwtToken: process.env.BLUEDART_JWT_TOKEN,
        webhookToken: process.env.BLUEDART_WEBHOOK_TOKEN,
      }),
    ];

    for (const adapter of defaults) {
      this.adapters.set(adapter.provider, adapter);
    }
  }

  getAdapter(provider: CourierProvider): CourierProviderAdapter | undefined {
    return this.adapters.get(provider);
  }

  listProviders(): Array<{ provider: CourierProvider; mode: "live" | "sandbox" }> {
    return [...this.adapters.values()].map((a) => ({
      provider: a.provider,
      mode: a.isLiveConfigured() ? "live" : "sandbox",
    }));
  }

  /**
   * Implements ShiprocketServiceabilityPort for CheckoutPaymentService.
   * Queries all 4 courier providers concurrently; throws only if ALL providers fail/timeout (T04).
   */
  async fetchQuotes(params: {
    pickup_pin: string;
    delivery_pin: string;
    gross_weight_g: number;
  }): Promise<ProviderCourierQuote[]> {
    const all = await this.fetchAllProviderRates({
      pickup_pin: params.pickup_pin,
      delivery_pin: params.delivery_pin,
      gross_weight_g: params.gross_weight_g,
    });
    return all;
  }

  async fetchAllProviderRates(query: CourierRateQuery): Promise<CourierRateOption[]> {
    const list = [...this.adapters.values()];
    const settled = await Promise.allSettled(list.map((adapter) => adapter.fetchRates(query)));

    const combined: CourierRateOption[] = [];
    let successCount = 0;
    for (const res of settled) {
      if (res.status === "fulfilled") {
        successCount += 1;
        combined.push(...res.value);
      }
    }

    if (successCount === 0) {
      throw new Error("ALL_COURIER_PROVIDERS_UNAVAILABLE");
    }

    return combined;
  }

  /**
   * Compares live rates across Blue Dart, Delhivery, Shiprocket, and Shipmozo,
   * hard-filtered by DFF's local courier allow/deny policy (T05).
   */
  async compareEligibleRates(params: {
    pickup_pin: string;
    delivery_pin: string;
    delivery_state: string;
    gross_weight_g: number;
    payment_preference: "prepaid" | "cod";
    policies: ReadonlyArray<CourierPolicyRule>;
  }): Promise<{
    all_quotes: CourierRateOption[];
    eligible_quotes: CourierRateOption[];
    recommended: CourierRateOption | null;
  }> {
    const allQuotes = await this.fetchAllProviderRates({
      pickup_pin: params.pickup_pin,
      delivery_pin: params.delivery_pin,
      gross_weight_g: params.gross_weight_g,
      cod: params.payment_preference === "cod",
    });

    const filtered = filterEligibleCouriers(allQuotes, params.policies, {
      destination_pin: params.delivery_pin,
      destination_state: params.delivery_state,
      gross_weight_g: params.gross_weight_g,
      payment_preference: params.payment_preference,
    });

    const byId = new Map(allQuotes.map((q) => [q.provider_service_id, q]));
    const eligibleQuotes = filtered
      .map((f) => byId.get(f.provider_service_id))
      .filter((x): x is CourierRateOption => Boolean(x));

    return {
      all_quotes: allQuotes,
      eligible_quotes: eligibleQuotes,
      recommended: eligibleQuotes[0] ?? null,
    };
  }

  /** Resolves provider from a courier_service_id using policy rules or service prefix */
  resolveProviderForService(
    serviceId: string,
    policies: ReadonlyArray<CourierPolicyRule>,
  ): CourierProvider {
    const rule = policies.find((p) => p.provider_service_id === serviceId);
    if (rule) return rule.provider;
    if (serviceId.startsWith("bd_")) return "bluedart";
    if (serviceId.startsWith("dlv_")) return "delhivery";
    if (serviceId.startsWith("smz_")) return "shipmozo";
    return "shiprocket";
  }

  /** Creates packing manifest, shipment order, AWB & label URL on the chosen provider */
  async createShipmentAndAwb(
    provider: CourierProvider,
    req: CreateShipmentRequest,
    parcelId?: string,
  ): Promise<CreatedShipmentResult> {
    const adapter = this.adapters.get(provider);
    if (!adapter) {
      throw new Error(`UNKNOWN_COURIER_PROVIDER:${provider}`);
    }
    const created = await adapter.createShipmentAndAwb(req);
    this.shipmentsByAwb.set(created.awb_number, { ...created, parcel_id: parcelId });
    return created;
  }

  async schedulePickup(
    provider: CourierProvider,
    awbNumber: string,
    pickupDateIso?: string,
  ): Promise<PickupScheduleResult> {
    const adapter = this.adapters.get(provider);
    if (!adapter) throw new Error(`UNKNOWN_COURIER_PROVIDER:${provider}`);
    const pickup = await adapter.schedulePickup(awbNumber, pickupDateIso);
    const existing = this.shipmentsByAwb.get(awbNumber);
    if (existing) existing.pickup = pickup;
    return pickup;
  }

  getShipmentByAwb(awbNumber: string) {
    return this.shipmentsByAwb.get(awbNumber) ?? null;
  }

  /**
   * Pulls live tracking checkpoints from Blue Dart / Delhivery / Shiprocket / Shipmozo
   * and ingests them into BrandedTrackingService so customers see live updates on `/track`.
   */
  async syncLiveTracking(params: {
    provider: CourierProvider;
    awb_number: string;
    parcel_id?: string;
    trackingService?: BrandedTrackingService;
  }): Promise<{ tracking: LiveTrackingResult; ingested_count: number }> {
    const adapter = this.adapters.get(params.provider);
    if (!adapter) throw new Error(`UNKNOWN_COURIER_PROVIDER:${params.provider}`);

    const tracking = await adapter.fetchLiveTracking(params.awb_number);
    let ingestedCount = 0;

    if (params.trackingService && params.parcel_id) {
      for (const cp of tracking.checkpoints) {
        const res = params.trackingService.ingestEvent({
          parcel_id: params.parcel_id,
          provider_event_key: cp.provider_event_id,
          status: cp.status,
          description: `${cp.raw_message} (${cp.location})`,
          occurred_at: cp.occurred_at,
        });
        if (res.ok && !res.deduplicated) ingestedCount += 1;
      }
    }

    return { tracking, ingested_count: ingestedCount };
  }

  /** Verifies and normalizes an inbound tracking webhook from any of the 4 providers */
  ingestWebhook(
    provider: CourierProvider,
    headers: Record<string, string | string[] | undefined>,
    payload: Record<string, unknown>,
  ) {
    const adapter = this.adapters.get(provider);
    if (!adapter) {
      return { ok: false as const, code: "INVALID_PAYLOAD" as const };
    }
    return adapter.normalizeWebhook(headers, payload);
  }
}
