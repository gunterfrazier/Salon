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

  it("gives the promised reward once, and a stylist sees only their own section without names", async () => {
    const db = new pg.Client({ connectionString: url });
    await db.connect();
    const q = async (sql: string, v: unknown[] = []) => (await db.query(sql, v)).rows;
    try {
      await db.query("begin");
      const [su] = await q(`insert into auth.users(id, email) values (gen_random_uuid(), 's2@x.com') returning id`);
      const [b] = await q(`insert into businesses(name, policy_settings) values ('A','{}') returning id`);
      const [st] = await q(`insert into staff(business_id, display_name, auth_user_id, role) values ($1,'Sam',$2,'stylist') returning id`, [b.id, su.id]);
      const [other] = await q(`insert into staff(business_id, display_name, role) values ($1,'Tia','stylist') returning id`, [b.id]);
      const [cl] = await q(`insert into clients(business_id, first_name, last_name) values ($1,'Ana','Ruiz') returning id`, [b.id]);
      const [cat] = await q(`insert into service_categories(business_id, key, name) values ($1,'c','C') returning id`, [b.id]);
      const [svc] = await q(`insert into services(business_id, category_id, key, name, price_type, price_cents, active_min) values ($1,$2,'dc','Deep conditioning','fixed',1500,15) returning id`, [b.id, cat.id]);
      const qs = JSON.stringify([{ key: "s_overall", section: "salon", type: "rating" }, { key: "t_overall", section: "stylist", type: "rating" }, { key: "t_note", section: "stylist", type: "text" }]);
      const visit = async (staff: string, reward: object | null, n: string) => {
        const [ap] = await q(`insert into appointments(business_id, client_id, staff_id, start_at, end_at, status, booked_via) values ($1,$2,$3,now()-interval '2 hours',now()-interval '1 hour','completed','stylist') returning id`, [b.id, cl.id, staff]);
        const [r] = await q(`insert into survey_responses(business_id, appointment_id, client_id, staff_id, token, expires_at, status, completed_at, questions, answers, stylist_score, vars) values ($1,$2,$3,$4,$5, now()+interval '14 days', 'completed', now(), $6, $7, 4, $8) returning id`,
          [b.id, ap.id, cl.id, staff, n.repeat(64), qs, JSON.stringify({ s_overall: 2, t_overall: 4, t_note: "Loved the cut" }), JSON.stringify({ services: "Cut", rewardConfig: reward })]);
        return r.id as string;
      };
      const pct = await visit(st.id, { enabled: true, kind: "percent", value: 15, expireDays: 30 }, "a");
      const free = await visit(st.id, { enabled: true, kind: "service", serviceId: svc.id, expireDays: 30 }, "b");
      const gift = await visit(other.id, { enabled: true, kind: "giftcard", value: 1000, expireDays: 30 }, "c");
      const none = await visit(other.id, null, "d");

      const give = async (id: string) => (await q(`select issue_survey_reward($1) as r`, [id]))[0].r;
      expect(await give(pct)).toMatchObject({ kind: "percent", label: "15% off your next visit" });
      expect(await give(pct)).toMatchObject({ kind: "percent" });
      expect(await give(free)).toMatchObject({ kind: "service", label: "a free Deep conditioning at your next visit" });
      const g = await give(gift);
      expect(g).toMatchObject({ kind: "giftcard", label: "a $10 gift card" });
      expect(g.code).toMatch(/^[A-Z0-9]{8}$/);
      expect(await give(none)).toBeNull();
      const rewards = await q(`select label, discount_kind, value from client_rewards where client_id=$1 order by value`, [cl.id]);
      expect(rewards).toEqual([{ label: "Survey thank-you: 15% off", discount_kind: "percent", value: 15 }, { label: "Survey thank-you: a free Deep conditioning", discount_kind: "amount", value: 1500 }]);
      expect(await q(`select balance_cents, recipient_name from gift_cards where purchaser_client_id=$1`, [cl.id])).toEqual([{ balance_cents: 1000, recipient_name: "Ana Ruiz" }]);

      await db.query(`select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)`, [JSON.stringify({ role: "authenticated", sub: su.id }), su.id]);
      await db.query("set local role authenticated");
      const mine = await q(`select * from my_survey_feedback($1, now()-interval '1 day', now()+interval '1 day')`, [b.id]);
      expect(mine.length).toBe(2);
      expect(mine[0].answers).toEqual({ t_overall: 4, t_note: "Loved the cut" });
      expect(Object.keys(mine[0])).not.toContain("client_id");
      expect(await q(`select issue_survey_reward($1)`, [none]).catch((e) => e.code)).toBe("42501");
    } finally {
      await db.query("rollback");
      await db.end();
    }
  });
});
