import Link from "next/link";
import { redirect } from "next/navigation";
import { StaffShell } from "@/components/StaffShell";
import { ClientTabs } from "@/components/TabBar";
import { ThemePreference } from "@/components/ThemePreference";
import { BrandMark } from "@/components/Brand";
import { whoAmI } from "@/lib/auth/whoami";
import { createAdminClient } from "@/lib/supabase/admin";
import { signOutEverywhere } from "./actions";
import PasswordForm from "./PasswordForm";
import NameForm from "./NameForm";
import SharingForm from "./SharingForm";
import ClockPinForm from "./ClockPinForm";
import { cleanSharing, kindOf, type Sharing } from "@/lib/staff/sharing";
import { needsDisplayName } from "@/lib/staff/names";
import AlertContact from "@/app/app/settings/notifications/AlertContact";
import PushSetup from "@/app/app/settings/notifications/PushSetup";
import EmailTest from "@/app/app/settings/notifications/EmailTest";

export const metadata = { title: "Account" };
export const dynamic = "force-dynamic";

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ reset?: string; name?: string }> }) {
  const sp = await searchParams;
  const who = await whoAmI();
  if (who.kind === "signed_out") redirect("/app/login");
  const user = who.user;
  const hasPassword = user.user_metadata?.has_password === true;
  let businessName = "";
  let myName: string | null = null;
  let sharing: Sharing | null = null;
  let hasPin = false;
  let alerts: { devices: { endpoint: string; device: string | null; lastOk: string | null }[]; phone: string; email: string } | null = null;
  if (who.kind === "staff") {
    const admin = createAdminClient();
    const { data: me } = await admin.from("staff").select("id,phone,email,display_name,clock_pin_hash").eq("business_id", who.businessId).eq("auth_user_id", user.id).eq("active", true).maybeSingle();
    if (me) {
      myName = (me.display_name as string | null) ?? "";
      hasPin = !!me.clock_pin_hash;
      const { data: devices } = await admin.from("push_subscriptions").select("endpoint,device,last_ok_at").eq("staff_id", me.id);
      alerts = { devices: (devices ?? []).map((d) => ({ endpoint: d.endpoint, device: d.device, lastOk: d.last_ok_at })), phone: me.phone ?? "", email: me.email ?? "" };
    }
    const [{ data: b }, { data: here }] = await Promise.all([
      admin.from("businesses").select("name").eq("id", who.businessId).single(),
      admin.from("staff").select("role,pay_type,calendar_sharing").eq("business_id", who.businessId).eq("auth_user_id", user.id).eq("active", true).maybeSingle(),
    ]);
    businessName = b?.name ?? "";
    if (here && kindOf(here) === "booth") sharing = cleanSharing(here.calendar_sharing);
  }
  const content = (
      <main className="mx-auto max-w-md space-y-6 px-4 py-6">
        <div>
          <h1 className="text-2xl font-semibold">Account</h1>
          <p className="text-sm text-muted">Signed in as {user.email}</p>
        </div>
        <section className="rounded-xl border border-line bg-surface p-4">
          <ThemePreference />
        </section>
        {myName !== null && (
          <section className="rounded-xl border border-line bg-surface p-4">
            <NameForm name={myName} needed={needsDisplayName(myName, user.email)} autoFocus={sp.name === "1"} />
          </section>
        )}
        {sharing && (
          <section className="rounded-xl border border-line bg-surface p-4">
            <SharingForm initial={sharing} salon={businessName} />
          </section>
        )}
        {myName !== null && (
          <section className="rounded-xl border border-line bg-surface p-4">
            <ClockPinForm salon={businessName} hasPin={hasPin} />
          </section>
        )}
        <section className="rounded-xl border border-line bg-surface p-4">
          <PasswordForm hasPassword={hasPassword} reset={sp.reset === "1"} />
        </section>
        {who.kind === "staff" && alerts && (
          <div className="-mx-4 space-y-4">
            <PushSetup devices={alerts.devices} />
            <AlertContact phone={alerts.phone} email={alerts.email} />
            <EmailTest />
          </div>
        )}
        <section className="flex flex-wrap gap-2">
          <form action="/auth/signout" method="post">
            <button className="rounded-lg border border-line px-4 py-2.5 text-sm">Sign out</button>
          </form>
          <form action={signOutEverywhere}>
            <button className="rounded-lg px-2 py-2.5 text-sm underline">Sign out on all devices</button>
          </form>
        </section>
      </main>
  );
  if (who.kind === "staff") return <StaffShell current="/app/account">{content}</StaffShell>;
  return (
    <>
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-2xl items-center justify-between px-4 py-3">
          <Link href="/" aria-label="Chairvana home"><BrandMark className="h-7 w-auto" /></Link>
          {who.kind === "customer" && <Link href="/app/me" className="text-sm underline">My appointments</Link>}
        </div>
        {who.kind === "customer" && <ClientTabs current="/app/account" />}
      </header>
      {content}
    </>
  );
}
