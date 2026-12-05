/** Support access counts only within its hour and with two-step sign-in (TEST_DATABASE_URL). */
import pg from "pg";
import { describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("support access", () => {
  it("opens a salon only during the session and only with two-step sign-in", async () => {
    const db = new pg.Client({ connectionString: url });
    await db.connect();
    const q = async (sql: string, v: unknown[] = []) => (await db.query(sql, v)).rows;
    const as = async (uid: string, aal: string) => {
      await db.query("reset role");
      await db.query(`select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)`, [JSON.stringify({ role: "authenticated", sub: uid, aal }), uid]);
      await db.query("set local role authenticated");
    };
    try {
      await db.query("begin");
      const [u] = await q(`insert into auth.users(id, email) values (gen_random_uuid(), 'help@chairvana.app') returning id`);
      const [b] = await q(`insert into businesses(name, policy_settings) values ('A','{}') returning id`);
      const [cl] = await q(`insert into clients(business_id, first_name) values ($1,'Ana') returning id`, [b.id]);
      const [st] = await q(`insert into staff(business_id, display_name, auth_user_id, role, bookable, support_until) values ($1,'Chairvana Support (Sam)',$2,'manager', false, now() + interval '1 hour') returning id`, [b.id, u.id]);

      await as(u.id, "aal2");
      expect((await q(`select id from clients`)).map((r) => r.id)).toEqual([cl.id]);
      expect((await q(`select i_manage($1) as m`, [b.id]))[0].m).toBe(true);
      await as(u.id, "aal1");
      expect(await q(`select id from clients`)).toEqual([]);
      expect((await q(`select i_manage($1) as m`, [b.id]))[0].m).toBe(false);

      await db.query("reset role");
      await q(`update staff set support_until = now() - interval '1 minute' where id = $1`, [st.id]);
      await as(u.id, "aal2");
      expect(await q(`select id from clients`)).toEqual([]);
    } finally {
      await db.query("rollback");
      await db.end();
    }
  });
});
