import Link from "next/link";
import HqShell from "@/components/hq/HqShell";
import { requireHq } from "@/lib/hq/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import RepliesEditor from "./RepliesEditor";

export const metadata = { title: "Saved replies" };
export const dynamic = "force-dynamic";

export default async function SavedReplies() {
  const staff = await requireHq(["support"]);
  const { data } = await createAdminClient().from("support_saved_replies").select("id,title,body").order("title");
  return (
    <HqShell staff={staff} current="/hq/support">
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-6">
        <nav><Link href="/hq/support" className="text-sm font-semibold underline">Support queue</Link></nav>
        <h1 className="text-2xl font-semibold">Saved replies</h1>
        <p className="text-sm text-muted">Answers you send often. Insert one from any ticket, then adjust it before sending.</p>
        <RepliesEditor replies={(data ?? []) as { id: string; title: string; body: string }[]} />
      </main>
    </HqShell>
  );
}
