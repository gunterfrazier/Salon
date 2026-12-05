"use server";

import { revalidatePath } from "next/cache";
import { audit, hqActor } from "@/lib/hq/auth";
import { cleanArticle } from "@/lib/support/tickets";
import { createAdminClient } from "@/lib/supabase/admin";

export async function saveArticle(id: string | null, input: { title: string; slug: string; summary: string; body: string; topic: string; published: boolean }): Promise<{ ok: true } | { ok: false; error: string }> {
  const me = await hqActor(["support"]);
  if (!me) return { ok: false, error: "Your role doesn't include the help center." };
  const c = cleanArticle(input);
  if (!c.ok) return c;
  const db = createAdminClient();
  const row = { ...c.value, updated_by: me.id, updated_at: new Date().toISOString() };
  const { data, error } = id ? await db.from("help_articles").update(row).eq("id", id).select("id").single() : await db.from("help_articles").insert(row).select("id").single();
  if (error) return { ok: false, error: /duplicate|unique/i.test(error.message) ? "Another article already uses that web address." : "Couldn't save. Try again." };
  await audit(me, id ? "article.update" : "article.create", { type: "article", id: data!.id }, { title: c.value.title, published: c.value.published });
  revalidatePath("/hq/help-center");
  return { ok: true };
}
