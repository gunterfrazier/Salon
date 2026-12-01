import Link from "next/link";
import { redirect } from "next/navigation";
import { StaffShell } from "@/components/StaffShell";
import { requirePermission } from "@/lib/context";
import { contactKey } from "@/lib/inbox/rules";
import { threadFor } from "@/lib/inbox/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/** "Message" from a client's profile: opens their text conversation, starting it if needed. */
export default async function NewThreadPage({ searchParams }: { searchParams: Promise<{ client?: string }> }) {
  const ctx = await requirePermission("inbox.use");
  const { client } = await searchParams;
  const db = createAdminClient();
  const { data: c } = client && /^[0-9a-f-]{36}$/i.test(client)
    ? await db.from("clients").select("id,first_name,last_name,phone").eq("business_id", ctx.business.id).eq("id", client).maybeSingle()
    : { data: null };
  const key = c?.phone ? contactKey("sms", c.phone as string) : null;
  if (c && key) {
    const id = await threadFor(db, ctx.business.id, "sms", key, { id: c.id as string, name: [c.first_name, c.last_name].filter(Boolean).join(" ") });
    redirect(`/app/inbox?t=${id}`);
  }
  return (
    <StaffShell current="/app/inbox">
      <main className="mx-auto max-w-xl space-y-3 px-4 py-6">
        <h1 className="font-display text-2xl">Can&apos;t start a conversation</h1>
        <p className="text-sm text-muted">{c ? "This client has no mobile number. Add one on their profile first." : "Client not found."}</p>
        <Link href={c ? `/app/clients/${c.id}` : "/app/clients"} className="underline">Back to {c ? "the client" : "clients"}</Link>
      </main>
    </StaffShell>
  );
}
