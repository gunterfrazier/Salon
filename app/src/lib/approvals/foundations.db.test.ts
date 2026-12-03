/**
 * Release 0 foundations against a real Postgres with all migrations applied:
 * approvals, the append-only audit trail, legal entities and location isolation.
 * Runs only when TEST_DATABASE_URL is set.
 */
import pg from "pg";
import { describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("foundations", () => {
  type Q = (sql: string, v?: unknown[]) => Promise<Record<string, unknown>[]>;
  const withDb = async (fn: (q: Q, fails: (sql: string, v: unknown[], pattern: RegExp) => Promise<void>) => Promise<void>) => {
    const db = new pg.Client({ connectionString: url });
    await db.connect();
    const q: Q = async (sql, v = []) => (await db.query(sql, v)).rows;
    // An expected error inside a savepoint, so the test's transaction carries on.
    const fails = async (sql: string, v: unknown[], pattern: RegExp) => {
      await db.query("savepoint expect_fail");
      await expect(q(sql, v)).rejects.toThrow(pattern);
      await db.query("rollback to savepoint expect_fail");
    };
    try {
      await db.query("begin");
      await fn(q, fails);
    } finally {
      await db.query("rollback");
      await db.end();
    }
  };

  it("keeps one open request per thing, records decisions, and locks decided requests", () =>
    withDb(async (q, fails) => {
      const [b] = await q(`insert into businesses(name, policy_settings) values ('A','{}') returning id`);
      const [desk] = await q(`insert into staff(business_id, display_name, role) values ($1,'Desk','front_desk') returning id`, [b.id]);
      const [mgr] = await q(`insert into staff(business_id, display_name, role) values ($1,'Mgr','manager') returning id`, [b.id]);
      const [a] = await q(
        `insert into approvals(business_id, kind, subject_type, subject_id, summary, requested_by) values ($1,'refund','payment','p1','Refund $20',$2) returning id`,
        [b.id, desk.id],
      );
      await fails(`insert into approvals(business_id, kind, subject_type, subject_id, summary) values ($1,'refund','payment','p1','again')`, [b.id], /approvals_one_pending/);
      await q(`update approvals set status='approved', decided_by=$2, decided_at=now(), decision_note='ok' where id=$1`, [a.id, mgr.id]);
      const ev = await q(`select action, actor_staff_id, after->>'status' s, reason from audit_events where business_id=$1`, [b.id]);
      expect(ev).toEqual([{ action: "approval.approved", actor_staff_id: mgr.id, s: "approved", reason: "ok" }]);
      await fails(`update approvals set status='denied' where id=$1`, [a.id], /already decided/);
      // A new request for the same thing is allowed once the old one is decided.
      await q(`insert into approvals(business_id, kind, subject_type, subject_id, summary) values ($1,'refund','payment','p1','Refund $5')`, [b.id]);
      await fails(`insert into approvals(business_id, kind, subject_type, subject_id, summary, status) values ($1,'void','sale','s1','x','approved')`, [b.id], /check/);
    }));

  it("never edits or deletes audit rows, except with their salon", () =>
    withDb(async (q, fails) => {
      const [b] = await q(`insert into businesses(name, policy_settings) values ('A','{}') returning id`);
      await q(`insert into audit_events(business_id, action, subject_type, subject_id, after) values ($1,'team.role_changed','staff','x','{"role":"manager"}')`, [b.id]);
      await fails(`update audit_events set reason='edited' where business_id=$1`, [b.id], /can't be changed/);
      await fails(`delete from audit_events where business_id=$1`, [b.id], /can't be changed/);
      await fails(`insert into audit_events(business_id, action, subject_type, subject_id) values ($1,'Bad Action','x','y')`, [b.id], /check/);
      await q(`delete from businesses where id=$1`, [b.id]);
      expect(await q(`select count(*)::int n from audit_events where business_id=$1`, [b.id])).toEqual([{ n: 0 }]);
    }));

  it("ties locations to a legal entity in their group", () =>
    withDb(async (q, fails) => {
      const [g] = await q(`insert into salon_groups(name) values ('Group') returning id`);
      const [b] = await q(`insert into businesses(name, policy_settings, group_id) values ('A','{}',$1) returning id`, [g.id]);
      await fails(`insert into legal_entities(name) values ('Nobody LLC')`, [], /check/);
      await fails(`insert into legal_entities(group_id, name, state) values ($1,'X','Alabama')`, [g.id], /check/);
      const [e] = await q(`insert into legal_entities(group_id, name, entity_type, state) values ($1,'Chairvana LLC','llc','AL') returning id`, [g.id]);
      await q(`update businesses set legal_entity_id=$2 where id=$1`, [b.id, e.id]);
      await q(`delete from legal_entities where id=$1`, [e.id]);
      expect(await q(`select legal_entity_id from businesses where id=$1`, [b.id])).toEqual([{ legal_entity_id: null }]);
    }));

  it("shows signed-in staff only their own location's approvals", () =>
    withDb(async (q) => {
      const [u] = await q(`insert into auth.users(id, email) values (gen_random_uuid(), 'desk@a.test') returning id`);
      const [a] = await q(`insert into businesses(name, policy_settings) values ('A','{}') returning id`);
      const [b] = await q(`insert into businesses(name, policy_settings) values ('B','{}') returning id`);
      await q(`insert into staff(business_id, display_name, role, auth_user_id) values ($1,'Desk','front_desk',$2)`, [a.id, u.id]);
      for (const biz of [a.id, b.id]) {
        await q(`insert into approvals(business_id, kind, subject_type, subject_id, summary) values ($1,'void','sale',$2,'Void')`, [biz, String(biz)]);
      }
      await q(`select set_config('request.jwt.claim.sub', $1, true)`, [u.id]);
      await q("set local role authenticated");
      const seen = await q(`select business_id from approvals`);
      expect(seen).toEqual([{ business_id: a.id }]);
      // The audit trail is read through the server only: signed-in staff see nothing.
      expect(await q(`select * from audit_events`)).toEqual([]);
    }));
});
