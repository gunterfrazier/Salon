import Link from "next/link";
import { hqSignOut } from "@/app/hq/auth-actions";
import { BrandMark } from "@/components/Brand";
import type { HqStaff } from "@/lib/hq/auth";
import { navFor, roleLabel } from "@/lib/hq/roles";

/** The frame around every HQ page: menu by role, who's signed in, sign out. */
export default function HqShell({ staff, current, children }: { staff: HqStaff; current: string; children: React.ReactNode }) {
  const nav = navFor(staff.roles);
  return (
    <div className="min-h-[100dvh] md:grid md:grid-cols-[14rem_1fr]">
      <aside className="border-b border-line bg-surface md:sticky md:top-0 md:h-[100dvh] md:border-b-0 md:border-r">
        <div className="flex items-center justify-between gap-2 px-4 py-3 md:block md:space-y-6 md:py-5">
          <Link href="/hq" className="flex items-center gap-2 font-semibold"><BrandMark className="h-6 w-auto dark:text-water" />Chairvana HQ</Link>
          <form action={hqSignOut} className="md:hidden"><button className="text-sm underline">Sign out</button></form>
        </div>
        <nav aria-label="HQ" className="flex gap-1 overflow-x-auto px-2 pb-2 md:flex-col md:px-3">
          {nav.map((n) => {
            const on = n.href === "/hq" ? current === "/hq" : current.startsWith(n.href);
            return <Link key={n.href} href={n.href} aria-current={on ? "page" : undefined} className={`shrink-0 rounded-xl px-3 py-2 text-sm font-medium ${on ? "bg-foreground text-background" : "hover:bg-background"}`}>{n.label}</Link>;
          })}
        </nav>
        <div className="hidden px-4 pt-6 text-xs text-muted md:block">
          <p className="font-semibold text-foreground">{staff.name}</p>
          <p>{staff.roles.map(roleLabel).join(", ")}</p>
          <form action={hqSignOut} className="mt-2"><button className="underline">Sign out</button></form>
        </div>
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
