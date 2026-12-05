import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isOwnerEmail } from "../auth/owners";
import { createAdminClient } from "../supabase/admin";
import { createClient } from "../supabase/server";
import { hasRole, type HqRole } from "./roles";

export interface HqStaff {
  id: string;
  email: string;
  name: string;
  roles: string[];
  authUserId: string | null;
}

export type HqState =
  | { state: "signed-out" }
  | { state: "not-staff"; email: string }
  | { state: "needs-two-step"; staff: HqStaff; enrolled: boolean }
  | { state: "ok"; staff: HqStaff };

const row = (r: Record<string, unknown>): HqStaff => ({ id: r.id as string, email: r.email as string, name: (r.name as string) || (r.email as string).split("@")[0], roles: (r.roles as string[]) ?? [], authUserId: (r.auth_user_id as string | null) ?? null });

/**
 * Who is signed in to HQ, and how far. An app owner (OWNER_EMAILS) is made an
 * HQ owner the first time they sign in here, so HQ is never locked out.
 */
export async function hqState(): Promise<HqState> {
  const supabase = await createClient();
  const { data: u } = await supabase.auth.getUser();
  const user = u?.user;
  if (!user?.email) return { state: "signed-out" };
  const db = createAdminClient();
  const email = user.email.toLowerCase();
  let { data: s } = await db.from("hq_staff").select("id,email,name,roles,auth_user_id,active,last_seen_at").eq("email", email).maybeSingle();
  if (!s && isOwnerEmail(email)) {
    const { data: made } = await db.from("hq_staff").insert({ email, roles: ["owner"], auth_user_id: user.id }).select("id,email,name,roles,auth_user_id,active,last_seen_at").single();
    s = made;
  }
  if (!s || !s.active) return { state: "not-staff", email };
  if (!s.auth_user_id) await db.from("hq_staff").update({ auth_user_id: user.id }).eq("id", s.id);
  else if (s.auth_user_id !== user.id) return { state: "not-staff", email };
  const staff = row({ ...s, auth_user_id: user.id });
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.currentLevel !== "aal2") {
    const { data: f } = await supabase.auth.mfa.listFactors();
    return { state: "needs-two-step", staff, enrolled: (f?.totp ?? []).some((x) => x.status === "verified") };
  }
  if (!s.last_seen_at || Date.now() - new Date(s.last_seen_at as string).getTime() > 10 * 60_000) {
    await db.from("hq_staff").update({ last_seen_at: new Date().toISOString() }).eq("id", s.id);
  }
  return { state: "ok", staff };
}

/** For HQ pages: the employee, or off to sign-in / two-step / home. */
export async function requireHq(need: readonly HqRole[] | "any" = "any", mode: "change" | "view" = "view"): Promise<HqStaff> {
  const s = await hqState();
  if (s.state === "signed-out") redirect("/hq/login");
  if (s.state === "not-staff") redirect("/hq/login?error=not-staff");
  if (s.state === "needs-two-step") redirect("/hq/two-step");
  if (!hasRole(s.staff.roles, need, mode)) redirect("/hq?denied=1");
  return s.staff;
}

/** For HQ actions: the employee if they're fully signed in with the role, else null. */
export async function hqActor(need: readonly HqRole[] | "any" = "any"): Promise<HqStaff | null> {
  const s = await hqState();
  return s.state === "ok" && hasRole(s.staff.roles, need) ? s.staff : null;
}

/** Records an HQ action in the audit log. */
export async function audit(staff: HqStaff | null, action: string, target?: { type: string; id: string } | null, detail: Record<string, unknown> = {}) {
  const h = await headers();
  const ip = h.get("cf-connecting-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  await createAdminClient().from("hq_audit").insert({ staff_id: staff?.id ?? null, email: staff?.email ?? null, action, target_type: target?.type ?? null, target_id: target?.id ?? null, detail, ip });
}

export const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

/** A one-time link to set a password (valid 48 hours for invites, 1 hour for resets). */
export async function makeSetupLink(staffId: string, purpose: "invite" | "reset", by: string | null): Promise<string> {
  const token = randomBytes(32).toString("hex");
  const hours = purpose === "invite" ? 48 : 1;
  await createAdminClient().from("hq_setup_links").insert({ token_hash: hashToken(token), staff_id: staffId, purpose, created_by: by, expires_at: new Date(Date.now() + hours * 3_600_000).toISOString() });
  return token;
}

export async function hqOrigin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "hq.chairvana.app";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}
