/** Who can read survey answers, against a real Postgres (runs only with TEST_DATABASE_URL). */
import pg from "pg";
import { describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("survey responses", () => {
  it("owners read their salon's answers; stylists and other salons don't; nobody reads app feedback", async () => {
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
      const [xu] = await q(`insert into auth.users(id, email) values (gen_random_uuid(), 'x@x.com') returning id`);
      const [b] = await q(`insert into businesses(name, policy_settings) values ('A','{}') returning id`);
      const [b2] = await q(`insert into businesses(name, policy_settings) values ('B','{}') returning id`);
      await q(`insert into staff(business_id, display_name, auth_user_id, role) values ($1,'Owner',$2,'owner')`, [b.id, ou.id]);
      const [st] = await q(`insert into staff(business_id, display_name, auth_user_id, role) values ($1,'Sam',$2,'stylist') returning id`, [b.id, su.id]);
      await q(`insert into staff(business_id, display_name, auth_user_id, role) values ($1,'Other',$2,'owner')`, [b2.id, xu.id]);
      const [cl] = await q(`insert into clients(business_id, first_name) values ($1,'Ana') returning id`, [b.id]);
      const [ap] = await q(`insert into appointments(business_id, client_id, staff_id, start_at, end_at, status, booked_via) values ($1,$2,$3,now()-interval '2 hours',now()-interval '1 hour','completed','stylist') returning id`, [b.id, cl.id, st.id]);
      const [r] = await q(`insert into survey_responses(business_id, appointment_id, client_id, staff_id, token, expires_at, stylist_score) values ($1,$2,$3,$4,$5, now()+interval '14 days', 5) returning id`, [b.id, ap.id, cl.id, st.id, "a".repeat(64)]);
      await q(`insert into app_feedback(business_id, response_id, answers) values ($1,$2,'{"a_overall":4}')`, [b.id, r.id]);
      // One survey per visit.
      await db.query("savepoint s");
      await expect(q(`insert into survey_responses(business_id, appointment_id, token, expires_at) values ($1,$2,$3, now())`, [b.id, ap.id, "b".repeat(64)])).rejects.toMatchObject({ code: "23505" });
      await db.query("rollback to savepoint s");

      await as(ou.id);
      expect((await q(`select id from survey_responses`)).length).toBe(1);
      expect(await q(`select id from app_feedback`).catch((e) => e.code)).toBe("42501");
      await db.query("rollback to savepoint s");
      await as(su.id);
      expect(await q(`select id from survey_responses`)).toEqual([]);
      await as(xu.id);
      expect(await q(`select id from survey_responses`)).toEqual([]);
    } finally {
      await db.query("rollback");
      await db.end();
    }
  });
});
