/**
 * The demo salon fill (seed_demo_salon) against a real Postgres with all
 * migrations applied. Runs only when TEST_DATABASE_URL is set.
 */
import pg from "pg";
import { describe, expect, it } from "vitest";
import { businessRow, categoryRows, serviceRows } from "../setup/seed";

const url = process.env.TEST_DATABASE_URL;

function insertSql(table: string, rows: Record<string, unknown>[]) {
  const cols = Object.keys(rows[0]);
  const values: unknown[] = [];
  const tuples = rows.map((r) => `(${cols.map((c) => (values.push(r[c]), `$${values.length}`)).join(",")})`);
  return { text: `insert into ${table} (${cols.join(",")}) values ${tuples.join(",")} returning *`, values };
}
const json = (r: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v && typeof v === "object" && !Array.isArray(v) ? JSON.stringify(v) : v]));

describe.skipIf(!url)("demo salon", () => {
  it("fills every area, rebuilds without piling up, and leaves the salon's own records alone", async () => {
    const db = new pg.Client({ connectionString: url });
    await db.connect();
    const q = async (sql: string, v: unknown[] = []) => (await db.query(sql, v)).rows;
    const count = async (table: string, b: string) => Number((await q(`select count(*) n from ${table} where business_id = $1`, [b]))[0].n);
    try {
      await db.query("begin");
      const b = (await db.query(insertSql("businesses", [json({ ...businessRow("Demo Test Salon"), slug: "demo-test-salon" })]))).rows[0];
      const cats = (await db.query(insertSql("service_categories", categoryRows(b.id)))).rows;
      await db.query(insertSql("services", serviceRows(b.id, Object.fromEntries(cats.map((c) => [c.key, c.id])))));
      // The salon's own owner and client, which must survive.
      const [owner] = await q(`insert into staff(business_id, role, display_name, bookable) values ($1, 'owner', 'Karissa', true) returning id`, [b.id]);
      const [real] = await q(`insert into clients(business_id, first_name) values ($1, 'Real client') returning id`, [b.id]);

      const first = (await q(`select seed_demo_salon($1) c`, [b.id]))[0].c;
      expect(first).toMatchObject({ staff: 4, clients: 40, products: 18, gift_cards: 4, package_templates: 2, promo_codes: 3, waitlist: 3, walkins: 5, inbox_threads: 4, team_messages: 5, time_off: 1 });
      expect(first.appointments).toBeGreaterThan(150);
      expect(first.time_entries).toBeGreaterThan(5);

      const [mix] = await q(
        `select count(*) filter (where status = 'completed') completed, count(*) filter (where status in ('booked','confirmed') and start_at > now()) upcoming,
                count(*) filter (where status = 'no_show') no_shows, count(*) filter (where booked_via = 'online') online,
                count(*) filter (where staff_id = $2) owners
           from appointments where business_id = $1`, [b.id, owner.id]);
      expect(Number(mix.completed)).toBeGreaterThan(80);
      expect(Number(mix.upcoming)).toBeGreaterThan(20);
      expect(Number(mix.no_shows)).toBeGreaterThan(0);
      expect(Number(mix.online)).toBeGreaterThan(20);
      expect(Number(mix.owners)).toBeGreaterThan(10);
      // Completed sample visits have arrival, start and checkout times, in order.
      const [times] = await q(`select bool_and(arrived_at is not null and started_at >= arrived_at - interval '1 minute' and checked_out_at > started_at) ok, count(*) n from appointments where business_id = $1 and status = 'completed'`, [b.id]);
      expect(times.ok).toBe(true);
      for (const t of ["payments", "sale_items", "reviews", "color_formulas", "client_flags", "client_packages", "client_rewards", "shifts", "balances"]) {
        expect(await count(t, b.id), t).toBeGreaterThan(0);
      }
      const [pay] = await q(`select count(*) filter (where kind = 'tip') tips, count(*) filter (where kind = 'retail') retail, bool_and(status = 'succeeded') ok from payments where business_id = $1`, [b.id]);
      expect(Number(pay.tips)).toBeGreaterThan(20);
      expect(Number(pay.retail)).toBeGreaterThan(5);
      expect(pay.ok).toBe(true);
      // Nobody gets messages: no email, no texting consent, fictional numbers.
      const [safe] = await q(`select bool_and(email is null and not sms_opt_in and phone like '205-555-01%') ok from clients where business_id = $1 and id <> $2`, [b.id, real.id]);
      expect(safe.ok).toBe(true);
      expect(await count("messages", b.id)).toBe(0);
      const [biz] = await q(`select features, setup_profile from businesses where id = $1`, [b.id]);
      expect(biz).toEqual({ features: null, setup_profile: "team" });

      // A tester checks out a sample appointment and sells to a sample client: the refresh clears those too.
      const [appt] = await q(`select a.id, a.client_id from appointments a join demo_rows d on d.row_id = a.id where a.business_id = $1 and a.status = 'confirmed' limit 1`, [b.id]);
      await q(`insert into payments(business_id, client_id, appointment_id, kind, method, amount_cents, status) values ($1, $2, $3, 'service', 'cash', 5000, 'succeeded')`, [b.id, appt.client_id, appt.id]);
      await q(`insert into messages(business_id, client_id, appointment_id, channel, template, body, status) values ($1, $2, $3, 'sms', 'reminder', 'x', 'skipped')`, [b.id, appt.client_id, appt.id]);

      const again = (await q(`select seed_demo_salon($1) c`, [b.id]))[0].c;
      expect(again).toEqual(first);
      expect(await count("clients", b.id)).toBe(41);
      expect(await count("staff", b.id)).toBe(5);
      expect(await count("messages", b.id)).toBe(0);

      await q(`select clear_demo_salon($1)`, [b.id]);
      for (const t of ["appointments", "payments", "products", "gift_cards", "walkins", "inbox_threads", "team_messages", "time_entries", "shifts", "reviews"]) {
        expect(await count(t, b.id), t).toBe(0);
      }
      expect((await q(`select id from clients where business_id = $1`, [b.id])).map((r) => r.id)).toEqual([real.id]);
      expect((await q(`select id from staff where business_id = $1`, [b.id])).map((r) => r.id)).toEqual([owner.id]);

      // Guests can't run it.
      const [{ ok }] = await q(`select has_function_privilege('anon', 'seed_demo_salon(uuid)', 'execute') or has_function_privilege('authenticated', 'clear_demo_salon(uuid)', 'execute') as ok`);
      expect(ok).toBe(false);
    } finally {
      await db.query("rollback");
      await db.end();
    }
  });
});
