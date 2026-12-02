import pg from "pg";
import { describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("AI pilot reservations", () => {
  it("checks opt-in and independent locations, enforces quotas and blocks direct member access", async () => {
    const db = new pg.Client({ connectionString: url });
    await db.connect();
    try {
      await db.query("begin");
      const { rows: [first, second] } = await db.query("insert into businesses(name,policy_settings) values ('AI test','{}'), ('Other location','{}') returning id");
      const { rows: [a, b] } = await db.query("insert into staff(business_id, display_name) values ($1,'A'), ($2,'B') returning id", [first.id, second.id]);
      const reserve = async (business: string, staff: string) => (await db.query(
        "select reserve_ai_draft($1,$2,'hours','test-model',current_date) as id", [business, staff],
      )).rows[0].id;

      expect(await reserve(first.id, a.id)).toBeNull();
      await db.query("insert into ai_pilot_settings(business_id, enabled) values ($1,true), ($2,true)", [first.id, second.id]);
      expect(await reserve(first.id, b.id)).toBeNull();
      for (let i = 0; i < 6; i++) expect(await reserve(first.id, a.id)).toEqual(expect.any(String));
      expect(await reserve(first.id, a.id)).toBeNull();
      expect(await reserve(second.id, b.id)).toEqual(expect.any(String));
      await db.query("update staff set suspended_at=now() where id=$1", [b.id]);
      expect(await reserve(second.id, b.id)).toBeNull();
      await db.query("update staff set suspended_at=null where id=$1", [b.id]);
      await db.query("update ai_draft_runs set created_at = now() - interval '5 minutes' where business_id=$1", [first.id]);
      await db.query(
        "insert into ai_draft_runs(business_id,staff_id,task,model,created_at) select $1,$2,'hours','test-model',now() - interval '5 minutes' from generate_series(1,54)",
        [first.id, a.id],
      );
      expect(await reserve(first.id, a.id)).toBeNull();
      await db.query("update ai_pilot_settings set enabled=false where business_id=$1", [second.id]);
      expect(await reserve(second.id, b.id)).toBeNull();

      const { rows: [grants] } = await db.query(`
        select has_table_privilege('authenticated','public.ai_pilot_settings','update') as opt_in,
          has_table_privilege('authenticated','public.ai_draft_runs','select') as audit,
          has_function_privilege('authenticated','public.reserve_ai_draft(uuid,uuid,text,text,date)','execute') as reserve
      `);
      expect(grants).toEqual({ opt_in: false, audit: false, reserve: false });
    } finally {
      await db.query("rollback");
      await db.end();
    }
  });
});
