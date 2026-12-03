/** Enable only after all six approved WebP assets have been committed under public/demo/shop/hollywood-luxe. */
export const LUXE_ARTWORK_READY = false;
const root = "/demo/shop/hollywood-luxe";
export const LUXE_ARTWORK = {
  desktop: root + "/store-hero-desktop.webp",
  mobile: root + "/store-hero-mobile.webp",
  haircare: root + "/collection-haircare.webp",
  styling: root + "/collection-styling.webp",
  apparel: root + "/collection-apparel.webp",
  gifts: root + "/collection-gifts.webp",
} as const;

export const LUXE_COLLECTIONS = [
  { id: "haircare", title: "Haircare", groups: ["haircare", "shampoo", "conditioner", "treatment", "mask"] },
  { id: "styling", title: "Styling Essentials", groups: ["styling", "tools", "styling essentials"] },
  { id: "apparel", title: "Apparel & Accessories", groups: ["merchandise", "apparel", "accessories", "apparel & accessories"] },
  { id: "gifts", title: "Gifts & Collections", groups: ["gifts", "gift sets", "gift cards", "gifts & collections", "bundles"] },
] as const;

export function luxeCollection(group: string | null) {
  const normalized = (group ?? "Products").trim().toLowerCase();
  return LUXE_COLLECTIONS.find((c) => (c.groups as readonly string[]).includes(normalized));
}
