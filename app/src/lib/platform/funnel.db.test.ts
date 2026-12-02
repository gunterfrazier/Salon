/** Guest booking funnel counters against a real Postgres (runs only with TEST_DATABASE_URL). */
import pg from "pg";
import { describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("guest booking funnel", () => {
  it("adds one per step, keeps layouts and days apart, and only takes known values", async () => {
    const db = new pg.Client({ connectionString: url });
    await db.connect();
    const q = async (sql: string, v: unknown[] = []) => (await db.query(sql, v)).rows;
    const fails = async (sql: string, v: unknown[] = []) => {
      await db.query("savepoint s");
      try {
        await db.query(sql, v);
        return false;
      } catch {
        return true;
      } finally {
        await db.query("rollback to savepoint s");
      }
    };
    try {
      await db.query("begin");
      const [b] = await q(`insert into businesses(name, policy_settings) values ('Funnel','{}') returning id`);
      const bump = `select bump_booking_step($1, $2::date, $3, $4)`;
      await q(bump, [b.id, "2026-12-01", "photo", "services"]);
      await q(bump, [b.id, "2026-12-01", "photo", "services"]);
      await q(bump, [b.id, "2026-12-01", "classic", "services"]);
      await q(bump, [b.id, "2026-12-02", "photo", "booked"]);
      const rows = await q(`select day::text, layout, step, count from booking_funnel_daily where business_id = $1 order by day, layout`, [b.id]);
      expect(rows).toEqual([
        { day: "2026-12-01", layout: "classic", step: "services", count: 1 },
        { day: "2026-12-01", layout: "photo", step: "services", count: 2 },
        { day: "2026-12-02", layout: "photo", step: "booked", count: 1 },
      ]);
      expect(await fails(bump, [b.id, "2026-12-01", "photo", "paid"])).toBe(true);
      expect(await fails(bump, [b.id, "2026-12-01", "fancy", "services"])).toBe(true);
      // Guests can't call it directly.
      const [{ ok }] = await q(`select has_function_privilege('anon', 'bump_booking_step(uuid, date, text, text)', 'execute') as ok`);
      expect(ok).toBe(false);
    } finally {
      await db.query("rollback");
      await db.end();
    }
  });
});
