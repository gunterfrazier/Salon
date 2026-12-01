import Link from "next/link";
import { StaffShell } from "@/components/StaffShell";
import { requirePermission } from "@/lib/context";
import { mediaUrl } from "@/lib/media";
import { createAdminClient } from "@/lib/supabase/admin";
import PhotosView from "./PhotosView";

export const metadata = { title: "Product photos" };
export const dynamic = "force-dynamic";

/** Photos for one product: shown in the online shop, on POS tiles and on screens. */
export default async function ProductPhotosPage({ searchParams }: { searchParams: Promise<{ product?: string }> }) {
  const ctx = await requirePermission("inventory.manage");
  const { product } = await searchParams;
  const db = createAdminClient();
  const { data: p } = product && /^[0-9a-f-]{36}$/i.test(product)
    ? await db.from("products").select("id,name,brand,variant_label").eq("business_id", ctx.business.id).eq("id", product).maybeSingle()
    : { data: null };
  const { data: photos } = p ? await db.from("product_photos").select("id,path,alt").eq("product_id", p.id).order("sort").order("created_at") : { data: [] };
  return (
    <StaffShell current="/app/inventory">
      <main className="mx-auto max-w-2xl space-y-4 px-4 py-4">
        <p className="text-sm"><Link href="/app/inventory" className="underline">← Inventory</Link></p>
        {p ? (
          <>
            <header>
              <h1 className="font-display text-3xl">Photos</h1>
              <p className="text-sm text-muted">{[p.brand, p.name, p.variant_label].filter(Boolean).join(" ")}. The first photo leads in the online shop, on the register and on screens. Use your own photos or ones the brand lets salons use.</p>
            </header>
            <PhotosView productId={p.id as string} photos={(photos ?? []).map((ph) => ({ id: ph.id as string, url: mediaUrl(ph.path as string)!, alt: (ph.alt as string | null) ?? "" }))} />
          </>
        ) : <p className="text-sm text-muted">Product not found.</p>}
      </main>
    </StaffShell>
  );
}
