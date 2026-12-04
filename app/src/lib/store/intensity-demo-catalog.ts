import type { ShopProduct } from "./rules";
import type { ProductDelivery } from "./checkout";
import { LUXE_ARTWORK, luxeCollection } from "./hollywood-luxe";

type Sample = { key: string; name: string; brand: string; group: string; cents: number; size?: string; variant?: string; delivery?: ProductDelivery; description: string };
const samples: Sample[] = [
  { key: "hydra-shampoo", name: "Hydra Luxe Shampoo", brand: "Hairvana", group: "Shampoo", cents: 2800, size: "10 fl oz", description: "A sample moisturizing cleanser for a soft, polished finish." },
  { key: "hydra-conditioner", name: "Hydra Luxe Conditioner", brand: "Hairvana", group: "Conditioner", cents: 3000, size: "10 fl oz", description: "A rich conditioning companion for the Hydra Luxe routine." },
  { key: "repair-mask", name: "Velvet Repair Mask", brand: "Hairvana", group: "Treatment", cents: 3600, size: "6 fl oz", description: "A luxurious weekly conditioning ritual." },
  { key: "shine-serum", name: "Golden Hour Shine Serum", brand: "Hairvana", group: "Treatment", cents: 3200, size: "1.7 fl oz", description: "A lightweight finishing serum concept for luminous styling." },
  { key: "volume-shampoo", name: "Hollywood Volume Shampoo", brand: "Hairvana", group: "Shampoo", cents: 2900, size: "10 fl oz", description: "A lightweight cleansing concept for full-looking styles." },
  { key: "heat-spray", name: "Runway Heat Styling Mist", brand: "Hairvana", group: "Styling", cents: 2400, size: "5 fl oz", description: "A sample styling mist for a polished blowout routine." },
  { key: "finish-spray", name: "Red Carpet Finishing Spray", brand: "Hairvana", group: "Styling", cents: 2600, size: "8 fl oz", description: "A finishing spray concept for Hollywood-inspired styles." },
  { key: "dryer", name: "Hollywood Luxe Hair Dryer", brand: "Intensity", group: "Tools", cents: 14900, variant: "Blush / champagne", description: "A coordinated salon styling tool concept." },
  { key: "flat-iron", name: "Champagne Styling Iron", brand: "Intensity", group: "Tools", cents: 9900, variant: "Champagne gold", description: "A sleek styling iron concept for a boutique collection." },
  { key: "curling-iron", name: "Hollywood Wave Iron", brand: "Intensity", group: "Tools", cents: 8900, variant: "Rose gold", description: "A curling tool concept inspired by classic Hollywood waves." },
  { key: "brush", name: "Signature Round Brush", brand: "Intensity", group: "Tools", cents: 2200, description: "A coordinating round brush for the sample styling collection." },
  ...["S", "M", "L", "XL"].map(size => ({ key: "hoodie-" + size.toLowerCase(), name: "Signature Salon Hoodie", brand: "Intensity", group: "Apparel", cents: 5800, variant: "Onyx / " + size, description: "A cozy salon-branded apparel concept." })),
  ...["S", "M", "L", "XL"].map(size => ({ key: "tee-" + size.toLowerCase(), name: "Beauty Boutique Tee", brand: "Intensity", group: "Apparel", cents: 3000, variant: "Ivory / " + size, description: "A classic boutique tee concept." })),
  { key: "cap", name: "Signature Art Deco Cap", brand: "Intensity", group: "Accessories", cents: 2800, variant: "Blush", description: "A casual accessory concept with Hollywood Luxe styling." },
  { key: "tote", name: "Beauty Ritual Tote", brand: "Intensity", group: "Accessories", cents: 2400, variant: "Onyx", description: "A reusable boutique tote concept." },
  { key: "gift-hydra", name: "Hydra Luxe Ritual Gift Set", brand: "Hairvana", group: "Gift Sets", cents: 7200, description: "A coordinated sample shampoo, conditioner and treatment gift set." },
  { key: "gift-glam", name: "Golden Glam Gift Box", brand: "Intensity", group: "Gift Sets", cents: 8500, delivery: "pickup", description: "A sample luxury beauty gift box with signature blush packaging." },
  { key: "gift-mini", name: "Little Luxuries Travel Set", brand: "Hairvana", group: "Bundles", cents: 3800, delivery: "shipping", description: "A compact sample beauty collection for gifting or travel." },
  { key: "gift-candle", name: "Champagne & Blush Candle", brand: "Intensity", group: "Gifts", cents: 3200, description: "A salon-inspired decorative candle concept." },
];

/** Display-only products; never inserted into inventory or accepted by the order action. */
export function intensityDemoProducts(): ShopProduct[] {
  return samples.map(p => ({
    id: "intensity-demo-" + p.key, name: p.name, brand: p.brand, group: p.group,
    variant: p.variant ?? null, size: p.size ?? null, priceCents: p.cents,
    available: 12, photo: LUXE_ARTWORK[luxeCollection(p.group)?.id ?? "haircare"], delivery: p.delivery ?? "both",
  }));
}

export const intensityDemoDescriptions = Object.fromEntries(samples.map(p => ["intensity-demo-" + p.key, p.description]));
