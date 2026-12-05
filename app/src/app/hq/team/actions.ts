"use server";

import { revalidatePath } from "next/cache";
import { audit, hqActor, hqOrigin, makeSetupLink } from "@/lib/hq/auth";
import { cleanRoles } from "@/lib/hq/roles";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendSetupEmail } from "../auth-actions";

type Result = { ok: true; link?: string; note?: string } | { ok: false; error: string };
const NOPE = { ok: false as const, error: "Only HQ owners can manage employees." };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function activeOwners(db: ReturnType<typeof createAdminClient>) {
  const { data } = await db.from("hq_staff").select("id").eq("active", true).contains("roles", ["owner"]);
  return (data ?? []).map((r) => r.id as string);
}

/** Invites an employee by email; they set a password and two-step sign-in from the link. */
export async function inviteEmployee(input: { email: string; name: string; roles: string[] }): Promise<Result> {
  const me = await hqActor(["owner"]);
  if (!me) return NOPE;
  const email = input.email.trim().toLowerCase();
  const roles = cleanRoles(input.roles);
  if (!EMAIL.test(email)) return { ok: false, error: "Enter a valid email address." };
  if (!roles.length) return { ok: false, error: "Pick at least one role." };
  const db = createAdminClient();
  const { data: existing } = await db.from("hq_staff").select("id,active").eq("email", email).maybeSingle();
  if (existing?.active) return { ok: false, error: "That person is already an employee. Change their roles below." };
  const name = input.name.trim().slice(0, 80);
  const { data: s, error } = existing
    ? await db.from("hq_staff").update({ active: true, roles, name, invited_by: me.id }).eq("id", existing.id).select("id").single()
    : await db.from("hq_staff").insert({ email, roles, name, invited_by: me.id }).select("id").single();
  if (error || !s) return { ok: false, error: "Couldn't add them. Try again." };
  const link = `${await hqOrigin()}/hq/setup/${await makeSetupLink(s.id, "invite", me.id)}`;
  let note: string | undefined;
  try { await sendSetupEmail(email, link, "invite"); } catch { note = "The email didn't send. Copy the link below and send it to them yourself."; }
  await audit(me, "employee.invite", { type: "hq_staff", id: s.id }, { email, roles });
  revalidatePath("/hq/team");
  return { ok: true, link, note };
}

export async function updateEmployee(id: string, input: { name: string; roles: string[] }): Promise<Result> {
  const me = await hqActor(["owner"]);
  if (!me) return NOPE;
  const roles = cleanRoles(input.roles);
  if (!roles.length) return { ok: false, error: "Pick at least one role." };
  const db = createAdminClient();
  if (!roles.includes("owner")) {
    const owners = await activeOwners(db);
    if (owners.length === 1 && owners[0] === id) return { ok: false, error: "HQ needs at least one owner. Make someone else an owner first." };
  }
  const { error } = await db.from("hq_staff").update({ name: input.name.trim().slice(0, 80), roles }).eq("id", id);
  if (error) return { ok: false, error: "Couldn't save. Try again." };
  await audit(me, "employee.update", { type: "hq_staff", id }, { roles });
  revalidatePath("/hq/team");
  return { ok: true };
}

/** Turning someone off ends their access at once, on every device. */
export async function setEmployeeActive(id: string, active: boolean): Promise<Result> {
  const me = await hqActor(["owner"]);
  if (!me) return NOPE;
  if (id === me.id && !active) return { ok: false, error: "You can't turn off your own account." };
  const db = createAdminClient();
  if (!active) {
    const owners = await activeOwners(db);
    if (owners.length === 1 && owners[0] === id) return { ok: false, error: "HQ needs at least one owner." };
  }
  const { error } = await db.from("hq_staff").update({ active }).eq("id", id);
  if (error) return { ok: false, error: "Couldn't save. Try again." };
  if (!active) await db.from("hq_setup_links").update({ used_at: new Date().toISOString() }).eq("staff_id", id).is("used_at", null);
  await audit(me, active ? "employee.turn_on" : "employee.turn_off", { type: "hq_staff", id });
  revalidatePath("/hq/team");
  return { ok: true };
}

/** A new link to set a password (a forgotten password or an expired invite). */
export async function sendEmployeeLink(id: string): Promise<Result> {
  const me = await hqActor(["owner"]);
  if (!me) return NOPE;
  const db = createAdminClient();
  const { data: s } = await db.from("hq_staff").select("id,email,active,auth_user_id").eq("id", id).maybeSingle();
  if (!s?.active) return { ok: false, error: "Turn their account on first." };
  const purpose = s.auth_user_id ? "reset" : "invite";
  const link = `${await hqOrigin()}/hq/setup/${await makeSetupLink(s.id, purpose, me.id)}`;
  let note: string | undefined;
  try { await sendSetupEmail(s.email as string, link, purpose); } catch { note = "The email didn't send. Copy the link and send it yourself."; }
  await audit(me, "employee.send_link", { type: "hq_staff", id });
  return { ok: true, link, note };
}

/** For a lost phone: removes their authenticator so they set it up again at next sign-in. */
export async function resetTwoStep(id: string): Promise<Result> {
  const me = await hqActor(["owner"]);
  if (!me) return NOPE;
  const db = createAdminClient();
  const { data: s } = await db.from("hq_staff").select("auth_user_id").eq("id", id).maybeSingle();
  if (!s?.auth_user_id) return { ok: false, error: "They haven't signed in yet." };
  const { data: f } = await db.auth.admin.mfa.listFactors({ userId: s.auth_user_id as string });
  for (const x of f?.factors ?? []) await db.auth.admin.mfa.deleteFactor({ userId: s.auth_user_id as string, id: x.id });
  await audit(me, "employee.reset_two_step", { type: "hq_staff", id });
  revalidatePath("/hq/team");
  return { ok: true, note: "Done. They'll set up their authenticator again at their next sign-in." };
}
