"use server";

import { revalidatePath } from "next/cache";
import { recordAudit } from "@/lib/audit/audit";
import { denied, featureOff, getContext } from "@/lib/context";
import { cleanStoryText, freeSlug, publishBlocker, storySlug } from "@/lib/portfolio/rules";
import { createAdminClient } from "@/lib/supabase/admin";

type Result = { ok: true; id?: string; message?: string } | { ok: false; error: string };
const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const uuid = /^[0-9a-f-]{36}$/i;

async function ctxFor() {
  const ctx = await getContext();
  return denied(ctx, "settings.salon") || featureOff(ctx, "marketing") ? null : ctx;
}

async function refresh(businessId: string) {
  revalidatePath("/app/marketing/stories");
  const { data } = await createAdminClient().from("businesses").select("slug").eq("id", businessId).single();
  if (data?.slug) revalidatePath(`/s/${data.slug}`, "layout");
}

/** A photo for a story, uploaded straight from the phone (already shrunk). Returns its storage path. */
export async function uploadStoryPhoto(form: FormData): Promise<{ ok: true; path: string } | { ok: false; error: string }> {
  const ctx = await ctxFor();
  if (!ctx) return { ok: false, error: "Your role can't edit the website." };
  const file = form.get("file");
  if (!(file instanceof File) || !TYPES[file.type]) return { ok: false, error: "Use a JPG, PNG or WebP picture." };
  if (file.size > 5 * 1024 * 1024) return { ok: false, error: "That picture is too large (5 MB max)." };
  const path = `${ctx.business.id}/story/${crypto.randomUUID()}.${TYPES[file.type]}`;
  const { error } = await createAdminClient().storage.from("salon-media").upload(path, file, { contentType: file.type, cacheControl: "31536000" });
  return error ? { ok: false, error: `Upload failed: ${error.message}` } : { ok: true, path };
}

export interface StoryForm {
  id: string | null;
  title: string; subtitle: string; goal: string; approach: string; aftercare: string;
  staffId: string; serviceId: string; productIds: string[];
  beforePath: string | null; afterPath: string | null;
  /** Ticked: the client gave their OK (recorded now, with the note). */
  consent: boolean; consentNote: string;
}

/** Create or update a story. Saving never publishes; editing a published story keeps it published. */
export async function saveStory(f: StoryForm): Promise<Result> {
  const ctx = await ctxFor();
  if (!ctx) return { ok: false, error: "Your role can't edit the website." };
  const t = cleanStoryText(f as unknown as Record<string, unknown>);
  if (!t.ok) return t;
  const db = createAdminClient();
  const own = (p: string | null) => !p || p.startsWith(`${ctx.business.id}/`);
  if (!f.afterPath) return { ok: false, error: "Add the after photo." };
  if (!own(f.afterPath) || !own(f.beforePath)) return { ok: false, error: "Pick photos from this salon." };
  const staffId = uuid.test(f.staffId) ? f.staffId : null;
  const serviceId = uuid.test(f.serviceId) ? f.serviceId : null;
  const productIds = (f.productIds ?? []).filter((x) => uuid.test(x)).slice(0, 12);
  const row: Record<string, unknown> = {
    ...t.value, staff_id: staffId, service_id: serviceId, product_ids: productIds,
    before_path: f.beforePath, after_path: f.afterPath, updated_at: new Date().toISOString(),
  };
  if (f.id) {
    const { data: cur } = await db.from("portfolio_stories").select("consent_at,consent_withdrawn_at").eq("business_id", ctx.business.id).eq("id", f.id).maybeSingle();
    if (!cur) return { ok: false, error: "Story not found." };
    if (cur.consent_withdrawn_at) return { ok: false, error: "The client withdrew their OK for this look, so it can't be edited." };
    if (f.consent && !cur.consent_at) { row.consent_at = new Date().toISOString(); row.consent_note = f.consentNote.trim().slice(0, 300) || null; }
    const { error } = await db.from("portfolio_stories").update(row).eq("id", f.id).eq("business_id", ctx.business.id);
    if (error) return { ok: false, error: error.message };
    await refresh(ctx.business.id);
    return { ok: true, id: f.id, message: "Saved." };
  }
  const { data: taken } = await db.from("portfolio_stories").select("slug").eq("business_id", ctx.business.id);
  const slug = freeSlug(storySlug(t.value.title), new Set((taken ?? []).map((x) => x.slug as string)));
  if (f.consent) { row.consent_at = new Date().toISOString(); row.consent_note = f.consentNote.trim().slice(0, 300) || null; }
  const { data, error } = await db.from("portfolio_stories").insert({ ...row, business_id: ctx.business.id, slug, created_by: ctx.staff.id }).select("id").single();
  if (error) return { ok: false, error: error.message };
  await refresh(ctx.business.id);
  return { ok: true, id: data.id as string, message: "Saved as a draft." };
}

export async function setPublished(id: string, published: boolean): Promise<Result> {
  const ctx = await ctxFor();
  if (!ctx) return { ok: false, error: "Your role can't edit the website." };
  const db = createAdminClient();
  const { data: s } = await db.from("portfolio_stories").select("after_path,consent_at,consent_withdrawn_at").eq("business_id", ctx.business.id).eq("id", id).maybeSingle();
  if (!s) return { ok: false, error: "Story not found." };
  if (published) {
    const why = publishBlocker({ afterPath: s.after_path as string, consentAt: s.consent_at as string | null, consentWithdrawnAt: s.consent_withdrawn_at as string | null });
    if (why) return { ok: false, error: why };
  }
  const { error } = await db.from("portfolio_stories").update({ published_at: published ? new Date().toISOString() : null }).eq("id", id).eq("business_id", ctx.business.id);
  if (error) return { ok: false, error: error.message };
  await refresh(ctx.business.id);
  return { ok: true, message: published ? "Published on your website." : "Taken off your website." };
}

/**
 * The client withdrew their OK: the story comes down for good and its photos are
 * deleted (gallery copies too), so no public copy is left behind.
 */
export async function withdrawConsent(id: string, note: string): Promise<Result> {
  const ctx = await ctxFor();
  if (!ctx) return { ok: false, error: "Your role can't edit the website." };
  const db = createAdminClient();
  const { data: s } = await db.from("portfolio_stories").select("before_path,after_path,title").eq("business_id", ctx.business.id).eq("id", id).maybeSingle();
  if (!s) return { ok: false, error: "Story not found." };
  const { error } = await db.from("portfolio_stories").update({ consent_withdrawn_at: new Date().toISOString(), published_at: null }).eq("id", id).eq("business_id", ctx.business.id);
  if (error) return { ok: false, error: error.message };
  const paths = [s.before_path as string | null, s.after_path as string].filter((p): p is string => !!p && p.startsWith(`${ctx.business.id}/`));
  if (paths.length) {
    await db.from("salon_photos").delete().eq("business_id", ctx.business.id).in("path", paths);
    await db.storage.from("salon-media").remove(paths);
  }
  await recordAudit(db, { businessId: ctx.business.id, actorStaffId: ctx.staff.id, actorUserId: ctx.user.id, action: "website.consent_withdrawn", subjectType: "portfolio_story", subjectId: id, after: { title: s.title, photos_deleted: paths.length }, reason: note });
  await refresh(ctx.business.id);
  return { ok: true, message: "Taken down and its photos deleted." };
}
