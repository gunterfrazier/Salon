/** Setup state, features and rollout tables against a real Postgres (runs only with TEST_DATABASE_URL). */
import pg from "pg";
import { describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("onboarding and features", () => {
  it("keeps one setup row per salon, versioned, and checks rollout values", async () => {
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
      const [b] = await q(`insert into businesses(name, policy_settings) values ('New','{}') returning id, features, setup_profile`);
      // Salons that never chose features: empty, so everything stays on.
      expect(b.features).toBeNull();
      expect(b.setup_profile).toBeNull();
      expect(await fails(`update businesses set setup_profile = 'chain' where id = $1`, [b.id])).toBe(true);
      await q(`update businesses set setup_profile = 'solo', features = '{"inventory": false}' where id = $1`, [b.id]);

      // A retry of "start setup" doesn't make a second row or reset progress.
      const start = `insert into salon_onboarding(business_id, step, data) values ($1, 'type', '{"newSalon": true}') on conflict (business_id) do nothing`;
      await q(start, [b.id]);
      await q(`update salon_onboarding set step = 'services', invited = '["a@x.com"]' where business_id = $1`, [b.id]);
      await q(start, [b.id]);
      const rows = await q(`select step, version, invited, data from salon_onboarding where business_id = $1`, [b.id]);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ step: "services", version: 1, invited: ["a@x.com"], data: { newSalon: true } });

      await q(`insert into onboarding_events(business_id, event, step) values ($1, 'step_done', 'type')`, [b.id]);
      expect(await fails(`insert into onboarding_events(business_id, event) values ($1, '')`, [b.id])).toBe(true);

      await q(`insert into platform_rollout(key, mode, pilot_business_ids) values ('onboarding_wizard', 'pilot', array[$1::uuid]) on conflict (key) do update set mode = excluded.mode, pilot_business_ids = excluded.pilot_business_ids`, [b.id]);
      expect(await fails(`insert into platform_rollout(key, mode) values ('something_else', 'all')`)).toBe(true);
      expect(await fails(`update platform_rollout set mode = 'some' where key = 'onboarding_wizard'`)).toBe(true);

      // Deleting a salon takes its setup rows with it.
      await q(`delete from businesses where id = $1`, [b.id]);
      expect(await q(`select 1 from salon_onboarding where business_id = $1`, [b.id])).toEqual([]);
    } finally {
      await db.query("rollback");
      await db.end();
    }
  });
});
