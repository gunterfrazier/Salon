import pg from "pg";
import { describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
describe.skipIf(!url)("staffing assignments", () => {
  it("rejects simultaneous overlaps and stale publication", async () => {
    const first = new pg.Client({ connectionString: url });
    const second = new pg.Client({ connectionString: url });
    await Promise.all([first.connect(), second.connect()]);
    let business: string | undefined;
    try {
      business = (await first.query("insert into businesses(name, policy_settings) values ('Staffing fixture','{}') returning id")).rows[0].id;
      const staff = (await first.query("insert into staff(business_id,display_name) values ($1,'Sample') returning id", [business])).rows[0].id;
      const insert = (client: pg.Client, from: string, to: string) => client.query(
        "insert into shifts(business_id,staff_id,starts_at,ends_at,published_at) values ($1,$2,$3,$4,null) returning id, revision",
        [business, staff, from, to],
      );
      const attempts = await Promise.allSettled([
        insert(first, "2026-11-30T09:00:00Z", "2026-11-30T13:00:00Z"),
        insert(second, "2026-11-30T10:00:00Z", "2026-11-30T14:00:00Z"),
      ]);
      expect(attempts.filter((attempt) => attempt.status === "fulfilled")).toHaveLength(1);
      expect(attempts.find((attempt) => attempt.status === "rejected")).toMatchObject({ reason: { code: "23P01" } });
      const [shift] = (await first.query("select id,revision from shifts where business_id=$1", [business])).rows;
      await first.query("update shifts set note='Updated by another manager' where id=$1", [shift.id]);
      await expect(second.query("select publish_staffing_week($1,$2::jsonb,null)", [business, JSON.stringify([shift])])).rejects.toMatchObject({ code: "40001" });
      expect((await first.query("select published_at from shifts where id=$1", [shift.id])).rows[0].published_at).toBeNull();
      await second.query("select publish_staffing_week($1,$2::jsonb,null)", [business, JSON.stringify([{ ...shift, revision: shift.revision + 1 }])]);
      expect((await first.query("select event from shift_audit where shift_id=$1 order by id", [shift.id])).rows.map((row) => row.event)).toEqual(["added", "moved", "published"]);
    } finally {
      if (business) await first.query("delete from businesses where id=$1", [business]);
      await Promise.all([first.end(), second.end()]);
    }
  });
});
