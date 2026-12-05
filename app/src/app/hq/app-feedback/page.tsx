import AppFeedbackReport from "@/components/hq/AppFeedbackReport";
import HqShell from "@/components/hq/HqShell";
import { requireHq } from "@/lib/hq/auth";

export const metadata = { title: "App feedback" };
export const dynamic = "force-dynamic";

export default async function HqAppFeedback({ searchParams }: { searchParams: Promise<{ days?: string; salon?: string }> }) {
  const staff = await requireHq(["support"]);
  return (
    <HqShell staff={staff} current="/hq/app-feedback">
      <AppFeedbackReport sp={await searchParams} base="/hq/app-feedback" />
    </HqShell>
  );
}
