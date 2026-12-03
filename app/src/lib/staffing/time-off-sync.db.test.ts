/** Approved time off blocks booking (0071), against a real Postgres (runs only with TEST_DATABASE_URL). */
import pg from "pg";
import { describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
describe.skipIf(!url)("approved time off reaches booking", () => {
  it("adds the salon-day time_off row on approval and removes it on cancel; a sick day isn't doubled", async () => {
    const db = new pg.Client({ connectionString: url });
    await db.connect();
    const q = async (sql: string, v: unknown[] = []) => (await db.query(sql, v)).rows;
    try {
      await db.query("begin");
      const [b] = await q("insert into businesses(name, timezone, policy_settings) values ('Sync fixture','America/Chicago','{}') returning id");
      const [s] = await q("insert into staff(business_id,display_name) values ($1,'Sam') returning id", [b.id]);
      const offRows = () => q("select start_at, end_at, salon_wide, all_day from time_off where staff_id=$1 order by start_at", [s.id]);

      // Pending: nothing blocks booking yet.
      const [r] = await q("insert into staff_time_off_requests(business_id,staff_id,first_day,last_day,reason) values ($1,$2,'2026-12-01','2026-12-02','Trip') returning id", [b.id, s.id]);
      expect(await offRows()).toHaveLength(0);

      // Approved: one row covering both salon days (Central midnight to midnight), the stylist's own.
      await q("update staff_time_off_requests set status='approved' where id=$1", [r.id]);
      const rows = await offRows();
      expect(rows).toHaveLength(1);
      expect(new Date(rows[0].start_at).toISOString()).toBe("2026-12-01T06:00:00.000Z");
      expect(new Date(rows[0].end_at).toISOString()).toBe("2026-12-03T06:00:00.000Z");
      expect(rows[0]).toMatchObject({ salon_wide: false, all_day: true });

      // Cancelled: gone again.
      await q("update staff_time_off_requests set status='cancelled' where id=$1", [r.id]);
      expect(await offRows()).toHaveLength(0);

      // A sick day already made its time_off row; its approved request points at it and adds nothing.
      const [sick] = await q("insert into time_off(business_id,staff_id,start_at,end_at,all_day,salon_wide,reason) values ($1,$2,'2026-12-05T06:00:00Z','2026-12-06T06:00:00Z',true,false,'Out sick') returning id", [b.id, s.id]);
      await q("insert into staff_time_off_requests(business_id,staff_id,first_day,last_day,status,time_off_id,reason) values ($1,$2,'2026-12-05','2026-12-05','approved',$3,'Out sick')", [b.id, s.id, sick.id]);
      expect(await offRows()).toHaveLength(1);
    } finally {
      await db.query("rollback");
      await db.end();
    }
  });
});
