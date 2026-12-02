/**
 * Release 1 tables against a real Postgres: inbox threads and messages, team
 * chat, locked kiosk tablets, clock PINs and breaks. Runs only with TEST_DATABASE_URL.
 */
import pg from "pg";
import { describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("inbox and kiosk tables", () => {
  type Q = (sql: string, v?: unknown[]) => Promise<Record<string, unknown>[]>;
  const withDb = async (fn: (q: Q, fails: (sql: string, v: unknown[], pattern: RegExp) => Promise<void>) => Promise<void>) => {
    const db = new pg.Client({ connectionString: url });
    await db.connect();
    const q: Q = async (sql, v = []) => (await db.query(sql, v)).rows;
    const fails = async (sql: string, v: unknown[], pattern: RegExp) => {
      await db.query("savepoint f");
      await expect(q(sql, v)).rejects.toThrow(pattern);
      await db.query("rollback to savepoint f");
    };
    try {
      await db.query("begin");
      await fn(q, fails);
    } finally {
      await db.query("rollback");
      await db.end();
    }
  };

  it("keeps one thread per contact, ignores repeated provider messages, and keeps replies when their author leaves", () =>
    withDb(async (q, fails) => {
      const [b] = await q(`insert into businesses(name, policy_settings) values ('A','{}') returning id`);
      const [st] = await q(`insert into staff(business_id, display_name) values ($1,'Desk') returning id`, [b.id]);
      const [t] = await q(`insert into inbox_threads(business_id, channel, contact) values ($1,'sms','2565550100') returning id`, [b.id]);
      await fails(`insert into inbox_threads(business_id, channel, contact) values ($1,'sms','2565550100')`, [b.id], /inbox_threads_one_per_contact/);
      await q(`insert into inbox_messages(thread_id, business_id, direction, body, provider_id) values ($1,$2,'in','Running late','SM1')`, [t.id, b.id]);
      await fails(`insert into inbox_messages(thread_id, business_id, direction, body, provider_id) values ($1,$2,'in','Running late','SM1')`, [t.id, b.id], /inbox_messages_provider/);
      await fails(`insert into inbox_messages(thread_id, business_id, direction, body) values ($1,$2,'sideways','?')`, [t.id, b.id], /check/);
      await q(`insert into inbox_messages(thread_id, business_id, direction, body, author_staff_id) values ($1,$2,'out','See you soon',$3)`, [t.id, b.id, st.id]);
      await q(`insert into inbox_reads(thread_id, staff_id) values ($1,$2)`, [t.id, st.id]);
      await fails(`insert into team_messages(business_id, channel, body) values ($1,'Front Desk!','hi')`, [b.id], /check/);
      await q(`delete from staff where id=$1`, [st.id]);
      expect(await q(`select author_staff_id from inbox_messages where direction='out'`)).toEqual([{ author_staff_id: null }]);
    }));

  it("locks tablets to one job with unique keys, and keeps clock PINs unique", () =>
    withDb(async (q, fails) => {
      const [b] = await q(`insert into businesses(name, policy_settings) values ('A','{}') returning id`);
      await q(`insert into kiosk_devices(business_id, name, mode, key_hash, exit_pin_hash) values ($1,'Door','check_in','k1','p')`, [b.id]);
      await fails(`insert into kiosk_devices(business_id, name, mode, key_hash, exit_pin_hash) values ($1,'Door 2','check_in','k1','p')`, [b.id], /key_hash/);
      await fails(`insert into kiosk_devices(business_id, name, mode, key_hash, exit_pin_hash) values ($1,'X','admin','k2','p')`, [b.id], /check/);
      await q(`insert into staff(business_id, display_name, clock_pin_hash) values ($1,'Ana','h1')`, [b.id]);
      await fails(`insert into staff(business_id, display_name, clock_pin_hash) values ($1,'Bo','h1')`, [b.id], /staff_clock_pin/);
      await q(`insert into staff(business_id, display_name) values ($1,'Cy'), ($1,'Di')`, [b.id]);
    }));

  it("stores breaks and where a punch came from", () =>
    withDb(async (q, fails) => {
      const [b] = await q(`insert into businesses(name, policy_settings) values ('A','{}') returning id`);
      const [st] = await q(`insert into staff(business_id, display_name) values ($1,'Ana') returning id`, [b.id]);
      const [e] = await q(`insert into time_entries(business_id, staff_id, clock_in, source) values ($1,$2,now() - interval '2 hours','kiosk') returning id, breaks`, [b.id, st.id]);
      expect(e.breaks).toEqual([]);
      await fails(`insert into time_entries(business_id, staff_id, clock_in, source) values ($1,$2,now(),'phone')`, [b.id, st.id], /source_check/);
    }));
});
