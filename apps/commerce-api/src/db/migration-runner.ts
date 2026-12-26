import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Repeatable Transactional SQL Migration Runner for DFF Extensions (V1.3 Annex 03 & 05).
 * Discovers ordered *_up.sql and *_down.sql migrations, tracks applied SHA-256 checksums
 * in dff_schema_migrations, and executes inside BEGIN/COMMIT transactions.
 */

const DEFAULT_MIGRATIONS_DIR = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../migrations",
);

export interface SqlQueryResult<TRow = Record<string, unknown>> {
  rows: TRow[];
  rowCount?: number | null;
}

export interface SqlQueryable {
  query<TRow = Record<string, unknown>>(
    text: string,
    values?: ReadonlyArray<unknown>,
  ): Promise<SqlQueryResult<TRow>>;
}

export interface MigrationPair {
  id: string; // e.g. "0001_dff_extensions"
  upFile: string;
  downFile: string;
  upSql: string;
  downSql: string;
  checksumSha256: string;
}

export function discoverMigrations(migrationsDir?: string): MigrationPair[] {
  const dir = migrationsDir ?? DEFAULT_MIGRATIONS_DIR;
  const files = readdirSync(dir).sort();
  const upFiles = files.filter((f) => f.endsWith("_up.sql"));

  return upFiles.map((upFile) => {
    const id = upFile.slice(0, -"_up.sql".length);
    const downFile = `${id}_down.sql`;
    const upSql = readFileSync(resolve(dir, upFile), "utf8");
    const downSql = files.includes(downFile)
      ? readFileSync(resolve(dir, downFile), "utf8")
      : "";
    const checksumSha256 = createHash("sha256").update(upSql, "utf8").digest("hex");
    return {
      id,
      upFile,
      downFile,
      upSql,
      downSql,
      checksumSha256,
    };
  });
}

export async function ensureMigrationsTable(db: SqlQueryable): Promise<void> {
  await db.query(`
    CREATE TABLE IF NOT EXISTS dff_schema_migrations (
      migration_id TEXT PRIMARY KEY,
      checksum_sha256 TEXT NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
}

export async function runMigrationsUp(
  db: SqlQueryable,
  migrationsDir?: string,
): Promise<{ applied: string[]; skipped: string[] }> {
  const migrations = discoverMigrations(migrationsDir);
  await ensureMigrationsTable(db);

  const existing = await db.query<{ migration_id: string; checksum_sha256: string }>(
    "SELECT migration_id, checksum_sha256 FROM dff_schema_migrations ORDER BY migration_id ASC",
  );
  const existingMap = new Map(existing.rows.map((r) => [r.migration_id, r.checksum_sha256]));

  const applied: string[] = [];
  const skipped: string[] = [];

  for (const m of migrations) {
    const recordedHash = existingMap.get(m.id);
    if (recordedHash) {
      if (recordedHash !== m.checksumSha256) {
        throw new Error(
          `MIGRATION_CHECKSUM_MISMATCH: ${m.id} expected ${recordedHash} but file hashes to ${m.checksumSha256}`,
        );
      }
      skipped.push(m.id);
      continue;
    }

    await db.query("BEGIN");
    try {
      await db.query(m.upSql);
      await db.query(
        "INSERT INTO dff_schema_migrations (migration_id, checksum_sha256) VALUES ($1, $2)",
        [m.id, m.checksumSha256],
      );
      await db.query("COMMIT");
      applied.push(m.id);
    } catch (err) {
      await db.query("ROLLBACK");
      throw err;
    }
  }

  return { applied, skipped };
}

export async function runMigrationDownLast(
  db: SqlQueryable,
  migrationsDir?: string,
): Promise<{ rolledBack: string | null }> {
  const migrations = discoverMigrations(migrationsDir);
  await ensureMigrationsTable(db);

  const existing = await db.query<{ migration_id: string }>(
    "SELECT migration_id FROM dff_schema_migrations ORDER BY migration_id DESC LIMIT 1",
  );
  const latest = existing.rows[0];
  if (!latest) {
    return { rolledBack: null };
  }

  const pair = migrations.find((m) => m.id === latest.migration_id);
  if (!pair || !pair.downSql.trim()) {
    throw new Error(`MIGRATION_DOWN_MISSING: ${latest.migration_id}`);
  }

  await db.query("BEGIN");
  try {
    await db.query(pair.downSql);
    await db.query("DELETE FROM dff_schema_migrations WHERE migration_id = $1", [pair.id]);
    await db.query("COMMIT");
    return { rolledBack: pair.id };
  } catch (err) {
    await db.query("ROLLBACK");
    throw err;
  }
}
