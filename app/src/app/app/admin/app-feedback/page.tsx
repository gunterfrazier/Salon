import { notFound } from "next/navigation";
import AppFeedbackReport from "@/components/hq/AppFeedbackReport";
import { StaffShell } from "@/components/StaffShell";
import { getContext } from "@/lib/context";
import { isPlatformAdmin } from "@/lib/platform/salons";

export const metadata = { title: "App feedback" };
export const dynamic = "force-dynamic";

export default async function AppFeedbackPage({ searchParams }: { searchParams: Promise<{ days?: string; salon?: string }> }) {
  const ctx = await getContext();
  if (!isPlatformAdmin(ctx.user.email)) notFound();
  return (
    <StaffShell current="/app/admin">
      <AppFeedbackReport sp={await searchParams} base="/app/admin/app-feedback" back={{ href: "/app/admin", label: "Platform" }} />
    </StaffShell>
  );
}
