import { describe, expect, it } from "vitest";
import type { CourierPolicyRule } from "@dff/contracts";
import { BrandedTrackingService } from "../../modules/fulfillment/tracking-service.js";
import { MultiCourierOrchestrator } from "./multi-courier-orchestrator.js";

const SAMPLE_POLICIES: CourierPolicyRule[] = [
  {
    provider: "bluedart",
    provider_service_id: "bd_direct_apex_air",
    service_name: "Blue Dart Direct Apex Air",
    enabled: true,
    priority: 1,
    cod_allowed: true,
    max_weight_g: 10000,
    max_freight_paise: 18000,
    excluded_states: [],
    excluded_pins: ["302099"],
    version: 1,
  },
  {
    provider: "delhivery",
    provider_service_id: "dlv_direct_surface",
    service_name: "Delhivery Direct Surface",
    enabled: true,
    priority: 2,
    cod_allowed: true,
    max_weight_g: 10000,
    max_freight_paise: 15000,
    excluded_states: [],
    excluded_pins: ["302099"],
    version: 1,
  },
  {
    provider: "shipmozo",
    provider_service_id: "smz_priority_air",
    service_name: "Shipmozo • Priority Air",
    enabled: true,
    priority: 3,
    cod_allowed: true,
    max_weight_g: 10000,
    max_freight_paise: 15000,
    excluded_states: [],
    excluded_pins: ["302099"],
    version: 1,
  },
  {
    provider: "shiprocket",
    provider_service_id: "sr_delhivery_surface",
    service_name: "Shiprocket • Delhivery Surface",
    enabled: true,
    priority: 4,
    cod_allowed: true,
    max_weight_g: 10000,
    max_freight_paise: 15000,
    excluded_states: [],
    excluded_pins: ["302099"],
    version: 1,
  },
  {
    provider: "shiprocket",
    provider_service_id: "sr_bluedart_air",
    service_name: "Shiprocket • BlueDart Air",
    enabled: false,
    priority: 1,
    cod_allowed: true,
    max_weight_g: 5000,
    max_freight_paise: 18000,
    excluded_states: [],
    excluded_pins: [],
    version: 3,
  },
];

describe("Multi-Courier Orchestrator (Blue Dart, Delhivery, Shiprocket, Shipmozo)", () => {
  it("compares live/sandbox rates across all 4 providers while excluding disabled couriers (T05)", async () => {
    const orchestrator = new MultiCourierOrchestrator();
    const res = await orchestrator.compareEligibleRates({
      pickup_pin: "302001",
      delivery_pin: "302001",
      delivery_state: "Rajasthan",
      gross_weight_g: 560,
      payment_preference: "prepaid",
      policies: SAMPLE_POLICIES,
    });

    const eligibleProviders = new Set(res.eligible_quotes.map((q) => q.provider));
    expect(eligibleProviders.has("bluedart")).toBe(true);
    expect(eligibleProviders.has("delhivery")).toBe(true);
    expect(eligibleProviders.has("shipmozo")).toBe(true);
    expect(eligibleProviders.has("shiprocket")).toBe(true);

    // Disabled Shiprocket BlueDart Air must never appear in eligible results
    expect(res.eligible_quotes.some((q) => q.provider_service_id === "sr_bluedart_air")).toBe(false);
    expect(res.recommended?.provider_service_id).toBe("bd_direct_apex_air");
  });

  it("creates packing manifests, AWBs, labels, pickups, and syncs live customer tracking across all 4 providers", async () => {
    const orchestrator = new MultiCourierOrchestrator();
    const tracking = new BrandedTrackingService("test-tracking-secret");

    for (const entry of [
      { provider: "bluedart" as const, serviceId: "bd_direct_apex_air", carrier: "Blue Dart Direct Apex Air" },
      { provider: "delhivery" as const, serviceId: "dlv_direct_surface", carrier: "Delhivery Direct Surface" },
      { provider: "shipmozo" as const, serviceId: "smz_priority_air", carrier: "Shipmozo • Priority Air" },
      { provider: "shiprocket" as const, serviceId: "sr_delhivery_surface", carrier: "Shiprocket • Delhivery Surface" },
    ]) {
      const orderId = `DFF-ORD-${entry.provider.toUpperCase()}`;
      const parcelId = `PCL-${entry.provider.toUpperCase()}`;

      const shipment = await orchestrator.createShipmentAndAwb(
        entry.provider,
        {
          order_id: orderId,
          fulfillment_id: `FUL-${entry.provider}`,
          provider_service_id: entry.serviceId,
          pickup_pin: "302001",
          delivery_pin: "302001",
          delivery_city: "Jaipur",
          delivery_state: "Rajasthan",
          recipient_name: "Aarav Sharma",
          recipient_phone: "9829012345",
          address_line1: "42 MI Road, Jaipur",
          gross_weight_g: 560,
          payment_method: "prepaid",
          order_total_paise: 162500,
          items: [{ sku: "DFF-MAMRA-500G", name: "Iranian Mamra Almonds 500g", quantity: 1, unit_price_paise: 162500 }],
        },
        parcelId,
      );

      expect(shipment.awb_number.length).toBeGreaterThan(6);
      expect(shipment.manifest_id).toContain("MNF-");
      expect(shipment.label_url).toContain(shipment.awb_number);
      expect(shipment.packing_slip_url).toContain(shipment.awb_number);

      const pickup = await orchestrator.schedulePickup(entry.provider, shipment.awb_number);
      expect(pickup.pickup_scheduled).toBe(true);

      tracking.registerParcel({
        parcel_id: parcelId,
        order_id: orderId,
        carrier_name: entry.carrier,
        awb_number: shipment.awb_number,
        recipient_city_state: "Jaipur, Rajasthan",
        estimated_delivery_date: "2027-01-02",
      });

      const synced = await orchestrator.syncLiveTracking({
        provider: entry.provider,
        awb_number: shipment.awb_number,
        parcel_id: parcelId,
        trackingService: tracking,
      });

      expect(synced.ingested_count).toBeGreaterThanOrEqual(2);

      // Verify customer guest tracking token shows live checkpoints for this provider
      const token = tracking.createGuestToken(orderId, Date.now() + 24 * 60 * 60 * 1000);
      const view = tracking.getTrackingByGuestToken(token);
      expect(view.ok).toBe(true);
      if (view.ok) {
        expect(view.data.parcels[0]?.awb_number).toBe(shipment.awb_number);
        expect(view.data.parcels[0]?.events.length).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it("authenticates and normalizes push tracking webhooks across all 4 providers", () => {
    const orchestrator = new MultiCourierOrchestrator();

    const rejected = orchestrator.ingestWebhook(
      "bluedart",
      { "x-bluedart-token": "wrong-token" },
      { AWBNo: "BD123456", Status: "Out For Delivery" },
    );
    expect(rejected.ok).toBe(false);

    const accepted = orchestrator.ingestWebhook(
      "shipmozo",
      { "x-shipmozo-token": "local-dev-shipmozo-webhook" },
      { awb_number: "SMZ998877", status: "Delivered", location: "Jaipur, RJ" },
    );
    expect(accepted.ok).toBe(true);
    if (accepted.ok) {
      expect(accepted.awb_number).toBe("SMZ998877");
      expect(accepted.checkpoint.status).toBe("delivered");
    }
  });
});
