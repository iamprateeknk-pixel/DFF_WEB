import { describe, expect, it } from "vitest";
import { BrandedTrackingService } from "./tracking-service.js";
import { NotificationAndSupportService } from "../crm/notification-support-service.js";

describe("Phase 6 Tracking Timeline (T09) & Consent-Aware Notifications (T13)", () => {
  it("handles split parcels, duplicate/out-of-order events without regressing delivered, and signed guest token expiry (T09)", () => {
    const tracking = new BrandedTrackingService("track_secret_test");

    tracking.registerParcel({
      parcel_id: "pcl_A",
      order_id: "ord_500",
      carrier_name: "Delhivery Surface",
      awb_number: "DLV001",
      recipient_city_state: "Jaipur, Rajasthan",
    });
    tracking.registerParcel({
      parcel_id: "pcl_B",
      order_id: "ord_500",
      carrier_name: "XpressBees",
      awb_number: "XPB002",
      recipient_city_state: "Jaipur, Rajasthan",
    });

    // Delivered arrives first, then a late out-of-order in_transit event arrives
    const e1 = tracking.ingestEvent({
      parcel_id: "pcl_A",
      provider_event_key: "ev_delivered",
      status: "delivered",
      description: "Delivered to recipient",
      occurred_at: "2026-12-16T12:00:00Z",
    });
    const eDup = tracking.ingestEvent({
      parcel_id: "pcl_A",
      provider_event_key: "ev_delivered",
      status: "delivered",
      description: "Delivered to recipient",
      occurred_at: "2026-12-16T12:00:00Z",
    });
    const eLate = tracking.ingestEvent({
      parcel_id: "pcl_A",
      provider_event_key: "ev_transit_old",
      status: "in_transit",
      description: "Departed Jaipur hub",
      occurred_at: "2026-12-16T06:00:00Z",
    });

    expect(e1).toEqual({ ok: true, deduplicated: false });
    expect(eDup).toEqual({ ok: true, deduplicated: true });
    expect(eLate).toEqual({ ok: true, deduplicated: false });

    const token = tracking.createGuestToken("ord_500", 50_000);
    const view = tracking.getTrackingByGuestToken(token, 10_000);
    expect(view.ok).toBe(true);
    if (view.ok) {
      expect(view.data.parcels).toHaveLength(2);
      const pclA = view.data.parcels.find((p) => p.parcel_id === "pcl_A");
      expect(pclA?.current_status).toBe("delivered"); // Terminal state preserved
      expect(pclA?.events.map((e) => e.status)).toEqual(["in_transit", "delivered"]); // Chronological
    }

    // Expired & tampered tokens denied
    expect(tracking.getTrackingByGuestToken(token, 99_999)).toEqual({
      ok: false,
      code: "TOKEN_EXPIRED",
    });
    expect(tracking.getTrackingByGuestToken(`${token}tampered`, 10_000)).toEqual({
      ok: false,
      code: "INVALID_TOKEN",
    });
  });

  it("deduplicates transactional alerts and suppresses opted-out marketing notifications (T13)", () => {
    const comms = new NotificationAndSupportService();
    comms.setMarketingOptOut("cust_9", true);

    const tx1 = comms.dispatchNotification({
      dedup_key: "ord_500::confirmed",
      customer_id: "cust_9",
      channel: "aisensy_whatsapp",
      category: "transactional",
      template_id: "dff_order_confirmed_v1",
    });
    const tx2 = comms.dispatchNotification({
      dedup_key: "ord_500::confirmed",
      customer_id: "cust_9",
      channel: "aisensy_whatsapp",
      category: "transactional",
      template_id: "dff_order_confirmed_v1",
    });
    const mkt = comms.dispatchNotification({
      dedup_key: "camp_diwali::cust_9",
      customer_id: "cust_9",
      channel: "aisensy_whatsapp",
      category: "marketing",
      template_id: "dff_diwali_offer_v1",
    });

    expect(tx1.status).toBe("sent");
    expect(tx2.status).toBe("deduplicated");
    expect(mkt.status).toBe("suppressed_opt_out");
  });
});
