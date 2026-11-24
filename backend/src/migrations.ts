import { readFile, readdir } from "node:fs/promises";
import type { Pool } from "pg";

export const migrationDirectory = new URL("../migrations/", import.meta.url);

export async function migrate(pool: Pool) {
  const files = (await readdir(migrationDirectory)).filter((name) => /^\d{4}_[a-z0-9_]+\.sql$/.test(name)).sort();
  for (const name of files) {
    const sql = await readFile(new URL(name, migrationDirectory), "utf8");
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(41902421)");
      const { rows: [history] } = await client.query<{ legacy: boolean }>(
        "SELECT to_regclass('app_migrations') IS NOT NULL AS legacy",
      );
      const ledger = history.legacy ? "app_migrations" : "schema_migrations";
      await client.query(`CREATE TABLE IF NOT EXISTS ${ledger} (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
      const result = await client.query(`SELECT name FROM ${ledger} WHERE name = $1`, [name]);
      if (!result.rowCount) {
        // The migration can rename the ledger. Both writes roll back if it fails.
        await client.query(`INSERT INTO ${ledger} (name) VALUES ($1)`, [name]);
        await client.query(sql);
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
}
