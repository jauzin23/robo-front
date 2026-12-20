import pg from "pg";
import { readFile } from "node:fs/promises";

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
try {
  await db.query("SELECT pg_advisory_lock(290001)");
  await db.query("CREATE TABLE IF NOT EXISTS vv_migrations (name text PRIMARY KEY, applied_at timestamptz DEFAULT now())");
  const name = "029_dashboard_v1";
  const applied = await db.query("SELECT 1 FROM vv_migrations WHERE name=$1", [name]);
  if (!applied.rowCount) {
    await db.query(await readFile(new URL("./dashboard.sql", import.meta.url), "utf8"));
    await db.query("INSERT INTO vv_migrations(name) VALUES ($1)", [name]);
  }
} catch (error) {
  console.error("Dashboard migration failed", error.code, error.message);
  process.exitCode = 1;
} finally {
  await db.end();
}
