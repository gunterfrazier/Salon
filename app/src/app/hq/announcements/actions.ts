"use server";

import { revalidatePath } from "next/cache";
import { audit, hqActor } from "@/lib/hq/auth";
import { createAdminClient } from "@/lib/supabase/admin";

type Result = { ok: true } | { ok: false; error: string };

export async function saveAnnouncement(input: { id: string | null; title: string; body: string; level: string; businessIds: string[]; startsAt: string; endsAt: string }): Promise<Result> {
  const me = await hqActor(["support"]);
  if (!me) return { ok: false, error: "Your role doesn't include announcements." };
  const title = input.title.trim().slice(0, 120);
  if (!title) return { ok: false, error: "Give it a title." };
  const starts = input.startsAt ? new Date(input.startsAt) : new Date();
  const ends = input.endsAt ? new Date(input.endsAt) : null;
  if (Number.isNaN(starts.getTime()) || (ends && (Number.isNaN(ends.getTime()) || ends <= starts))) return { ok: false, error: "Check the dates: it should end after it starts." };
  const ids = [...new Set(input.businessIds.filter((x) => /^[0-9a-f-]{36}$/i.test(x)))];
  const row = { title, body: input.body.trim().slice(0, 2000), level: input.level === "warning" ? "warning" : "info", business_ids: ids, starts_at: starts.toISOString(), ends_at: ends?.toISOString() ?? null };
  const db = createAdminClient();
  const { data, error } = input.id ? await db.from("announcements").update(row).eq("id", input.id).select("id").single() : await db.from("announcements").insert({ ...row, created_by: me.id }).select("id").single();
  if (error || !data) return { ok: false, error: "Couldn't save. Try again." };
  await audit(me, input.id ? "announcement.update" : "announcement.create", { type: "announcement", id: data.id }, { title, salons: ids.length || "all" });
  revalidatePath("/hq/announcements");
  return { ok: true };
}

/** Ends an announcement now (it stays in the list as history). */
export async function endAnnouncement(id: string): Promise<Result> {
  const me = await hqActor(["support"]);
  if (!me) return { ok: false, error: "Your role doesn't include announcements." };
  await createAdminClient().from("announcements").update({ ends_at: new Date().toISOString() }).eq("id", id);
  await audit(me, "announcement.end", { type: "announcement", id });
  revalidatePath("/hq/announcements");
  return { ok: true };
}
