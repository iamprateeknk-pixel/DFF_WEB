import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  discoverMigrations,
  runMigrationDownLast,
  runMigrationsUp,
  type SqlQueryable,
  type SqlQueryResult,
} from "./migration-runner.js";
import { DffPostgresRepository } from "./pg-repository.js";
import { AuditTrailService } from "../modules/audit/audit-service.js";

class RecordingMockSqlDb implements SqlQueryable {
  public readonly queries: Array<{ text: string; values: ReadonlyArray<unknown> | undefined }> = [];
  private applied = new Map<string, string>();

  async query<TRow = Record<string, unknown>>(
    text: string,
    values?: ReadonlyArray<unknown>,
  ): Promise<SqlQueryResult<TRow>> {
    this.queries.push({ text, values });
    const normalized = text.trim();

    if (normalized.startsWith("SELECT migration_id, checksum_sha256 FROM dff_schema_migrations")) {
      const rows = [...this.applied.entries()].map(([migration_id, checksum_sha256]) => ({
        migration_id,
        checksum_sha256,
      })) as unknown as TRow[];
      return { rows, rowCount: rows.length };
    }

    if (normalized.startsWith("SELECT migration_id FROM dff_schema_migrations ORDER BY migration_id DESC")) {
      const ids = [...this.applied.keys()].sort().reverse();
      const rows = ids.length > 0 ? ([{ migration_id: ids[0]! }] as unknown as TRow[]) : [];
      return { rows, rowCount: rows.length };
    }

    if (normalized.startsWith("INSERT INTO dff_schema_migrations")) {
      this.applied.set(String(values?.[0]), String(values?.[1]));
      return { rows: [], rowCount: 1 };
    }

    if (normalized.startsWith("DELETE FROM dff_schema_migrations")) {
      this.applied.delete(String(values?.[0]));
      return { rows: [], rowCount: 1 };
    }

    if (normalized.includes("FROM dff_courier_service")) {
      return {
        rows: [
          {
            provider: "shiprocket",
            provider_service_id: "sr_delhivery_surface",
            service_name: "Delhivery Surface",
            enabled: true,
            priority: 2,
            cod_allowed: true,
            max_weight_g: 10000,
            max_freight_paise: "15000",
            excluded_states: ["Assam"],
            excluded_pins: ["302099"],
            version: "4",
          },
        ] as unknown as TRow[],
        rowCount: 1,
      };
    }

    return { rows: [], rowCount: 0 };
  }

  tamperChecksum(migrationId: string, badHash: string): void {
    this.applied.set(migrationId, badHash);
  }
}

