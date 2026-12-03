// Before the tests: when TEST_DATABASE_URL is set, make sure that database has
// every migration in supabase/migrations. A stale test database fails dozens of
// tests in confusing ways; this stops early and says how to fix it.
import { readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

export default async function check() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) return;
  const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../supabase/migrations");
  const files = readdirSync(dir).filter((f) => /^\d+_.+\.sql$/.test(f));
  const db = new pg.Client({ connectionString: url });
  await db.connect();
  try {
    const { rows } = await db.query("select version from chairvana_meta.schema_migrations").catch(() => ({ rows: [] }));
    const have = new Set(rows.map((r) => r.version));
    const missing = files.filter((f) => !have.has(f)).sort();
    if (missing.length) {
      const server = url.replace(/\/[^/]*$/, "");
      throw new Error(
        `The test database is missing ${missing.length} migration(s): ${missing.slice(0, 5).join(", ")}${missing.length > 5 ? ", …" : ""}\n` +
          `Rebuild it: scripts/test-db.sh ${server}`,
      );
    }
  } finally {
    await db.end();
  }
}
