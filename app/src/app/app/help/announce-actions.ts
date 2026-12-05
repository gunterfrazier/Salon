"use server";

import { getContext } from "@/lib/context";

export async function dismissAnnouncement(id: string): Promise<void> {
  const ctx = await getContext();
  if (!/^[0-9a-f-]{36}$/i.test(id)) return;
  await ctx.supabase.from("announcement_dismissals").upsert({ announcement_id: id, user_id: ctx.user.id }, { onConflict: "announcement_id,user_id", ignoreDuplicates: true });
}
