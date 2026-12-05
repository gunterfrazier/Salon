/** Who sees support tickets, notes, announcements and articles (TEST_DATABASE_URL). */
import pg from "pg";
import { describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("support desk privacy", () => {
  it("shows a salon its own tickets without HQ notes, the right announcements, and published articles", async () => {
    const db = new pg.Client({ connectionString: url });
    await db.connect();
    const q = async (sql: string, v: unknown[] = []) => (await db.query(sql, v)).rows;
    const as = async (uid: string | null) => {
      await db.query("reset role");
      if (!uid) { await db.query("set local role anon"); return; }
      await db.query(`select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)`, [JSON.stringify({ role: "authenticated", sub: uid }), uid]);
      await db.query("set local role authenticated");
    };
    try {
      await db.query("begin");
      const users = await Promise.all(["o", "s", "x"].map(async (n) => (await q(`insert into auth.users(id, email) values (gen_random_uuid(), $1) returning id`, [`${n}@sup.test`]))[0].id as string));
      const [ou, su, xu] = users;
      const [b] = await q(`insert into businesses(name, policy_settings) values ('A','{}') returning id`);
      const [b2] = await q(`insert into businesses(name, policy_settings) values ('B','{}') returning id`);
      await q(`insert into staff(business_id, display_name, auth_user_id, role) values ($1,'Owner',$2,'owner')`, [b.id, ou]);
      await q(`insert into staff(business_id, display_name, auth_user_id, role) values ($1,'Sam',$2,'stylist')`, [b.id, su]);
      await q(`insert into staff(business_id, display_name, auth_user_id, role) values ($1,'Other',$2,'owner')`, [b2.id, xu]);
      const [own] = await q(`insert into support_tickets(business_id, opened_by_user, subject) values ($1,$2,'Owner ticket') returning id, number`, [b.id, ou]);
      const [sam] = await q(`insert into support_tickets(business_id, opened_by_user, subject) values ($1,$2,'Sam ticket') returning id`, [b.id, su]);
      expect(Number(own.number)).toBeGreaterThanOrEqual(1001);
      await q(`insert into support_messages(ticket_id, author_kind, body) values ($1,'salon','help'), ($1,'hq','on it')`, [sam.id]);
      await q(`insert into support_messages(ticket_id, author_kind, body, internal) values ($1,'hq','salon seems confused', true)`, [sam.id]);
      await q(`insert into announcements(title) values ('Everyone')`);
      await q(`insert into announcements(title, business_ids) values ('Only B', $1)`, [[b2.id]]);
      await q(`insert into announcements(title, ends_at) values ('Over', now() - interval '1 hour')`);
      await q(`insert into help_articles(slug, title, published) values ('pub','Published', true), ('draft','Draft', false)`);
      await q(`insert into support_saved_replies(title, body) values ('t','b')`);

      await as(ou);
      expect((await q(`select subject from support_tickets order by subject`)).map((r) => r.subject)).toEqual(["Owner ticket", "Sam ticket"]);
      expect((await q(`select body from support_messages order by created_at`)).map((r) => r.body)).toEqual(["help", "on it"]);
      expect((await q(`select title from announcements`)).map((r) => r.title)).toEqual(["Everyone"]);
      await as(su);
      expect((await q(`select subject from support_tickets`)).map((r) => r.subject)).toEqual(["Sam ticket"]);
      await as(xu);
      expect(await q(`select id from support_tickets`)).toEqual([]);
      expect((await q(`select title from announcements`)).map((r) => r.title).sort()).toEqual(["Everyone", "Only B"]);
      await db.query("savepoint s");
      await expect(q(`select * from support_saved_replies`)).rejects.toMatchObject({ code: "42501" });
      await db.query("rollback to savepoint s");
      await as(null);
      expect((await q(`select slug from help_articles`)).map((r) => r.slug)).toEqual(["pub"]);
    } finally {
      await db.query("rollback");
      await db.end();
    }
  });
});
