/** Visit times stamped by the database (runs only with TEST_DATABASE_URL). */
import pg from "pg";
import { describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("visit times", () => {
  it("stamps arrival, start and checkout once as the status moves on", async () => {
    const db = new pg.Client({ connectionString: url });
    await db.connect();
    const q = async (sql: string, v: unknown[] = []) => (await db.query(sql, v)).rows;
    try {
      await db.query("begin");
      const [b] = await q(`insert into businesses(name, policy_settings) values ('Times','{}') returning id`);
      const [s] = await q(`insert into staff(business_id, role, display_name, bookable) values ($1,'stylist','K',true) returning id`, [b.id]);
      const [c] = await q(`insert into clients(business_id, first_name) values ($1,'Ava') returning id`, [b.id]);
      const [a] = await q(`insert into appointments(business_id, client_id, staff_id, start_at, end_at, status, booked_via) values ($1,$2,$3, now() + interval '1 hour', now() + interval '2 hours', 'booked', 'stylist') returning id, arrived_at`, [b.id, c.id, s.id]);
      expect(a.arrived_at).toBeNull();
      const get = async () => (await q(`select arrived_at is not null arr, started_at is not null st, checked_out_at is not null out, arrived_at from appointments where id = $1`, [a.id]))[0];
      await q(`update appointments set status = 'checked_in' where id = $1`, [a.id]);
      const first = await get();
      expect([first.arr, first.st, first.out]).toEqual([true, false, false]);
      await q(`update appointments set status = 'in_service' where id = $1`, [a.id]);
      await q(`update appointments set status = 'completed' where id = $1`, [a.id]);
      const done = await get();
      expect([done.arr, done.st, done.out]).toEqual([true, true, true]);
      expect(done.arrived_at).toEqual(first.arrived_at);
      // Times given explicitly (imports, the demo) are kept.
      const [d] = await q(`insert into appointments(business_id, client_id, staff_id, start_at, end_at, booked_via, status, started_at, checked_out_at) values ($1,$2,$3, '2026-11-01T15:00Z', '2026-11-01T16:00Z', 'stylist', 'completed', '2026-11-01T15:04Z', '2026-11-01T16:02Z') returning checked_out_at`, [b.id, c.id, s.id]);
      expect(new Date(d.checked_out_at).toISOString()).toBe("2026-11-01T16:02:00.000Z");
      // Straight to in service: arrival and start together.
      const [w] = await q(`insert into appointments(business_id, client_id, staff_id, start_at, end_at, booked_via, status) values ($1,$2,$3, now(), now() + interval '30 min', 'stylist', 'in_service') returning arrived_at = started_at same`, [b.id, c.id, s.id]);
      expect(w.same).toBe(true);
    } finally {
      await db.query("rollback");
      await db.end();
    }
  });
});
