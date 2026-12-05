import HqShell from "@/components/hq/HqShell";
import { requireHq } from "@/lib/hq/auth";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata = { title: "Audit log" };
export const dynamic = "force-dynamic";

/** Every HQ sign-in and change: who, what, when, from where. Can't be edited. */
export default async function HqAudit({ searchParams }: { searchParams: Promise<{ who?: string; q?: string }> }) {
  const staff = await requireHq(["owner"]);
  const sp = await searchParams;
  const db = createAdminClient();
  let q = db.from("hq_audit").select("id,email,action,target_type,target_id,detail,ip,at").order("at", { ascending: false }).limit(300);
  if (sp.who) q = q.eq("email", sp.who.toLowerCase());
  if (sp.q) q = q.ilike("action", `%${sp.q.replace(/[%_]/g, "")}%`);
  const [{ data }, { data: people }] = await Promise.all([q, db.from("hq_staff").select("email,name").order("name")]);
  return (
    <HqShell staff={staff} current="/hq/audit">
      <main className="mx-auto max-w-5xl space-y-5 px-4 py-6">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">Audit log</h1>
            <p className="text-sm text-muted">Every HQ sign-in and change, newest first. Entries can&rsquo;t be edited or deleted.</p>
          </div>
          <form className="flex flex-wrap gap-2 text-sm" action="/hq/audit">
            <select name="who" defaultValue={sp.who ?? ""} aria-label="Employee" className="rounded-xl border border-line bg-surface px-3 py-2"><option value="">Everyone</option>{(people ?? []).map((p) => <option key={p.email} value={p.email}>{p.name || p.email}</option>)}</select>
            <input name="q" defaultValue={sp.q ?? ""} placeholder="Action, e.g. salon" aria-label="Action" className="rounded-xl border border-line bg-surface px-3 py-2" />
            <button className="rounded-full border border-line px-3 py-2 font-semibold">Go</button>
          </form>
        </header>
        <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
          <table className="w-full min-w-[40rem] text-sm">
            <thead className="text-left text-xs text-muted"><tr className="border-b border-line"><th className="p-2.5 font-medium">When</th><th className="p-2.5 font-medium">Who</th><th className="p-2.5 font-medium">What</th><th className="p-2.5 font-medium">On</th><th className="p-2.5 font-medium">From</th></tr></thead>
            <tbody>
              {(data ?? []).map((r) => (
                <tr key={r.id} className="border-b border-line align-top last:border-0">
                  <td className="whitespace-nowrap p-2.5 tabular-nums">{new Date(r.at as string).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit" })}</td>
                  <td className="p-2.5">{r.email ?? "—"}</td>
                  <td className="p-2.5">{(r.action as string).replace(/[._]/g, " ")}{Object.keys((r.detail ?? {}) as object).length > 0 && <span className="block max-w-xs truncate text-xs text-muted">{JSON.stringify(r.detail)}</span>}</td>
                  <td className="p-2.5 text-xs text-muted">{r.target_type ? `${r.target_type} ${String(r.target_id).slice(0, 8)}` : "—"}</td>
                  <td className="p-2.5 text-xs text-muted">{r.ip ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </main>
    </HqShell>
  );
}
