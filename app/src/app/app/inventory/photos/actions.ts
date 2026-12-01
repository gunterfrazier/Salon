"use server";

import { revalidatePath } from "next/cache";
import { denied, getContext } from "@/lib/context";
import { createAdminClient } from "@/lib/supabase/admin";

type Result = { ok: true } | { ok: false; error: string };
const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const MAX = 5 * 1024 * 1024;
const LIMIT = 5;

const refresh = () => {
  revalidatePath("/app/inventory/photos");
  revalidatePath("/app/inventory");
};

/** Add a product photo (already shrunk on the phone). Up to five per product. */
export async function uploadProductPhoto(form: FormData): Promise<Result> {
  const ctx = await getContext();
  const no = denied(ctx, "inventory.manage");
  if (no) return no;
  const productId = String(form.get("productId") ?? "");
  const file = form.get("file");
  if (!(file instanceof File) || !TYPES[file.type]) return { ok: false, error: "Use a JPG, PNG or WebP picture." };
  if (file.size > MAX) return { ok: false, error: "That picture is too large (5 MB max)." };
  const db = createAdminClient();
  const { data: p } = await db.from("products").select("id").eq("business_id", ctx.business.id).eq("id", productId).maybeSingle();
  if (!p) return { ok: false, error: "Product not found." };
  const { count } = await db.from("product_photos").select("id", { count: "exact", head: true }).eq("product_id", productId);
  if ((count ?? 0) >= LIMIT) return { ok: false, error: `Up to ${LIMIT} photos per product. Remove one first.` };
  const path = `${ctx.business.id}/product/${crypto.randomUUID()}.${TYPES[file.type]}`;
  const { error } = await db.storage.from("salon-media").upload(path, file, { contentType: file.type, cacheControl: "31536000" });
  if (error) return { ok: false, error: `Upload failed: ${error.message}` };
  const alt = String(form.get("alt") ?? "").trim().slice(0, 140) || null;
  const { error: e2 } = await db.from("product_photos").insert({ business_id: ctx.business.id, product_id: productId, path, alt, sort: count ?? 0 });
  if (e2) {
    await db.storage.from("salon-media").remove([path]);
    return { ok: false, error: "Couldn't save the photo." };
  }
  refresh();
  return { ok: true };
}

/** Remove a photo and its file. */
export async function removeProductPhoto(id: string): Promise<Result> {
  const ctx = await getContext();
  const no = denied(ctx, "inventory.manage");
  if (no) return no;
  const db = createAdminClient();
  const { data: ph } = await db.from("product_photos").select("path").eq("business_id", ctx.business.id).eq("id", id).maybeSingle();
  if (!ph) return { ok: true };
  await db.from("product_photos").delete().eq("id", id);
  await db.storage.from("salon-media").remove([ph.path as string]);
  refresh();
  return { ok: true };
}

/** Make a photo the first one. */
export async function makePrimary(productId: string, id: string): Promise<Result> {
  const ctx = await getContext();
  const no = denied(ctx, "inventory.manage");
  if (no) return no;
  const db = createAdminClient();
  const { data: all } = await db.from("product_photos").select("id").eq("business_id", ctx.business.id).eq("product_id", productId).order("sort").order("created_at");
  const order = [id, ...(all ?? []).map((x) => x.id as string).filter((x) => x !== id)];
  for (const [i, pid] of order.entries()) await db.from("product_photos").update({ sort: i }).eq("id", pid).eq("product_id", productId);
  refresh();
  return { ok: true };
}
