/** Time clock tables against a real Postgres (runs only with TEST_DATABASE_URL). */
import pg from "pg";
import { describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("time clock", () => {
  it("one open shift per person; hourly pay types; shifts end after they start", async () => {
    const db = new pg.Client({ connectionString: url });
    await db.connect();
    const q = async (sql: string, v: unknown[] = []) => (await db.query(sql, v)).rows;
    try {
      await db.query("begin");
      const [b] = await q(`insert into businesses(name, policy_settings) values ('T','{}') returning id`);
      const [st] = await q(`insert into staff(business_id, display_name, pay_type, hourly_rate_cents) values ($1,'S','hourly_commission',1500) returning id`, [b.id]);
      await q(`insert into time_entries(business_id, staff_id, clock_in) values ($1,$2, now() - interval '2 hours')`, [b.id, st.id]);
      await db.query("savepoint s");
      await expect(q(`insert into time_entries(business_id, staff_id, clock_in) values ($1,$2, now())`, [b.id, st.id])).rejects.toMatchObject({ code: "23505" });
      await db.query("rollback to savepoint s");
      await q(`update time_entries set clock_out = now() where staff_id = $1`, [st.id]);
      await q(`insert into time_entries(business_id, staff_id, clock_in) values ($1,$2, now())`, [b.id, st.id]);
      await db.query("savepoint t");
      await expect(q(`insert into shifts(business_id, staff_id, starts_at, ends_at) values ($1,$2, now(), now() - interval '1 hour')`, [b.id, st.id])).rejects.toMatchObject({ code: "23514" });
      await db.query("rollback to savepoint t");
      await expect(q(`update staff set pay_type = 'salary' where id = $1`, [st.id])).rejects.toMatchObject({ code: "23514" });
    } finally {
      await db.query("rollback");
      await db.end();
    }
  });
});
