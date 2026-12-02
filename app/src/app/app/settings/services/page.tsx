import { StaffShell } from "@/components/StaffShell";
import { requirePermission } from "@/lib/context";
import ServicesEditor from "./ServicesEditor";
import { loadServicesEditor } from "./load";

export const metadata = { title: "Services" };
export const dynamic = "force-dynamic";

export default async function ServicesPage() {
  const ctx = await requirePermission("settings.services");
  const props = await loadServicesEditor(ctx);
  return (
    <StaffShell current="/app/settings/services">
      <ServicesEditor {...props} />
    </StaffShell>
  );
}
