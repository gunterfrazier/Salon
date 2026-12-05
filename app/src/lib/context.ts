import "server-only";
import { cache } from "react";
import { cleanOverrides, cleanPersonal, permissionsFor, type Permission, type Role } from "./auth/permissions";
import { redirect } from "next/navigation";
import type { PolicySettings } from "./policy/types";
import type { StoredMethods } from "./payments/settings";
import type { BundleRule } from "./pricing/discounts";
import type { HolidayRule } from "./schedule/holidays";
import { linkedCustomer } from "./auth/whoami";
import { ensureBusinessFor } from "./setup/bootstrap";
import { createClient } from "./supabase/server";
import { createAdminClient } from "./supabase/admin";
import { withoutDeposits } from "./features/effects";
import { isLegacy, resolveFeatures, trimPermissions, type Feature } from "./features/catalog";

export type Hours = Partial<Record<"sun" | "mon" | "tue" | "wed" | "thu" | "fri" | "sat", [string, string] | null>>;

export interface Business {
  id: string;
  name: string;
  timezone: string;
  business_hours: Hours;
  policy_settings: PolicySettings;
  pricing_rules: { bundles?: BundleRule[] };
  payment_methods: StoredMethods;
  booking_settings: Record<string, unknown>;
  holidays: { rules?: HolidayRule[] } | null;
  notification_settings: Record<string, unknown> | null;
  role_permissions: Record<string, unknown> | null;
  /** A salon, or a stylist's own business. */
  kind?: "salon" | "solo";
  group_id?: string | null;
  /** This salon's own feature choices (null: never chosen). */
  features?: Record<string, boolean> | null;
  setup_profile?: "solo" | "team" | "multi" | null;
  survey_settings?: unknown;
}

/**
 * Signed-in user, their staff record and business. Redirects to /login when
 * signed out; first-run setup happens here for owners.
 */
export const getContext = cache(async function getContext() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/app/login");

  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const businessId = await ensureBusinessFor(user, { support: aal?.currentLevel === "aal2" });
  if (!businessId) {
    // Not on the salon team: clients go to their own page.
    const customer = await linkedCustomer(user);
    redirect(customer ? "/app/me" : "/app/login?error=noaccess");
  }

  const [{ data: business, error }, { data: staff }] = await Promise.all([
    supabase.from("businesses").select("id,name,timezone,business_hours,policy_settings,pricing_rules,payment_methods,booking_settings,holidays,notification_settings,role_permissions,kind,group_id,features,setup_profile,survey_settings").eq("id", businessId).single(),
    supabase.from("staff").select("id,display_name,role,permissions,support_until").eq("business_id", businessId).eq("auth_user_id", user.id).single(),
  ]);
  if (error || !business || !staff) throw new Error(`Couldn't load salon: ${error?.message ?? "missing staff record"}`);

  const b = business as Business;
  // The organization's defaults live on the group, read through the server only.
  let groupDefaults: unknown = null;
  if (b.group_id) {
    const { data: group } = await createAdminClient().from("salon_groups").select("feature_defaults").eq("id", b.group_id).maybeSingle();
    groupDefaults = group?.feature_defaults ?? null;
  }
  const features = resolveFeatures(groupDefaults, b.features);
  // Deposits off: no deposit is asked for anywhere, whatever the saved policy says.
  if (!features.has("deposits")) b.policy_settings = withoutDeposits(b.policy_settings);
  const perms = trimPermissions(permissionsFor(staff.role, cleanOverrides(b.role_permissions), cleanPersonal(staff.permissions)), features, staff.role);
  return {
    supabase,
    user,
    business: b,
    staff: { id: staff.id, display_name: staff.display_name, role: staff.role, supportUntil: (staff.support_until as string | null) ?? null } as { id: string; display_name: string; role: Role; supportUntil: string | null },
    perms,
    can: (p: Permission) => perms.has(p),
    features,
    /** Never chose features: everything works as before. */
    legacyFeatures: isLegacy(groupDefaults, b.features),
    has: (f: Feature) => features.has(f),
  };
});

export type Ctx = Awaited<ReturnType<typeof getContext>>;

/** For pages: the context, or back to Today when this person isn't allowed in. */
export async function requirePermission(p: Permission | Permission[]): Promise<Ctx> {
  const ctx = await getContext();
  const list = Array.isArray(p) ? p : [p];
  if (!list.some((x) => ctx.can(x))) redirect("/app/today?denied=1");
  return ctx;
}

/** For pages outside the staff menu (print views, TV players): the team can't open a turned-off feature. */
export async function requireFeature(f: Feature): Promise<Ctx> {
  const ctx = await getContext();
  if (!ctx.has(f) && ctx.staff.role !== "owner") redirect(`/app/today?off=${f}`);
  return ctx;
}

/**
 * For server actions in a feature's area: an error when the feature is off.
 * The owner may still finish what's under way (refunds, orders, appointments).
 */
export function featureOff(ctx: Ctx, f: Feature): { ok: false; error: string } | null {
  if (ctx.has(f) || ctx.staff.role === "owner") return null;
  return { ok: false, error: "This part of Chairvana is turned off for your salon. Ask the owner." };
}

/** For server actions: an error result when not allowed, else null. */
export function denied(ctx: Ctx, p: Permission): { ok: false; error: string } | null {
  return ctx.can(p) ? null : { ok: false, error: "Your role doesn't allow this. Ask the salon owner." };
}
