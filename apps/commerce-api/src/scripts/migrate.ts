import { discoverMigrations, runMigrationDownLast, runMigrationsUp } from "../db/migration-runner.js";
import { createPgPoolFromEnv } from "../db/pg-repository.js";

/**
 * CLI Entrypoint: `pnpm --filter @dff/commerce-api db:migrate` (and `db:migrate:down`).
 * Connects to PostgreSQL via DATABASE_URL when reachable; otherwise validates SQL files & checksums
 * unless `--require-db` is passed (for staging/CI database jobs).
 */
async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const direction = args.includes("down") ? "down" : "up";
  const requireDb = args.includes("--require-db");
  const migrations = discoverMigrations();

  const pool = createPgPoolFromEnv();
  if (pool) {
    try {
      await pool.query("SELECT 1");
      if (direction === "down") {
        const res = await runMigrationDownLast(pool);
        console.log(JSON.stringify({ status: "ok", mode: "postgres", direction, ...res }, null, 2));
      } else {
        const res = await runMigrationsUp(pool);
        console.log(JSON.stringify({ status: "ok", mode: "postgres", direction, ...res }, null, 2));
      }
      await pool.end();
      return;
    } catch (err) {
      await pool.end().catch(() => undefined);
      if (requireDb) {
        throw err;
      }
    }
  } else if (requireDb) {
    throw new Error("DATABASE_URL is required when --require-db is set.");
  }

  console.log(
    JSON.stringify(
      {
        status: "ok",
        mode: "validated_offline_bundle",
        direction,
        migrations: migrations.map((m) => ({
          id: m.id,
          checksum_sha256: m.checksumSha256,
          up_bytes: Buffer.byteLength(m.upSql, "utf8"),
          down_bytes: Buffer.byteLength(m.downSql, "utf8"),
        })),
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error("[db:migrate] Failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
