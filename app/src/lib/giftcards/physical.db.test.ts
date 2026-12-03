/** Physical gift cards against a real Postgres (runs only with TEST_DATABASE_URL). */
import pg from "pg";
import { describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("physical gift cards", () => {
  it("adds stock, activates on sale with the amount, and won't sell or spend a card twice", async () => {
    const db = new pg.Client({ connectionString: url });
    await db.connect();
    const q = async (sql: string, v: unknown[] = []) => (await db.query(sql, v)).rows;
    const err = async (sql: string, v: unknown[] = []) => {
      await db.query("savepoint s");
      try {
        await db.query(sql, v);
        return null;
      } catch (e) {
        return (e as Error).message;
      } finally {
        await db.query("rollback to savepoint s");
      }
    };
    try {
      await db.query("begin");
      const [b] = await q(`insert into businesses(name, policy_settings) values ('Cards','{}') returning id`);
      const sell = (num: string | null, cents: number) =>
        `select sell_gift_card('${JSON.stringify({ business_id: b.id, amount_cents: cents, method: "cash", card_number: num })}'::jsonb) r`;

      // Stock: three printed cards, one already on file is skipped.
      expect((await q(`select register_gift_cards($1, $2) n`, [b.id, ["INT0001", "INT0002", "INT0003"]]))[0].n).toBe(3);
      expect((await q(`select register_gift_cards($1, $2) n`, [b.id, ["INT0003", "INT0004"]]))[0].n).toBe(1);
      expect(await err(`select register_gift_cards($1, $2)`, [b.id, ["bad-number"]])).toMatch(/Check card number/);
      const [stock] = await q(`select count(*)::int n, sum(balance_cents)::int cents from gift_cards where business_id = $1 and status = 'inactive'`, [b.id]);
      expect(stock).toEqual({ n: 4, cents: 0 });

      // A stock card can't be spent before it's sold.
      const [inactive] = await q(`select id from gift_cards where business_id = $1 and card_number = 'INT0001'`, [b.id]);
      expect(await err(`select redeem_gift_card($1, $2, 100, null, 'x')`, [b.id, inactive.id])).toMatch(/not found/i);

      // Selling activates it with the amount and records the sale.
      const [{ r }] = await q(sell("INT0001", 5000));
      expect(r.card_number).toBe("INT0001");
      const [card] = await q(`select status, initial_cents, balance_cents from gift_cards where id = $1`, [r.id]);
      expect(card).toEqual({ status: "active", initial_cents: 5000, balance_cents: 5000 });
      const [pay] = await q(`select amount_cents, note from payments where business_id = $1 and kind = 'gift_card'`, [b.id]);
      expect(pay).toEqual({ amount_cents: 5000, note: "gift_card:INT0001" });

      // Not twice, and a card that wasn't in stock is added and activated.
      expect(await err(sell("INT0001", 2500))).toMatch(/already active with \$50\.00/);
      const [{ r: fresh }] = await q(sell("6035710000123456", 2500));
      expect((await q(`select status, balance_cents from gift_cards where id = $1`, [fresh.id]))[0]).toEqual({ status: "active", balance_cents: 2500 });

      // Spending works like any gift card.
      expect((await q(`select redeem_gift_card($1, $2, 1500, null, 'checkout') left`, [b.id, r.id]))[0].left).toBe(3500);

      // Stock rows must have nothing on them; sold ones must.
      expect(await err(`insert into gift_cards(business_id, code, card_number, initial_cents, balance_cents, status) values ($1, 'ZZZZZZZZ', 'INT9999', 500, 500, 'inactive')`, [b.id])).toMatch(/check/i);
      // Digital codes still work as before.
      const [{ r: digital }] = await q(sell(null, 1000));
      expect(digital.card_number).toBeNull();
      expect(digital.code).toMatch(/^[A-Z0-9]{8}$/);
    } finally {
      await db.query("rollback");
      await db.end();
    }
  });
});
