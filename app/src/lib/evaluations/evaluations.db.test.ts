/** Who can see, write and sign evaluations, against a real Postgres (runs only with TEST_DATABASE_URL). */
import pg from "pg";
import { describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("evaluations", () => {
  it("managers write them; a stylist sees only their own once shared, and can sign but not edit", async () => {
    const db = new pg.Client({ connectionString: url });
    await db.connect();
    const q = async (sql: string, v: unknown[] = []) => (await db.query(sql, v)).rows;
    const as = async (uid: string) => {
      await db.query("reset role");
      await db.query(`select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)`, [JSON.stringify({ role: "authenticated", sub: uid }), uid]);
      await db.query("set local role authenticated");
    };
    try {
      await db.query("begin");
      const [ou] = await q(`insert into auth.users(id, email) values (gen_random_uuid(), 'o@x.com') returning id`);
      const [su] = await q(`insert into auth.users(id, email) values (gen_random_uuid(), 's@x.com') returning id`);
      const [tu] = await q(`insert into auth.users(id, email) values (gen_random_uuid(), 't@x.com') returning id`);
      const [b] = await q(`insert into businesses(name, policy_settings) values ('A','{}') returning id`);
      await q(`insert into staff(business_id, display_name, auth_user_id, role) values ($1,'Owner',$2,'owner')`, [b.id, ou.id]);
      const [sa] = await q(`insert into staff(business_id, display_name, auth_user_id, role) values ($1,'Sam',$2,'stylist') returning id`, [b.id, su.id]);
      await q(`insert into staff(business_id, display_name, auth_user_id, role) values ($1,'Tia',$2,'stylist')`, [b.id, tu.id]);

      await as(ou.id);
      const [t] = await q(`insert into eval_templates(business_id, name, kind, ratings) values ($1,'Annual','annual','[{"label":"Skill","help":""}]') returning id`, [b.id]);
      const [e] = await q(`insert into evaluations(business_id, staff_id, template_id, title, period_from, period_to) values ($1,$2,$3,'Annual: Sam','2026-01-01','2026-12-31') returning id`, [b.id, sa.id, t.id]);

      // A draft is the manager's alone.
      await as(su.id);
      expect(await q(`select id from evaluations`)).toEqual([]);
      expect((await q(`select id from eval_templates`)).length).toBe(1);
      await db.query("savepoint s");
      expect(await q(`insert into eval_templates(business_id, name) values ($1,'Mine') returning id`, [b.id]).catch((x) => x.code)).toBe("42501");
      await db.query("rollback to savepoint s");

      await as(ou.id);
      await q(`update evaluations set status='shared', manager_signed_at=now() where id=$1`, [e.id]);

      // Shared: Sam reads it but can't change it; Tia can't see it.
      await as(tu.id);
      expect(await q(`select id from evaluations`)).toEqual([]);
      expect((await q(`select sign_evaluation($1, 'not mine')`, [e.id]))[0].sign_evaluation).toBe(false);
      await as(su.id);
      expect((await q(`select id from evaluations`)).length).toBe(1);
      expect(await q(`update evaluations set strengths='me' where id=$1 returning id`, [e.id])).toEqual([]);
      expect((await q(`select sign_evaluation($1, 'Thanks')`, [e.id]))[0].sign_evaluation).toBe(true);
      expect((await q(`select sign_evaluation($1, 'again')`, [e.id]))[0].sign_evaluation).toBe(false);
      const [after] = await q(`select status, staff_comment, staff_signed_at is not null as signed, strengths from evaluations where id=$1`, [e.id]);
      expect(after).toEqual({ status: "signed", staff_comment: "Thanks", signed: true, strengths: "" });
    } finally {
      await db.query("rollback");
      await db.end();
    }
  });
});
