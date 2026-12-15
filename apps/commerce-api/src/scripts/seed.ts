import { assertSafeSeedEnvironment, loadExtensionMigrationSql, SYNTHETIC_SEED_FIXTURE } from "./seed-fixture.js";

/**
 * Safe synthetic fixture verification & seed runner (never runs in production).
 */
assertSafeSeedEnvironment(process.env);
const upSql = loadExtensionMigrationSql("up");
const downSql = loadExtensionMigrationSql("down");

console.log(
  JSON.stringify(
    {
      status: "ok",
      message: "Validated DFF extension SQL migrations and synthetic local fixtures.",
      locations_count: SYNTHETIC_SEED_FIXTURE.locations.length,
      categories_count: SYNTHETIC_SEED_FIXTURE.categories.length,
      migration_up_bytes: Buffer.byteLength(upSql, "utf8"),
      migration_down_bytes: Buffer.byteLength(downSql, "utf8"),
    },
    null,
    2,
  ),
);
