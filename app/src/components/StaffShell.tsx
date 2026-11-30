import { navFor } from "@/lib/auth/permissions";
import { getContext } from "@/lib/context";
import { isPlatformAdmin } from "@/lib/platform/salons";
import { membershipsOf } from "@/lib/setup/bootstrap";
import { StaffFrame } from "./StaffNavigation";

/** Render the same navigation and account controls for each signed-in staff route. */
export async function StaffShell({ current, canSwitch, accountInContent, children }: {
  current: string;
  canSwitch?: boolean;
  accountInContent?: boolean;
  children: React.ReactNode;
}) {
  const ctx = await getContext();
  const several = canSwitch ?? (await membershipsOf(ctx.user.id)).length > 1;
  const links = [...navFor(ctx.perms)];
  if (isPlatformAdmin(ctx.user.email)) links.push({ href: "/app/admin", label: "Platform" });
  if (ctx.business.kind === "solo" || ctx.staff.role !== "owner") links.push({ href: "/app/join-salon", label: "Join a salon" });

  return (
    <StaffFrame links={links} current={current} salon={ctx.business.name} name={ctx.staff.display_name} canSwitch={several} accountInContent={accountInContent}>
      {children}
    </StaffFrame>
  );
}
