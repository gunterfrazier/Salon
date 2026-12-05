/** HQ tables are server-only; the audit log can't change; roles need two-step sign-in. Real Postgres (TEST_DATABASE_URL). */
import pg from "pg";
import { describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("HQ lockdown", () => {
  it("keeps HQ away from salon logins and records changes permanently", async () => {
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
      const [u] = await q(`insert into auth.users(id, email) values (gen_random_uuid(), 'gw@chairvana.app') returning id`);
      const [s] = await q(`insert into hq_staff(email, roles, auth_user_id) values ('gw@chairvana.app', '{owner}', $1) returning id`, [u.id]);
      await q(`insert into hq_audit(staff_id, email, action) values ($1, 'gw@chairvana.app', 'sign_in.password')`, [s.id]);
      await db.query("savepoint a");
      await expect(q(`update hq_audit set action = 'x'`)).rejects.toThrow(/can't be changed/);
      await db.query("rollback to savepoint a");
      await expect(q(`delete from hq_audit`)).rejects.toThrow(/can't be changed/);
      await db.query("rollback to savepoint a");
      await expect(q(`insert into hq_staff(email, roles) values ('x@y.com', '{boss}')`)).rejects.toMatchObject({ code: "23514" });
      await db.query("rollback to savepoint a");

      await as(u.id, "aal1");
      expect((await q(`select hq_roles() as r`))[0].r).toEqual([]);
      await as(u.id, "aal2");
      expect((await q(`select hq_roles() as r`))[0].r).toEqual(["owner"]);
      for (const t of ["hq_staff", "hq_audit", "hq_setup_links"]) {
        await db.query("savepoint b");
        await expect(q(`select * from ${t}`)).rejects.toMatchObject({ code: "42501" });
        await db.query("rollback to savepoint b");
      }
      await expect(q(`select auth_user_id_for_email('gw@chairvana.app')`)).rejects.toMatchObject({ code: "42501" });
    } finally {
      await db.query("rollback");
      await db.end();
    }
  });
});
