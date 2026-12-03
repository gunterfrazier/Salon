/** Stylist stations against a real Postgres (runs only with TEST_DATABASE_URL). */
import pg from "pg";
import { describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("stylist stations", () => {
  it("one station per team member, on by default, gone with the team member", async () => {
    const db = new pg.Client({ connectionString: url });
    await db.connect();
    const q = async (sql: string, v: unknown[] = []) => (await db.query(sql, v)).rows;
    const fails = async (sql: string, v: unknown[] = []) => {
      await db.query("savepoint s");
      try {
        await db.query(sql, v);
        return false;
      } catch {
        return true;
      } finally {
        await db.query("rollback to savepoint s");
      }
    };
    try {
      await db.query("begin");
      const [b] = await q(`insert into businesses(name, policy_settings) values ('Stations','{}') returning id`);
      const [k] = await q(`insert into staff(business_id, role, display_name, bookable) values ($1,'stylist','Karissa',true) returning id`, [b.id]);
      const add = `insert into screens(business_id, name, audience, staff_id) values ($1, 'Karissa''s station', 'staff', $2) returning enabled`;
      const [st] = await q(add, [b.id, k.id]);
      expect(st.enabled).toBe(true);
      expect(await fails(add, [b.id, k.id])).toBe(true);
      // Screens that belong to nobody aren't limited.
      await q(`insert into screens(business_id, name, audience) values ($1,'Front desk','staff'), ($1,'Color bar','staff')`, [b.id]);
      await q(`update screens set enabled = false where staff_id = $1`, [k.id]);
      expect((await q(`select enabled from screens where staff_id = $1`, [k.id]))[0].enabled).toBe(false);
      await q(`delete from staff where id = $1`, [k.id]);
      expect(await q(`select name from screens where business_id = $1 order by name`, [b.id])).toEqual([{ name: "Color bar" }, { name: "Front desk" }]);
    } finally {
      await db.query("rollback");
      await db.end();
    }
  });
});
