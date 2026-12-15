import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Repeatable DFF Extension Migration & Synthetic Seed CLI Helper (V1.3 Annex 05).
 * Validates SQL migration presence and prints/executes safe SQL statements without
 * ever shipping demo data into production environments.
 */

export function loadExtensionMigrationSql(direction: "up" | "down"): string {
  const fileName =
    direction === "up" ? "0001_dff_extensions_up.sql" : "0001_dff_extensions_down.sql";
  const filePath = resolve(process.cwd(), "migrations", fileName);
  return readFileSync(filePath, "utf8");
}

export function assertSafeSeedEnvironment(env: Record<string, string | undefined>): void {
  if (env.NODE_ENV === "production" || env.APP_ENV === "production") {
    throw new Error("SEED_BLOCKED_IN_PRODUCTION: Synthetic fixtures must never be seeded into production.");
  }
}

export const SYNTHETIC_SEED_FIXTURE = {
  locations: [
    { code: "JPR_HQ", name: "Central Fulfillment Warehouse (Jaipur)", pin: "302001", type: "warehouse" },
    { code: "JPR_S1", name: "Dry Fruit Farm — Jaipur Store 1", pin: "302001", type: "store" },
    { code: "JPR_S2", name: "Dry Fruit Farm — Jaipur Store 2", pin: "302015", type: "store" },
    { code: "JPR_S3", name: "Dry Fruit Farm — Jaipur Store 3", pin: "302017", type: "store" },
    { code: "JPR_S4", name: "Dry Fruit Farm — Jaipur Store 4", pin: "302021", type: "store" },
    { code: "JDH_S1", name: "Dry Fruit Farm — Jodhpur Store 1", pin: "342001", type: "store" },
    { code: "JDH_S2", name: "Dry Fruit Farm — Jodhpur Store 2", pin: "342003", type: "store" },
  ],
  categories: [
    { id: "cat_almonds", slug: "almonds", name: "Almonds", parent_id: null, visible: true },
    { id: "cat_cashews", slug: "cashews", name: "Cashews", parent_id: null, visible: true },
    { id: "cat_walnuts", slug: "walnuts", name: "Walnuts", parent_id: null, visible: true },
    { id: "cat_dates", slug: "dates-figs", name: "Dates & Figs", parent_id: null, visible: true },
  ],
} as const;
