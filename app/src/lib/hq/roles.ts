/** Chairvana HQ roles and what each can open. An employee can hold several. */

export type HqRole = "owner" | "support" | "catalog" | "orders" | "warehouse" | "driver" | "finance" | "read_only";

export const HQ_ROLES: { key: HqRole; label: string; can: string }[] = [
  { key: "owner", label: "Owner", can: "Everything, including employees, roles and payouts" },
  { key: "support", label: "Support", can: "Tickets, salon accounts, support access, announcements, salon approvals" },
  { key: "catalog", label: "Catalog", can: "Brands, products, prices, photos and safety data sheets" },
  { key: "orders", label: "Orders", can: "Salon and store orders, payments, credits and returns" },
  { key: "warehouse", label: "Warehouse", can: "Receiving, stock, picking, packing, labels and pickups" },
  { key: "driver", label: "Driver", can: "Today's delivery route and proof of delivery" },
  { key: "finance", label: "Finance", can: "Invoices, terms, payouts, tax and reports" },
  { key: "read_only", label: "Read only", can: "Looks at everything, changes nothing" },
];

export const roleLabel = (r: string) => HQ_ROLES.find((x) => x.key === r)?.label ?? r;
export const isRole = (r: unknown): r is HqRole => HQ_ROLES.some((x) => x.key === r);

/**
 * May someone with these roles do this? `need` lists the roles that can;
 * owners can do everything. `view` also lets Read only in (looking, not changing).
 */
export function hasRole(roles: readonly string[], need: readonly HqRole[] | "any", mode: "change" | "view" = "change"): boolean {
  if (roles.includes("owner")) return true;
  if (need === "any") return roles.length > 0;
  if (mode === "view" && roles.includes("read_only")) return true;
  return need.some((r) => roles.includes(r));
}

/** HQ sections, who sees each in the menu. */
export const HQ_NAV: { href: string; label: string; need: readonly HqRole[] | "any" }[] = [
  { href: "/hq", label: "Home", need: "any" },
  { href: "/hq/support", label: "Support", need: ["support"] },
  { href: "/hq/salons", label: "Salons", need: ["support", "finance", "orders"] },
  { href: "/hq/orders", label: "Orders", need: ["orders", "warehouse", "finance"] },
  { href: "/hq/finance", label: "Finance", need: ["finance"] },
  { href: "/hq/payouts", label: "Payouts", need: ["finance"] },
  { href: "/hq/returns", label: "Returns", need: ["orders", "warehouse", "finance"] },
  { href: "/hq/delivery", label: "Delivery", need: ["driver", "orders", "warehouse"] },
  { href: "/hq/warehouse", label: "Warehouse", need: ["warehouse", "orders", "catalog", "finance"] },
  { href: "/hq/catalog", label: "Catalog", need: ["catalog", "orders", "warehouse", "finance"] },
  { href: "/hq/announcements", label: "Announcements", need: ["support"] },
  { href: "/hq/help-center", label: "Help center", need: ["support"] },
  { href: "/hq/rollouts", label: "Rollouts", need: ["support"] },
  { href: "/hq/app-feedback", label: "App feedback", need: ["support"] },
  { href: "/hq/team", label: "Employees", need: ["owner"] },
  { href: "/hq/audit", label: "Audit log", need: ["owner"] },
];

export function navFor(roles: readonly string[]) {
  return HQ_NAV.filter((n) => hasRole(roles, n.need, "view"));
}

/** Cleans a role list from a form: known roles only, no repeats, at least one. */
export function cleanRoles(raw: unknown): HqRole[] {
  const list = (Array.isArray(raw) ? raw : []).filter(isRole);
  return [...new Set(list)];
}

/** Where an HQ address is served: hq.* hosts get HQ at the root; the public site never serves it. */
export function hqHost(host: string | null | undefined): "hq" | "public" | "other" {
  const h = (host ?? "").toLowerCase().split(":")[0];
  if (h.startsWith("hq.")) return "hq";
  if (h === "chairvana.app" || h === "www.chairvana.app") return "public";
  return "other";
}
