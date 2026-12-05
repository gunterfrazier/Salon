"use server";

import { redirect } from "next/navigation";
import { isOwnerEmail } from "@/lib/auth/owners";
import { audit, hashToken, hqOrigin, hqState, makeSetupLink } from "@/lib/hq/auth";
import { configuredSender } from "@/lib/notify/provider";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type FormState = { status: "idle" | "sent" | "error"; message?: string };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function hqSignIn(_: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  if (!EMAIL.test(email) || !password) return { status: "error", message: "Enter your email and password." };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { status: "error", message: /rate|too many/i.test(error.message) ? "Too many tries. Wait a minute and try again." : "Email or password didn't match." };
  const s = await hqState();
  if (s.state === "not-staff" || s.state === "signed-out") {
    await supabase.auth.signOut();
    return { status: "error", message: "This account isn't a Chairvana employee account." };
  }
  await audit(s.staff, "sign_in.password");
  redirect(s.state === "ok" ? "/hq" : "/hq/two-step");
}

/**
 * Emails a link to set a password: for a first sign-in or a forgotten one.
 * Sent only to active employees (and app owners, who become HQ owners); the
 * reply is the same either way so the page doesn't reveal who works here.
 */
export async function hqSendSetupLink(_: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!EMAIL.test(email)) return { status: "error", message: "Enter your email address first." };
  const sent: FormState = { status: "sent", message: email };
  const db = createAdminClient();
  let { data: s } = await db.from("hq_staff").select("id,active").eq("email", email).maybeSingle();
  if (!s && isOwnerEmail(email)) ({ data: s } = await db.from("hq_staff").insert({ email, roles: ["owner"] }).select("id,active").single());
  if (!s?.active) return sent;
  const { count } = await db.from("hq_setup_links").select("token_hash", { count: "exact", head: true }).eq("staff_id", s.id).gte("created_at", new Date(Date.now() - 15 * 60_000).toISOString());
  if ((count ?? 0) >= 3) return sent;
  const token = await makeSetupLink(s.id, "reset", null);
  await sendSetupEmail(email, `${await hqOrigin()}/hq/setup/${token}`, "reset");
  return sent;
}

export async function sendSetupEmail(to: string, link: string, purpose: "invite" | "reset") {
  const mail = configuredSender().email;
  if (!mail) throw new Error("Email isn't set up");
  const body = purpose === "invite"
    ? `You've been invited to Chairvana HQ, the employee workspace for Chairvana and Hairvana.\n\nSet your password here (the link works for 48 hours):\n${link}\n\nYou'll also set up two-step sign-in with an authenticator app.`
    : `Here's your link to set a Chairvana HQ password. It works for 1 hour:\n${link}\n\nDidn't ask for this? You can ignore this email.`;
  await mail(to, purpose === "invite" ? "Your Chairvana HQ invitation" : "Set your Chairvana HQ password", body, { fromName: "Chairvana HQ" });
}

/** Sets the password from a setup link, then signs in. */
export async function hqSetPassword(_: FormState, form: FormData): Promise<FormState> {
  const token = String(form.get("token") ?? "");
  const password = String(form.get("password") ?? "");
  const again = String(form.get("again") ?? "");
  if (!/^[0-9a-f]{64}$/.test(token)) return { status: "error", message: "This link isn't valid." };
  if (password.length < 12) return { status: "error", message: "Use at least 12 characters." };
  if (password !== again) return { status: "error", message: "The two passwords don't match." };
  const db = createAdminClient();
  const { data: link } = await db.from("hq_setup_links").select("token_hash,staff_id,expires_at,used_at,hq_staff(id,email,active,auth_user_id)").eq("token_hash", hashToken(token)).maybeSingle();
  const st = link?.hq_staff as unknown as { id: string; email: string; active: boolean; auth_user_id: string | null } | null;
  if (!link || link.used_at || new Date(link.expires_at) < new Date() || !st?.active) return { status: "error", message: "This link has expired or was already used. Ask for a new one on the sign-in page." };
  // Claim the link first so it works once.
  const { data: claimed } = await db.from("hq_setup_links").update({ used_at: new Date().toISOString() }).eq("token_hash", link.token_hash).is("used_at", null).select("token_hash");
  if (!claimed?.length) return { status: "error", message: "This link was already used." };
  let uid = st.auth_user_id;
  if (!uid) {
    const { data: made, error } = await db.auth.admin.createUser({ email: st.email, password, email_confirm: true });
    if (made?.user) uid = made.user.id;
    else if (error && /already|exists|registered/i.test(error.message)) {
      const { data: found } = await db.rpc("auth_user_id_for_email", { p_email: st.email });
      uid = (found as string | null) ?? null;
    }
    if (!uid) return { status: "error", message: "Couldn't set up the account. Ask an owner for a new invite." };
    await db.from("hq_staff").update({ auth_user_id: uid }).eq("id", st.id);
  }
  const { error: pwErr } = await db.auth.admin.updateUserById(uid, { password });
  if (pwErr) return { status: "error", message: /weak|short|pwned|known/i.test(pwErr.message) ? "That password is too common. Pick another." : "Couldn't save the password. Try again." };
  const supabase = await createClient();
  await supabase.auth.signInWithPassword({ email: st.email, password });
  await audit({ id: st.id, email: st.email, name: "", roles: [], authUserId: uid }, "password.set", null, { via: "setup link" });
  redirect("/hq/two-step");
}

export async function hqSignOut() {
  const s = await hqState();
  if (s.state === "ok" || s.state === "needs-two-step") await audit(s.staff, "sign_out");
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/hq/login");
}

/** Starts setting up an authenticator app: the QR code to scan. */
export async function hqEnrollTotp(): Promise<{ ok: true; factorId: string; qr: string; secret: string } | { ok: false; error: string }> {
  const s = await hqState();
  if (s.state !== "needs-two-step") return { ok: false, error: "Sign in first." };
  const supabase = await createClient();
  // Clear any half-finished setup so a new QR code can be made.
  const { data: f } = await supabase.auth.mfa.listFactors();
  for (const x of f?.all ?? []) if (x.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: x.id });
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: `Chairvana HQ ${new Date().toISOString().slice(0, 10)}` });
  if (error || !data) return { ok: false, error: "Couldn't start two-step setup. Try again." };
  return { ok: true, factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
}

/** Checks the 6-digit code from the authenticator app (first setup or every sign-in). */
export async function hqVerifyTotp(_: FormState, form: FormData): Promise<FormState> {
  const code = String(form.get("code") ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return { status: "error", message: "Enter the 6-digit code from your authenticator app." };
  const s = await hqState();
  if (s.state === "ok") redirect("/hq");
  if (s.state !== "needs-two-step") return { status: "error", message: "Sign in first." };
  const supabase = await createClient();
  let factorId = String(form.get("factorId") ?? "");
  if (!factorId) {
    const { data: f } = await supabase.auth.mfa.listFactors();
    factorId = f?.totp.find((x) => x.status === "verified")?.id ?? "";
  }
  if (!factorId) return { status: "error", message: "Set up your authenticator app first." };
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
  if (error) return { status: "error", message: "That code didn't work. Check the time on your phone and try the newest code." };
  await audit(s.staff, s.enrolled ? "sign_in.two_step" : "two_step.set_up");
  redirect("/hq");
}
