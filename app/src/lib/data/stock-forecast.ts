import "server-only";
import type { Ctx } from "../context";
import { projectServiceStock, type ForecastVisit } from "../inventory/forecast";
import { createAdminClient } from "../supabase/admin";
import { addDays, todayIn, zonedToUtc } from "../time/zone";
import { calendarStaff } from "./calendar";
import { loadProducts } from "./inventory";
import { all } from "./reports";

type VisitRow = {
  id: string;
  client_id: string;
  staff_id: string;
  start_at: string;
  appointment_services: { service_id: string; services: { stage: string } | null }[];
};

const visitCols = "id,client_id,staff_id,start_at,appointment_services(service_id,services(stage))";
const batches = <T,>(items: T[]) => Array.from({ length: Math.ceil(items.length / 200) }, (_, index) => items.slice(index * 200, (index + 1) * 200));

function chemicalVisits(rows: VisitRow[]): ForecastVisit[] {
  return rows.flatMap((row) => {
    const chemicalServices = row.appointment_services.filter((line) => line.services?.stage === "chemical")
      .map((line) => line.service_id);
    return chemicalServices.length ? [{ id: row.id, clientId: row.client_id, staffId: row.staff_id, start: new Date(row.start_at).toISOString(), chemicalServices }] : [];
  });
}

export async function loadStockForecast(ctx: Ctx, now = new Date()) {
  const { business, supabase } = ctx;
  const tz = business.timezone;
  const from = todayIn(tz, now);
  const through = addDays(from, 6);
  const start = now.toISOString();
  const end = zonedToUtc(addDays(through, 1), 0, tz).toISOString();
  const lookback = zonedToUtc(addDays(from, -180), 0, tz).toISOString();
  const staffIds = (await calendarStaff(ctx)).map((staff) => staff.id);
  const upcoming = staffIds.length ? chemicalVisits(await all<VisitRow>(() => supabase.from("appointments").select(visitCols)
    .eq("business_id", business.id).in("staff_id", staffIds).in("status", ["booked", "confirmed"])
    .gte("start_at", start).lt("start_at", end).order("start_at").order("id"))) : [];

  const completed: ForecastVisit[] = [];
  const clients = [...new Set(upcoming.map((visit) => visit.clientId))];
  for (const ids of batches(clients)) {
    completed.push(...chemicalVisits(await all<VisitRow>(() => supabase.from("appointments").select(visitCols)
      .eq("business_id", business.id).in("staff_id", staffIds).in("client_id", ids).eq("status", "completed")
      .gte("start_at", lookback).lt("start_at", start).order("start_at").order("id"))));
  }

  const usage = [];
  for (const ids of batches(completed.map((visit) => visit.id))) {
    const moves = await all<{ appointment_id: string; product_id: string; change: number | string }>(() => supabase.from("stock_moves")
      .select("appointment_id,product_id,change").eq("business_id", business.id).eq("reason", "used")
      .in("appointment_id", ids).order("id"));
    usage.push(...moves.map((row) => ({ appointmentId: row.appointment_id, productId: row.product_id, containers: -Number(row.change) })));
  }

  const products = usage.length ? await loadProducts(supabase, business.id) : [];
  const committed = new Map<string, number>();
  if (usage.length) {
    const admin = createAdminClient();
    for (const ids of batches([...new Set(usage.map((item) => item.productId))])) {
      // Same active pickup holds as reserved_qty(), with no customer fields.
      const lines = await all<{ product_id: string; qty: number }>(() => admin.from("shop_order_lines")
        .select("product_id,qty,shop_orders!inner(business_id,status,expires_at)").in("product_id", ids)
        .eq("shop_orders.business_id", business.id).in("shop_orders.status", ["reserved", "ready"])
        .gt("shop_orders.expires_at", start).order("id"));
      for (const line of lines) committed.set(line.product_id, (committed.get(line.product_id) ?? 0) + line.qty);
    }
  }

  const forecast = projectServiceStock(upcoming, completed, usage,
    products.map((product) => ({ id: product.id, onHand: product.onHand, minQty: product.minQty, reserved: committed.get(product.id) ?? 0 })));
  return { from, through, start, upcoming: upcoming.length, ...forecast, productById: new Map(products.map((product) => [product.id, product])) };
}
