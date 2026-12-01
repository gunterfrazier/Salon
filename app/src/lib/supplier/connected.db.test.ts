/**
 * Release 4 tables against a real Postgres: the append-only payout ledger,
 * webhook de-duplication, one Shopify store per salon, and link clicks.
 * Runs only with TEST_DATABASE_URL.
 */
import pg from "pg";
import { describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("connected commerce tables", () => {
  it("keeps payouts append-only, records each webhook once, and one store per salon", async () => {
    const db = new pg.Client({ connectionString: url });
    await db.connect();
    const q = async (sql: string, v: unknown[] = []) => (await db.query(sql, v)).rows;
    const fails = async (sql: string, v: unknown[], pattern: RegExp) => {
      await db.query("savepoint f");
      await expect(q(sql, v)).rejects.toThrow(pattern);
      await db.query("rollback to savepoint f");
    };
    try {
      await db.query("begin");
      const [a] = await q(`insert into businesses(name, policy_settings) values ('A','{}') returning id`);
      const [b] = await q(`insert into businesses(name, policy_settings) values ('B','{}') returning id`);
      const [p] = await q(`insert into payout_ledger(business_id, order_ref, status, amount_cents) values ($1,'O-1','pending',1200) returning id`, [a.id]);
      await fails(`update payout_ledger set amount_cents=1500 where id=$1`, [p.id], /can't be changed/);
      await fails(`delete from payout_ledger where id=$1`, [p.id], /can't be changed/);
      await fails(`insert into payout_ledger(business_id, order_ref, status, amount_cents) values ($1,'O-1','reversed',-1200)`, [a.id], /check/);
      await q(`insert into payout_ledger(business_id, order_ref, status, amount_cents, follows_id) values ($1,'O-1','reversed',-1200,$2)`, [a.id, p.id]);
      expect(await q(`select sum(amount_cents)::int n from payout_ledger where order_ref='O-1'`)).toEqual([{ n: 0 }]);

      await q(`insert into webhook_events(provider, event_id, topic) values ('shopify','evt-1','orders/create')`);
      await fails(`insert into webhook_events(provider, event_id, topic) values ('shopify','evt-1','orders/create')`, [], /duplicate key/);

      await q(`insert into shopify_connections(business_id, shop_domain, token_ciphertext) values ($1,'intensity.myshopify.com','x')`, [a.id]);
      await fails(`insert into shopify_connections(business_id, shop_domain, token_ciphertext) values ($1,'intensity.myshopify.com','y')`, [b.id], /duplicate key/);
      await fails(`insert into shopify_connections(business_id, shop_domain, token_ciphertext) values ($1,'evil.com','y')`, [b.id], /check/);

      const [prog] = await q(`insert into supplier_programs(name) values ('Program') returning id`);
      await fails(`insert into program_items(program_id, name, supplier_sku, min_price_cents, advertised_price_cents) values ($1,'Serum','S1',3000,2500)`, [prog.id], /check/);
      await fails(`insert into commission_versions(program_id, base_share_bp, above_floor_bp) values ($1,20000,10000)`, [prog.id], /check/);

      await q(`insert into link_clicks(business_id, link_key) values ($1,'link-1')`, [a.id]);
      await q(`delete from businesses where id=$1`, [a.id]);
      expect(await q(`select count(*)::int n from payout_ledger where business_id=$1`, [a.id])).toEqual([{ n: 0 }]);
    } finally {
      await db.query("rollback");
      await db.end();
    }
  });
});
