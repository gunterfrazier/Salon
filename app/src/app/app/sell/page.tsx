import { StaffShell } from "@/components/StaffShell";
import { requirePermission } from "@/lib/context";
import { posData } from "@/lib/sell/pos";
import SellView from "./SellView";

export const metadata = { title: "Sell" };
export const dynamic = "force-dynamic";

export default async function SellPage() {
  const ctx = await requirePermission("sell");
  const d = await posData(ctx);
  return (
    <StaffShell current="/app/sell">
      <SellView products={d.products} clients={d.clients} templates={d.templates} methods={d.methods} />
    </StaffShell>
  );
}
