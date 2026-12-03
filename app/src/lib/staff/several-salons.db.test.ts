/** Stylists at several salons, against a real Postgres (runs only with TEST_DATABASE_URL). */
import pg from "pg";
import { describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("stylists at several salons", () => {
  it("one login on two teams; each salon sees only times of the other's bookings", async () => {
    const db = new pg.Client({ connectionString: url });
    await db.connect();
    const q = async (sql: string, v: unknown[] = []) => (await db.query(sql, v)).rows;
    try {
      await db.query("begin");
      const [u] = await q(`insert into auth.users(id, email) values (gen_random_uuid(), 'k@x.com') returning id`);
      const [a] = await q(`insert into businesses(name, policy_settings) values ('A','{}') returning id`);
      const [b] = await q(`insert into businesses(name, policy_settings) values ('B','{}') returning id`);
      const [sa] = await q(`insert into staff(business_id, display_name, auth_user_id) values ($1,'K',$2) returning id`, [a.id, u.id]);
      // Second team for the same login: allowed now.
      const [sb] = await q(`insert into staff(business_id, display_name, auth_user_id) values ($1,'K',$2) returning id`, [b.id, u.id]);
      // But not twice on the same team.
      await db.query("savepoint s");
      await expect(q(`insert into staff(business_id, display_name, auth_user_id) values ($1,'K2',$2)`, [a.id, u.id])).rejects.toMatchObject({ code: "23505" });
      await db.query("rollback to savepoint s");

      const [cat] = await q(`insert into service_categories(business_id, key, name) values ($1,'c','C') returning id`, [a.id]);
      const [svc] = await q(`insert into services(business_id, category_id, key, name, price_type, price_cents, active_min) values ($1,$2,'cut','Cut','fixed',3500,45) returning id`, [a.id, cat.id]);
      const [cl] = await q(`insert into clients(business_id, first_name) values ($1,'Ana') returning id`, [a.id]);
      const start = "2026-12-01T15:00:00Z";
      const end = "2026-12-01T16:00:00Z";
      await q(`select book_appointment($1::jsonb)`, [JSON.stringify({
        business_id: a.id, client_id: cl.id, staff_id: sa.id, start_at: start, end_at: end, status: "booked",
        services: [{ service_id: svc.id, list_price_cents: 3500, price_quoted_cents: 3500, sort: 0, busy: [{ phase: "active", start, end }] }],
      })]);

      // As the server: salon B sees salon A's booked time for this stylist, and nothing for A itself.
      await db.query(`select set_config('request.jwt.claims', '{"role":"service_role"}', true)`);
      const atB = await q(`select start_at, end_at from other_salon_busy($1, '2026-12-01T00:00:00Z', '2026-12-02T00:00:00Z')`, [sb.id]);
      expect(atB.map((r) => r.start_at.toISOString())).toEqual(["2026-12-01T15:00:00.000Z"]);
      expect(await q(`select * from other_salon_busy($1, '2026-12-01T00:00:00Z', '2026-12-02T00:00:00Z')`, [sa.id])).toEqual([]);

      // Someone with no place on salon B's team gets nothing.
      const [stranger] = await q(`insert into auth.users(id, email) values (gen_random_uuid(), 'z@x.com') returning id`);
      await db.query(`select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)`, [JSON.stringify({ role: "authenticated" }), stranger.id]);
      expect(await q(`select * from other_salon_busy($1, '2026-12-01T00:00:00Z', '2026-12-02T00:00:00Z')`, [sb.id])).toEqual([]);
    } finally {
      await db.query("rollback");
      await db.end();
    }
  });
});
