import HqShell from "@/components/hq/HqShell";
import { requireHq } from "@/lib/hq/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import AnnouncementsEditor from "./AnnouncementsEditor";

export const metadata = { title: "Announcements" };
export const dynamic = "force-dynamic";

/** Banners in the salon app: new features, holiday shipping cut-offs, outages. */
export default async function HqAnnouncements() {
  const staff = await requireHq(["support"]);
  const db = createAdminClient();
  const [{ data }, { data: salons }] = await Promise.all([
    db.from("announcements").select("id,title,body,level,business_ids,starts_at,ends_at").order("starts_at", { ascending: false }).limit(100),
    db.from("businesses").select("id,name").order("name"),
  ]);
  return (
    <HqShell staff={staff} current="/hq/announcements">
      <main className="mx-auto max-w-4xl space-y-4 px-4 py-6">
        <h1 className="text-2xl font-semibold">Announcements</h1>
        <p className="text-sm text-muted">A banner across the top of the salon app for everyone, or for the salons you pick. Each person can dismiss it.</p>
        <AnnouncementsEditor items={(data ?? []).map((a) => ({ id: a.id as string, title: a.title as string, body: a.body as string, level: a.level as string, businessIds: (a.business_ids as string[]) ?? [], startsAt: a.starts_at as string, endsAt: (a.ends_at as string | null) ?? null }))} salons={(salons ?? []).map((s) => ({ id: s.id as string, name: s.name as string }))} />
      </main>
    </HqShell>
  );
}
