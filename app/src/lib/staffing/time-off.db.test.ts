import pg from "pg";
import { describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
describe.skipIf(!url)("staff time off", () => {
  it("preserves existing shifts for review and rejects new work across an approved local day", async () => {
    const db = new pg.Client({ connectionString: url });
    await db.connect();
    try {
      await db.query("begin");
      const [business] = (await db.query("insert into businesses(name, timezone, policy_settings) values ('Time off fixture','America/Chicago','{}') returning id")).rows;
      const [person] = (await db.query("insert into staff(business_id,display_name) values ($1,'Sample') returning id", [business.id])).rows;
      const assign = () => db.query("insert into shifts(business_id,staff_id,starts_at,ends_at) values ($1,$2,'2026-12-01T04:00:00Z','2026-12-01T08:00:00Z')", [business.id, person.id]);
      await assign();
      await db.query("insert into staff_time_off_requests(business_id,staff_id,first_day,last_day,status) values ($1,$2,'2026-12-01','2026-12-01','approved')", [business.id, person.id]);
      expect((await db.query("select id from shifts where business_id=$1", [business.id])).rowCount).toBe(1);
      await db.query("delete from shifts where business_id=$1", [business.id]);
      await db.query("savepoint attempt");
      await expect(assign()).rejects.toMatchObject({ code: "23514", message: expect.stringContaining("approved time off") });
      await db.query("rollback to savepoint attempt");
      const [entry] = (await db.query("insert into time_entries(business_id,staff_id,clock_in,clock_out,planning_approved_at) values ($1,$2,'2026-11-30T14:00:00Z','2026-11-30T20:00:00Z',now()) returning id", [business.id, person.id])).rows;
      await db.query("update time_entries set clock_out='2026-11-30T19:00:00Z' where id=$1", [entry.id]);
      expect((await db.query("select planning_approved_at from time_entries where id=$1", [entry.id])).rows[0].planning_approved_at).toBeNull();
    } finally {
      await db.query("rollback");
      await db.end();
    }
  });
});
