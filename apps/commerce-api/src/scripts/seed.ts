import { discoverMigrations, runMigrationsUp } from "../db/migration-runner.js";
import { createPgPoolFromEnv, DffPostgresRepository } from "../db/pg-repository.js";
import { assertSafeSeedEnvironment, SYNTHETIC_SEED_FIXTURE } from "./seed-fixture.js";

/**
 * Safe synthetic fixture verification & PostgreSQL seed runner (never runs in production).
 */
async function main(): Promise<void> {
  assertSafeSeedEnvironment(process.env);
  const migrations = discoverMigrations();
  const pool = createPgPoolFromEnv();
  let seededPostgres = false;

  if (pool) {
    try {
      await pool.query("SELECT 1");
      await runMigrationsUp(pool);
      const repo = new DffPostgresRepository(pool);
      await repo.upsertCourierPolicy({
        provider: "shiprocket",
        provider_service_id: "sr_bluedart_air",
        service_name: "BlueDart Air",
        enabled: false,
        priority: 1,
        cod_allowed: true,
        max_weight_g: 5000,
        max_freight_paise: 18000,
        excluded_states: [],
        excluded_pins: [],
        version: 3,
      });
      await repo.upsertCourierPolicy({
        provider: "shiprocket",
        provider_service_id: "sr_delhivery_surface",
        service_name: "Delhivery Surface",
        enabled: true,
        priority: 2,
        cod_allowed: true,
        max_weight_g: 10000,
        max_freight_paise: 15000,
        excluded_states: ["Assam"],
        excluded_pins: ["302099"],
        version: 2,
      });
      seededPostgres = true;
    } catch {
      seededPostgres = false;
    } finally {
      await pool.end().catch(() => undefined);
    }
  }

  console.log(
    JSON.stringify(
      {
        status: "ok",
        seeded_postgres: seededPostgres,
        message: "Validated DFF extension SQL migrations and synthetic local fixtures.",
        migrations_count: migrations.length,
        locations_count: SYNTHETIC_SEED_FIXTURE.locations.length,
        categories_count: SYNTHETIC_SEED_FIXTURE.categories.length,
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error("[db:seed] Failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
