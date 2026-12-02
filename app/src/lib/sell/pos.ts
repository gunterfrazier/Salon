import "server-only";
import type { Ctx } from "../context";
import { MANUAL_METHODS } from "../data/calendar";
import { loadProducts } from "../data/inventory";
import { salesProductLabel, sellableProduct } from "../inventory/stock";
import { mergeMethods } from "../payments/settings";

/** Everything the point-of-sale screen needs: products, clients (optional on a sale), packages and payment methods. */
export async function posData(ctx: Ctx) {
  const [products, { data: clients }, { data: tpls }] = await Promise.all([
    loadProducts(ctx.supabase, ctx.business.id),
    ctx.supabase.from("clients").select("id,first_name,last_name,phone").eq("business_id", ctx.business.id).order("first_name").limit(5000),
    ctx.supabase.from("package_templates").select("id,name,visits,price_cents,expire_months,services(name)").eq("business_id", ctx.business.id).eq("active", true).order("name"),
  ]);
  const enabled = new Set(mergeMethods(ctx.business.payment_methods).filter((m) => m.enabled).map((m) => m.key));
  return {
    products: products.filter(sellableProduct).map((p) => ({ id: p.id, label: salesProductLabel(p), priceCents: p.priceCents, onHand: p.onHand, barcode: p.barcode, retail: p.kind === "retail" })),
    clients: (clients ?? []).map((c) => ({ id: c.id as string, name: [c.first_name, c.last_name].filter(Boolean).join(" "), phone: c.phone as string | null })),
    templates: (tpls ?? []).map((t) => ({ id: t.id as string, name: t.name as string, visits: t.visits as number, priceCents: t.price_cents as number, expireMonths: t.expire_months as number | null, serviceName: (t.services as unknown as { name: string } | null)?.name ?? "service" })),
    methods: MANUAL_METHODS.filter((m) => m.key === "cash" || m.key === "other" || enabled.has(m.key)),
  };
}
