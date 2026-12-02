import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { EntityType } from "./rules";

export { ENTITY_TYPES, cleanEntity, type EntityType } from "./rules";

export interface LegalEntity {
  id: string;
  name: string;
  entity_type: EntityType;
  state: string | null;
}

/** Entities this salon can use: its group's, or its own when it has no group. */
export async function entitiesFor(db: SupabaseClient, businessId: string): Promise<{ entities: LegalEntity[]; groupId: string | null; assigned: Record<string, string | null> }> {
  const { data: b } = await db.from("businesses").select("group_id").eq("id", businessId).single();
  const groupId = (b?.group_id as string | null) ?? null;
  const members = groupId
    ? ((await db.from("businesses").select("id,legal_entity_id").eq("group_id", groupId)).data ?? [])
    : ((await db.from("businesses").select("id,legal_entity_id").eq("id", businessId)).data ?? []);
  const q = db.from("legal_entities").select("id,name,entity_type,state").order("created_at");
  const { data } = groupId ? await q.eq("group_id", groupId) : await q.eq("business_id", businessId);
  return {
    entities: (data ?? []) as LegalEntity[],
    groupId,
    assigned: Object.fromEntries(members.map((m) => [m.id as string, (m.legal_entity_id as string | null) ?? null])),
  };
}
