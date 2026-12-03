import { StaffShell } from "@/components/StaffShell";
import { requirePermission } from "@/lib/context";
import PrintersView from "./PrintersView";

export const metadata = { title: "Printers & scanners" };
export const dynamic = "force-dynamic";

/** This device's receipt printer and barcode scanner, and printing for other devices. */
export default async function PrintersPage() {
  const ctx = await requirePermission(["sell", "checkout", "inventory.manage"]);
  return (
    <StaffShell current="/app/print-station">
      <PrintersView tz={ctx.business.timezone} />
    </StaffShell>
  );
}
