/**
 * Release 3 tables against a real Postgres: a closed day is locked and its
 * drawer difference is computed by the database; targets and saved reports
 * keep their shape. Runs only with TEST_DATABASE_URL.
 */
import pg from "pg";
import { describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("reporting tables", () => {
  it("computes the drawer difference, allows one close per day and locks it", async () => {
    const db = new pg.Client({ connectionString: url });
    await db.connect();
    const q = async (sql: string, v: unknown[] = []) => (await db.query(sql, v)).rows;
    const fails = async (sql: string, v: unknown[], pattern: RegExp) => {
      await db.query("savepoint f");
      await expect(q(sql, v)).rejects.toThrow(pattern);
      await db.query("rollback to savepoint f");
    };
    try {
      await db.query("begin");
      const [b] = await q(`insert into businesses(name, policy_settings) values ('A','{}') returning id`);
      const [c] = await q(`insert into drawer_closes(business_id, day, opening_cents, cash_net_cents, counted_cents) values ($1,'2026-12-01',10000,4000,13500) returning variance_cents`, [b.id]);
      expect(c.variance_cents).toBe(-500);
      await fails(`insert into drawer_closes(business_id, day, cash_net_cents, counted_cents) values ($1,'2026-12-01',0,0)`, [b.id], /duplicate key/);
      await fails(`update drawer_closes set counted_cents=14000 where business_id=$1`, [b.id], /can't be changed/);
      await fails(`delete from drawer_closes where business_id=$1`, [b.id], /can't be changed/);
      await fails(`insert into kpi_targets(business_id, kpi_key, target) values ($1,'No Shows!',1)`, [b.id], /check/);
      await q(`insert into kpi_targets(business_id, kpi_key, target) values ($1,'no_show_rate',0.05)`, [b.id]);
      await q(`insert into saved_reports(business_id, name, config) values ($1,'Color by month','{"measure":"sales","group":"month"}')`, [b.id]);
      await q(`delete from businesses where id=$1`, [b.id]);
      expect(await q(`select count(*)::int n from drawer_closes where business_id=$1`, [b.id])).toEqual([{ n: 0 }]);
    } finally {
      await db.query("rollback");
      await db.end();
    }
  });
});
