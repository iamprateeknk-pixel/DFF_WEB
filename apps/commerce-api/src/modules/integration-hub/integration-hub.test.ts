import { describe, expect, it } from "vitest";
import { DurableOutboxWorker } from "./outbox-worker.js";
import { CatalogueService } from "../catalogue/catalogue-service.js";
import { runCatalogueCsvImport } from "../catalogue/csv-import.js";
import {
  ConfigurableProviderAdapter,
  IntegrationHubRegistry,
  verifyShiprocketWebhookToken,
} from "../../integrations/adapters.js";
import { assertSafeSeedEnvironment, SYNTHETIC_SEED_FIXTURE } from "../../scripts/seed-fixture.js";

describe("Integration Hub — Outbox DLQ/Replay, CSV Bulk Import, Provider Adapters & Seed Safety", () => {
  it("retries failed outbox events with bounded exponential backoff, moves to DLQ, and replays cleanly", async () => {
    const worker = new DurableOutboxWorker({ baseBackoffMs: 1_000, maxBackoffMs: 10_000 });
    const ev = worker.enqueue({
      event_type: "order.confirmed",
      correlation_id: "corr_1",
      payload: { order_id: "ord_1" },
      max_attempts: 3,
      now_ms: 1_000,
    });

    // 3 failures -> moves to dead_letter
    const failHandler = async () => {
      throw new Error("AISENSY_503");
    };
    expect(await worker.processDue(failHandler, 1_000)).toEqual({ dispatched: 0, retried: 1, deadLettered: 0 });
    expect(await worker.processDue(failHandler, 2_500)).toEqual({ dispatched: 0, retried: 1, deadLettered: 0 });
    expect(await worker.processDue(failHandler, 10_000)).toEqual({ dispatched: 0, retried: 0, deadLettered: 1 });
    expect(worker.getEvent(ev.id)?.state).toBe("dead_letter");

    // Controlled operator replay -> succeeds
    expect(worker.replayDeadLetter(ev.id, 20_000)).toBe(true);
    const ok = await worker.processDue(async () => {}, 20_000);
    expect(ok).toEqual({ dispatched: 1, retried: 0, deadLettered: 0 });
    expect(worker.getEvent(ev.id)?.state).toBe("dispatched");
  });

  it("validates CSV bulk import in dry-run, catches duplicate SKUs & bad weights, and imports valid rows as draft", () => {
    const cat = new CatalogueService([
      { id: "cat_almonds", slug: "almonds", name: "Almonds", parent_id: null, visible: true },
    ]);

    const csv = [
      "sku,name,slug,category_id,label,net_weight_g,gross_weight_g,mrp_paise,price_paise,hsn_code,gst_rate_bps",
      "DFF-CAL-250G,California Almonds,california-almonds,cat_almonds,250 g,250,290,34000,29900,08021200,500",
      "DFF-CAL-250G,Duplicate Almond,dup-almond,cat_almonds,250 g,250,290,34000,29900,08021200,500",
      "DFF-BAD-WT,Bad Weight Nut,bad-wt,cat_almonds,250 g,250,200,34000,29900,08021200,500",
    ].join("\n");

    const dry = runCatalogueCsvImport({ csv_text: csv, catalogue: cat, dry_run: true });
    expect(dry.total_rows).toBe(3);
    expect(dry.valid_rows).toBe(1);
    expect(dry.imported_rows).toBe(0);
    expect(dry.errors).toHaveLength(2);

    const applied = runCatalogueCsvImport({ csv_text: csv, catalogue: cat, dry_run: false });
    expect(applied.imported_rows).toBe(1);
    // Imported items start as draft (not immediately public until reviewed)
    expect(cat.listPublishedProducts()).toHaveLength(0);
    expect(cat.getVariantById("var_dff-cal-250g")?.product.status).toBe("draft");
  });

  it("masks credentials in IntegrationHub, verifies Shiprocket tokens, and blocks seeding in production", async () => {
    const hub = new IntegrationHubRegistry();
    hub.register(
      new ConfigurableProviderAdapter({
        provider: "razorpay",
        mode: "sandbox",
        credentialValue: "rzp_test_1234567890",
      }),
    );
    hub.register(
      new ConfigurableProviderAdapter({
        provider: "logic-erp",
        mode: "disabled",
        credentialValue: "replace-with-key",
      }),
    );

    const health = await hub.getAllHealth();
    const rzp = health.find((h) => h.provider === "razorpay");
    expect(rzp?.configured).toBe(true);
    expect(rzp?.masked_credential).toBe("rzp_••••••••90");
    expect(rzp?.masked_credential).not.toContain("12345678");

    expect(verifyShiprocketWebhookToken("sr_tok_valid", "sr_tok_valid")).toBe(true);
    expect(verifyShiprocketWebhookToken("sr_tok_bad", "sr_tok_valid")).toBe(false);

    expect(SYNTHETIC_SEED_FIXTURE.locations).toHaveLength(7); // 1 HQ + 4 Jaipur + 2 Jodhpur
    expect(() => assertSafeSeedEnvironment({ NODE_ENV: "production" })).toThrow(
      "SEED_BLOCKED_IN_PRODUCTION",
    );
  });
});
