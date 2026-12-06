import pg from "pg";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
describe.skipIf(!url)("atomic order stock transition", () => {
  it("allows only one of two salons to ship the last unit and rolls back the other", async () => {
    const db = new pg.Client({ connectionString: url });
    const a = new pg.Client({ connectionString: url });
    const b = new pg.Client({ connectionString: url });
    await Promise.all([db.connect(), a.connect(), b.connect()]);
    const q = async (sql: string, values: unknown[] = []) => (await db.query(sql, values)).rows;
    const tag = randomUUID();
    const businessIds: string[] = [];
    let brandId: string | undefined, productId: string | undefined, variantId: string | undefined;
    const orderIds: string[] = [];
    try {
      const [brand] = await q("insert into hv_brands(name) values ($1) returning id",[tag]); brandId=brand.id;
      const [product] = await q("insert into hv_products(brand_id,name,fulfilled_by) values ($1,$2,'warehouse') returning id",[brandId,tag]); productId=product.id;
      const [variant] = await q("insert into hv_variants(product_id,sku,wholesale_cents) values ($1,$2,100) returning id",[productId,tag]); variantId=variant.id;
      await q("insert into hv_lots(variant_id,on_hand,lot) values ($1,1,$2)",[variantId,tag]);
      for(let i=0;i<2;i++){
        const [business] = await q("insert into businesses(name,policy_settings) values ($1,'{}') returning id",[tag+i]); businessIds.push(business.id);
        const [order] = await q("insert into hv_orders(business_id,payment_method,fulfillment,subtotal_cents,total_cents,status) values ($1,'terms','ship',100,100,'processing') returning id",[business.id]); orderIds.push(order.id);
        await q("insert into hv_order_lines(order_id,variant_id,sku,name,qty,unit_cents,line_cents) values ($1,$2,$3,$3,1,100,100)",[order.id,variantId,tag]);
      }
      const ship = (c: pg.Client,id:string) => c.query("select hv_move_order_stock($1,'processing','shipped','Test','{}')",[id]);
      const attempts = await Promise.allSettled([ship(a,orderIds[0]),ship(b,orderIds[1])]);
      expect(attempts.filter(r=>r.status==="fulfilled")).toHaveLength(1);
      const failure=attempts.find(r=>r.status==="rejected");
      expect(failure?.status==="rejected" && failure.reason.message).toMatch(/Warehouse stock is short/);
      expect((await q("select on_hand from hv_lots where variant_id=$1",[variantId]))[0].on_hand).toBe(0);
      expect(await q("select status,stock_taken_at is not null as taken from hv_orders where id=any($1::uuid[]) order by status",[orderIds])).toEqual([{status:"processing",taken:false},{status:"shipped",taken:true}]);
      expect((await q("select sum(change)::int as n from hv_stock_moves where variant_id=$1",[variantId]))[0].n).toBe(-1);
    } finally {
      try {
        if(variantId) await q("delete from hv_stock_moves where variant_id=$1",[variantId]);
        if(orderIds.length) await q("delete from hv_orders where id=any($1::uuid[])",[orderIds]);
        if(variantId) await q("delete from hv_lots where variant_id=$1",[variantId]);
        if(variantId) await q("delete from hv_variants where id=$1",[variantId]);
        if(productId) await q("delete from hv_products where id=$1",[productId]);
        if(brandId) await q("delete from hv_brands where id=$1",[brandId]);
        if(businessIds.length) await q("delete from businesses where id=any($1::uuid[])",[businessIds]);
      } finally { await Promise.all([db.end(),a.end(),b.end()]); }
    }
  });
});