describe("DFF SQL Migration Runner, Postgres Repository & Append-Only Audit Trail", () => {
  const migrationsDir = resolve(__dirname, "../../migrations");

  it("discovers ordered UP/DOWN migrations (0001..0004) and applies/skips/rolls back transactionally", async () => {
    const pairs = discoverMigrations(migrationsDir);
    expect(pairs.map((p) => p.id)).toEqual([
      "0001_dff_extensions",
      "0002_dff_growth_and_docs",
      "0003_dff_marketplace_hub",
      "0004_dff_invexa_billing",
    ]);
    for (const pair of pairs) {
      expect(pair.upSql.length).toBeGreaterThan(200);
      expect(pair.downSql.length).toBeGreaterThan(50);
    }

    const db = new RecordingMockSqlDb();
    const firstRun = await runMigrationsUp(db, migrationsDir);
    expect(firstRun.applied).toEqual([
      "0001_dff_extensions",
      "0002_dff_growth_and_docs",
      "0003_dff_marketplace_hub",
      "0004_dff_invexa_billing",
    ]);
    expect(firstRun.skipped).toEqual([]);

    const secondRun = await runMigrationsUp(db, migrationsDir);
    expect(secondRun.applied).toEqual([]);
    expect(secondRun.skipped).toEqual([
      "0001_dff_extensions",
      "0002_dff_growth_and_docs",
      "0003_dff_marketplace_hub",
      "0004_dff_invexa_billing",
    ]);

    const rolled = await runMigrationDownLast(db, migrationsDir);
    expect(rolled.rolledBack).toBe("0004_dff_invexa_billing");

    db.tamperChecksum("0001_dff_extensions", "tampered_sha256");
    await expect(runMigrationsUp(db, migrationsDir)).rejects.toThrow(/MIGRATION_CHECKSUM_MISMATCH/);
  });

  it("executes strictly parameterized SQL ($1..$n) in DffPostgresRepository without string interpolation", async () => {
    const db = new RecordingMockSqlDb();
    const repo = new DffPostgresRepository(db);

    expect(await repo.ping()).toBe(true);

    const maliciousName = "Delhivery'; DROP TABLE dff_courier_service; --";
    await repo.upsertCourierPolicy({
      provider: "shiprocket",
      provider_service_id: "sr_test",
      service_name: maliciousName,
      enabled: true,
      priority: 1,
      cod_allowed: false,
      max_weight_g: 5000,
      max_freight_paise: 12000,
      excluded_states: [],
      excluded_pins: [],
      version: 1,
    });

    const upsertCall = db.queries.find((q) => q.text.includes("INSERT INTO dff_courier_service"));
    expect(upsertCall).toBeDefined();
    expect(upsertCall!.text).not.toContain("DROP TABLE");
    expect(upsertCall!.values).toContain(maliciousName);

    const listed = await repo.listCourierPolicies();
    expect(listed[0]?.max_freight_paise).toBe(15000);
    expect(listed[0]?.version).toBe(4);
  });

  it("redacts secrets/OTPs/tokens and masks phone/email PII in append-only AuditTrailService (Sec 19)", () => {
    const db = new RecordingMockSqlDb();
    const repo = new DffPostgresRepository(db);
    const audit = new AuditTrailService(repo);

    const ev = audit.record({
      actor_id: "staff_owner_1",
      actor_realm: "staff",
      action: "settings.provider.rotated",
      resource_type: "provider_config",
      resource_id: "razorpay",
      reason: "Scheduled quarterly key rotation",
      before: {
        api_key: "rzp_test_old_secret",
        otp_code: "492811",
        contact_phone: "9829012345",
        contact_email: "owner@dryfruitfarm.in",
      },
      after: {
        api_key: "rzp_test_new_secret",
        mode: "sandbox",
      },
    });

    expect(Object.isFrozen(ev)).toBe(true);
    const before = ev.before_redacted as Record<string, unknown>;
    expect(before.api_key).toBe("[REDACTED]");
    expect(before.otp_code).toBe("[REDACTED]");
    expect(before.contact_phone).toBe("98******45");
    expect(before.contact_email).toBe("o***@dryfruitfarm.in");

    const auditInsert = db.queries.find((q) => q.text.includes("INSERT INTO dff_audit_event"));
    expect(auditInsert).toBeDefined();
    expect(JSON.stringify(auditInsert!.values)).not.toContain("rzp_test_old_secret");
    expect(JSON.stringify(auditInsert!.values)).not.toContain("492811");
  });

  it("persists and hydrates Invexa One parcel & return billing records via strictly parameterized SQL (Migration 0004)", async () => {
    const { InvexaBillingService } = await import("../integrations/invexa/invexa-billing-service.js");
    const db = new RecordingMockSqlDb();
    const repo = new DffPostgresRepository(db);
    const invexa = new InvexaBillingService({ billingEnabled: true, persistence: repo });

    const shipRes = await invexa.billShipment({
      order_id: "DFF-2027-PG01",
      parcel_id: "P1",
      ordered_at: "2027-01-04T10:00:00Z",
      payment_method: "cod",
      customer: {
        name: "PG Persistence Test",
        phone: "9829012345",
        line1: "MI Road",
        city: "Jaipur",
        state: "Rajasthan",
        pincode: "302001",
      },
      carrier: "Delhivery",
      awb: "DLVPG0001",
      lines: [{ line_id: "L1", sku: "DFF-MAMRA-500G", qty: 1, unit_price_paise: 162500 }],
      grand_total_paise: 162500,
    });
    expect(shipRes.ok).toBe(true);
    const delivRes = await invexa.markDelivered("DFF-2027-PG01", "P1");
    expect(delivRes.ok).toBe(true);

    const retRes = await invexa.billReturn({
      return_id: "RET-PG-01",
      order_id: "DFF-2027-PG01",
      parcel_id: "P1",
      lines: [{ line_id: "L1", qty: 1, condition: "good" }],
      reason: "Customer returned unopened",
      refund_method: "bank",
      refund_reference: "UTRPG202701",
    });
    expect(retRes.ok).toBe(true);

    await new Promise((r) => setTimeout(r, 10));

    const parcelUpsert = db.queries.find((q) => q.text.includes("INSERT INTO dff_invexa_parcel_billing"));
    const returnUpsert = db.queries.find((q) => q.text.includes("INSERT INTO dff_invexa_return_billing"));
    expect(parcelUpsert).toBeDefined();
    expect(parcelUpsert!.values?.length).toBe(30);
    expect(parcelUpsert!.values).toContain("WEB/2627/000001");
    expect(returnUpsert).toBeDefined();
    expect(returnUpsert!.values?.length).toBe(24);
    expect(returnUpsert!.values).toContain("WEBC/2627/000001");

    const fresh = new InvexaBillingService({ billingEnabled: true });
    fresh.hydrateFromPersistence({
      parcels: [shipRes.record],
      returns: [retRes.record],
    });
    expect(fresh.getParcelBilling("DFF-2027-PG01", "P1")?.external_number).toBe("WEB/2627/000001");
    expect(fresh.getReturnBilling("RET-PG-01")?.credit_note_number).toBe("WEBC/2627/000001");
  });
});
