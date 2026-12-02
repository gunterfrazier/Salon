import { randomUUID } from "node:crypto";
import pg from "pg";
import { describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("book_inbox_appointment", () => {
  it("commits once, respects the conversation and keeps the deposit pending", async () => {
    const db = new pg.Client({ connectionString: url });
    await db.connect();
    const rows = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;
    try {
      await db.query("begin");
      const [salon, other] = await rows("insert into businesses(name,policy_settings) values ('Inbox test','{}'),('Other','{}') returning id");
      const [staffer, otherStaffer] = await rows("insert into staff(business_id,display_name) values ($1,'Stylist'),($2,'Other') returning id", [salon.id, other.id]);
      const [category] = await rows("insert into service_categories(business_id,key,name) values ($1,'cut','Cut') returning id", [salon.id]);
      const [service] = await rows("insert into services(business_id,category_id,key,name,price_type,price_cents,active_min) values ($1,$2,'cut','Cut','fixed',6000,45) returning id", [salon.id, category.id]);
      const [client, differentClient] = await rows("insert into clients(business_id,first_name) values ($1,'Client'),($1,'Other') returning id", [salon.id]);
      const [thread] = await rows("insert into inbox_threads(business_id,client_id,channel,contact) values ($1,$2,'sms','2025550106') returning id", [salon.id, client.id]);
      const start = "2030-06-21T13:00:00Z";
      const end = "2030-06-21T13:45:00Z";
      const payload = { business_id: salon.id, staff_id: staffer.id, client_id: client.id, start_at: start, end_at: end, status: "pending", deposit_required_cents: 1500,
        services: [{ service_id: service.id, list_price_cents: 6000, price_quoted_cents: 6000, busy: [{ phase: "active", start, end }] }] };
      const book = async (request: string, actor = staffer.id, data = payload) => (await rows(
        "select * from book_inbox_appointment($1::jsonb,$2,$3,$4)", [JSON.stringify(data), thread.id, actor, request],
      ))[0];
      const fails = async (request: string, actor: string, data: typeof payload, code: string) => {
        await db.query("savepoint failure");
        await expect(book(request, actor, data)).rejects.toMatchObject({ code });
        await db.query("rollback to savepoint failure");
      };

      await fails(randomUUID(), otherStaffer.id, payload, "42501");
      await fails(randomUUID(), staffer.id, { ...payload, client_id: differentClient.id }, "42501");
      const key = randomUUID();
      const booked = await book(key);
      expect(booked).toMatchObject({ created: true, appointment_id: expect.any(String) });
      expect(await book(key)).toEqual({ ...booked, created: false });
      await fails(randomUUID(), staffer.id, { ...payload, ...{ allow_overlap: true } }, "23P01");
      const [appointment] = await rows("select status,deposit_required_cents from appointments where id=$1", [booked.appointment_id]);
      expect(appointment).toEqual({ status: "pending", deposit_required_cents: 1500 });
      await db.query("update inbox_threads set status='closed' where id=$1", [thread.id]);
      await fails(randomUUID(), staffer.id, payload, "42501");
      expect(await book(key)).toEqual({ ...booked, created: false });
      const [grants] = await rows("select has_function_privilege('authenticated','public.book_inbox_appointment(jsonb,uuid,uuid,uuid)','execute') as rpc");
      expect(grants.rpc).toBe(false);
      const [count] = await rows("select count(*)::int as n from inbox_booking_requests where business_id=$1", [salon.id]);
      expect(count.n).toBe(1);
    } finally {
      await db.query("rollback");
      await db.end();
    }
  });
});
