/**
 * The print queue against a real Postgres: each job goes to one station,
 * labels only to stations with a page printer, jobs sent to a station stay
 * with it, and a job abandoned mid-print can be taken again.
 * Runs only with TEST_DATABASE_URL.
 */
import pg from "pg";
import { describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("print queue", () => {
  it("hands out each job once, to a station that can print it", async () => {
    const db = new pg.Client({ connectionString: url });
    await db.connect();
    const q = async (sql: string, v: unknown[] = []) => (await db.query(sql, v)).rows;
    try {
      await db.query("begin");
      const [b] = await q(`insert into businesses(name, policy_settings) values ('A','{}') returning id`);
      const [desk] = await q(`insert into print_stations(business_id, name, receipt_printer, page_printer) values ($1,'Desk',true,false) returning id`, [b.id]);
      const [office] = await q(`insert into print_stations(business_id, name, receipt_printer, page_printer) values ($1,'Office',false,true) returning id`, [b.id]);
      const claim = async (st: { id: unknown }, receipt: boolean, page: boolean) => (await q(`select id, kind from claim_print_job($1,$2,$3,$4)`, [b.id, st.id, receipt, page]))[0] ?? null;
      const [labels] = await q(`insert into print_jobs(business_id, kind, payload) values ($1,'labels','{}') returning id`, [b.id]);
      const [receipt] = await q(`insert into print_jobs(business_id, kind, payload) values ($1,'receipt','{}') returning id`, [b.id]);
      const [mine] = await q(`insert into print_jobs(business_id, kind, payload, station_id) values ($1,'gift_card','{}',$2) returning id`, [b.id, office.id]);

      // The desk only has a receipt printer: it skips the labels and takes the receipt.
      expect(await claim(desk, true, false)).toEqual({ id: receipt.id, kind: "receipt" });
      // The office takes the labels, then the gift card sent to it.
      expect(await claim(office, false, true)).toEqual({ id: labels.id, kind: "labels" });
      expect(await claim(office, false, true)).toEqual({ id: mine.id, kind: "gift_card" });
      expect(await claim(desk, true, false)).toBeNull();

      // Abandoned mid-print for over two minutes: taken again.
      await q(`update print_jobs set claimed_at = now() - interval '3 minutes' where id=$1`, [receipt.id]);
      expect(await claim(office, false, true)).toEqual({ id: receipt.id, kind: "receipt" });
      await q(`update print_jobs set status='printed' where business_id=$1`, [b.id]);
      expect(await claim(desk, true, true)).toBeNull();
    } finally {
      await db.query("rollback");
      await db.end();
    }
  });
});
