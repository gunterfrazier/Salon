import type { ShopProduct } from "./rules";
import type { ProductDelivery } from "./checkout";
import { LUXE_ARTWORK, luxeCollection } from "./hollywood-luxe";

/** Each product has its own WebP photo in public/demo/shop (hoodie and tee sizes share one). */
export const INTENSITY_PRODUCT_ARTWORK_READY = true;
export const INTENSITY_PRODUCT_ARTWORK_ROOT = "/demo/shop";

export function intensityProductArtworkKey(key: string) {
  return key.replace(/--(?:xs|s|m|l|xl|2xl)$/, "").replace(/^(hoodie|tee)-(?:xs|s|m|l|xl|2xl)$/, "$1");
}

type Sample = { key: string; name: string; brand: string; group: string; cents: number; size?: string; variant?: string; delivery?: ProductDelivery; description: string };
const samples: Sample[] = [
  { key: "hydra-shampoo", name: "Hydra Luxe Shampoo", brand: "Intensity Salon", group: "Shampoo", cents: 2800, size: "10 fl oz", description: "A sample moisturizing cleanser for a soft, polished finish." },
  { key: "hydra-conditioner", name: "Hydra Luxe Conditioner", brand: "Intensity Salon", group: "Conditioner", cents: 3000, size: "10 fl oz", description: "A rich conditioning companion for the Hydra Luxe routine." },
  { key: "repair-mask", name: "Velvet Repair Mask", brand: "Intensity Salon", group: "Treatment", cents: 3600, size: "6 fl oz", description: "A luxurious weekly conditioning ritual." },
  { key: "shine-serum", name: "Gloss Therapy Serum", brand: "Intensity Salon", group: "Treatment", cents: 3200, size: "1.7 fl oz", description: "A lightweight finishing serum concept for luminous styling." },
  { key: "volume-shampoo", name: "Hollywood Volume Shampoo", brand: "Hollywood Luxe", group: "Shampoo", cents: 2900, size: "10 fl oz", description: "A lightweight cleansing concept for full-looking styles." },
  { key: "heat-spray", name: "Thermal Shield Heat Protectant", brand: "Intensity Salon", group: "Styling", cents: 2400, size: "5 fl oz", description: "A sample styling mist for a polished blowout routine." },
  { key: "finish-spray", name: "Red Carpet Finishing Spray", brand: "Hollywood Luxe", group: "Styling", cents: 2600, size: "8 fl oz", description: "A finishing spray concept for Hollywood-inspired styles." },
  { key: "dryer", name: "Hollywood Luxe Hair Dryer", brand: "Intensity", group: "Tools", cents: 14900, variant: "Blush / champagne", description: "A coordinated salon styling tool concept." },
  { key: "flat-iron", name: "Champagne Styling Iron", brand: "Intensity", group: "Tools", cents: 9900, variant: "Champagne gold", description: "A sleek styling iron concept for a boutique collection." },
  { key: "curling-iron", name: "Hollywood Wave Iron", brand: "Intensity", group: "Tools", cents: 8900, variant: "Rose gold", description: "A curling tool concept inspired by classic Hollywood waves." },
  { key: "brush", name: "Signature Round Brush", brand: "Intensity", group: "Tools", cents: 2200, description: "A coordinating round brush for the sample styling collection." },
  ...["XS", "S", "M", "L", "XL", "2XL"].map(size => ({ key: "hoodie-" + size.toLowerCase(), name: "Messy Bun & Getting It Done Hoodie", brand: "Intensity", group: "Apparel", cents: 5800, variant: "Onyx / " + size, description: "A cozy salon-branded apparel concept." })),
  ...["XS", "S", "M", "L", "XL", "2XL"].map(size => ({ key: "tee-" + size.toLowerCase(), name: "Main Character Energy Tee", brand: "Intensity", group: "Apparel", cents: 3000, variant: "Ivory / " + size, description: "A classic boutique tee concept." })),
  { key: "cap", name: "Curls Just Wanna Have Fun Trucker Cap", brand: "Intensity", group: "Accessories", cents: 2800, variant: "Ivory", description: "An illustrated retro trucker cap concept." },
  { key: "tote", name: "Big Hair. Bigger Dreams. Tote", brand: "Intensity", group: "Accessories", cents: 2400, variant: "Blush / onyx", description: "A reusable graphic boutique tote concept." },
  { key: "gift-hydra", name: "Hydra Luxe Ritual Gift Set", brand: "Hollywood Luxe", group: "Gift Sets", cents: 7200, description: "A coordinated sample shampoo, conditioner and treatment gift set." },
  { key: "gift-glam", name: "Golden Glam Gift Box", brand: "Hollywood Luxe", group: "Gift Sets", cents: 8500, delivery: "pickup", description: "A sample luxury beauty gift box with signature blush packaging." },
  { key: "gift-mini", name: "Little Luxuries Travel Set", brand: "Hollywood Luxe", group: "Bundles", cents: 3800, delivery: "shipping", description: "A compact sample beauty collection for gifting or travel." },
  { key: "gift-candle", name: "Champagne & Blush Candle", brand: "Hollywood Luxe", group: "Gifts", cents: 3200, description: "A salon-inspired decorative candle concept." },
  {"key":"volume-mousse","name":"Volume Muse Mousse","brand":"Intensity Salon","group":"Styling","cents":2600,"variant":"8 fl oz","description":"A sample volumizing mousse."},
  {"key":"curl-cream","name":"Curl Define Cream","brand":"Intensity Salon","group":"Treatment","cents":2800,"description":"A curl-styling cream concept."},
  {"key":"leave-in","name":"Silk Smooth Leave-In Cream","brand":"Intensity Salon","group":"Treatment","cents":2900,"description":"A smoothing leave-in treatment concept."},
  {"key":"dry-shampoo","name":"Root Lift Dry Shampoo","brand":"Intensity Salon","group":"Styling","cents":2400,"description":"A sample dry shampoo for refreshing styles."},
  {"key":"shine-starter","name":"Shine Starter Gift Set","brand":"Intensity Salon","group":"Gift Sets","cents":7400,"description":"Sample Hydra Luxe shampoo, conditioner and shine serum in a gift box."},
  {"key":"big-hair-tee","name":"Big Hair. Bigger Dreams. Tee","brand":"Retro Glam","group":"Retro Glam","cents":3200,"variant":"Onyx","description":"Oversized retro illustrated graphic tee."},
  {"key":"glam-blush-tee","name":"Too Glam to Give a Damn Crop Tee","brand":"Retro Glam","group":"Retro Glam","cents":3200,"variant":"Blush","description":"Knotted graphic crop tee."},
  {"key":"glam-red-tee","name":"Too Glam to Give a Damn Crop Tee","brand":"Retro Glam","group":"Retro Glam","cents":3200,"variant":"Cherry red","description":"Cherry-red graphic crop tee."},
  {"key":"good-vibes-ivory","name":"Good Hair. Good Vibes. Tee","brand":"Retro Glam","group":"Retro Glam","cents":3200,"variant":"Ivory","description":"Vintage-inspired oversized graphic tee."},
  {"key":"main-character-retro","name":"Main Character Energy Cinema Tee","brand":"Retro Glam","group":"Retro Glam","cents":3400,"variant":"Ivory","description":"Retro movie marquee graphic tee."},
  {"key":"curls-tee","name":"Curls Just Wanna Have Fun Tee","brand":"Retro Glam","group":"Retro Glam","cents":3200,"variant":"Turquoise","description":"Colorful retro illustrated graphic tee."},
  {"key":"good-vibes-onyx","name":"Good Hair. Good Vibes. Tee","brand":"Retro Glam","group":"Retro Glam","cents":3200,"variant":"Onyx","description":"Black graphic tee with blush and gold artwork."},
  {"key":"messy-bun-tee","name":"Messy Bun & Getting It Done Tee","brand":"Retro Glam","group":"Retro Glam","cents":3200,"variant":"Blush","description":"Retro coffee-and-hair graphic tee."},
  {"key":"glam-sweatshirt","name":"Too Glam Cropped Sweatshirt","brand":"Retro Glam","group":"Retro Glam","cents":5400,"variant":"Cherry red","description":"Retro varsity-inspired sweatshirt."},
  {"key":"riviera-coral","name":"Riviera Coral Halter One-Piece","brand":"Retro Riviera","group":"Retro Riviera","cents":6800,"variant":"Coral / ivory","description":"Retro sweetheart halter swimsuit concept."},
  {"key":"riviera-teal","name":"Riviera Teal High-Waisted Two-Piece","brand":"Retro Riviera","group":"Retro Riviera","cents":7400,"variant":"Teal / ivory","description":"Vintage sailor-inspired swim set concept."},
  {"key":"riviera-red","name":"Riviera Cherry High-Waisted Two-Piece","brand":"Retro Riviera","group":"Retro Riviera","cents":7400,"variant":"Cherry / ivory","description":"Retro two-piece swim set with ivory piping."},
  {"key":"beach-coverup","name":"Beach Hair, Don't Care Cover-Up","brand":"Retro Riviera","group":"Retro Riviera","cents":4200,"variant":"Seafoam","description":"Oversized beach graphic cover-up."},
  {"key":"cat-eye-onyx","name":"Hollywood Cat-Eye Sunglasses","brand":"Intensity","group":"Accessories","cents":4200,"variant":"Onyx / gold","description":"Retro cat-eye frames with coordinating case."},
  {"key":"cat-eye-rose","name":"Rose Lens Cat-Eye Sunglasses","brand":"Intensity","group":"Accessories","cents":4200,"variant":"Onyx / rose","description":"Retro frames with rose-tinted lenses."},
  {"key":"cat-eye-crystal","name":"Crystal Glam Cat-Eye Sunglasses","brand":"Intensity","group":"Accessories","cents":4600,"variant":"Onyx / gold","description":"Embellished retro cat-eye frames."},
  {"key":"deco-handbag","name":"Art Deco Signature Handbag","brand":"Intensity","group":"Accessories","cents":8900,"variant":"Onyx / ivory / blush","description":"Structured handbag concept with gold fan emblem."},
  {"key":"pinup-handbag","name":"Retro Glam Illustrated Satchel","brand":"Retro Glam","group":"Accessories","cents":8900,"variant":"Onyx / blush","description":"Illustrated satchel concept with bow accent."},
  {"key":"cosmetic-case","name":"Pin-Up Vanity Cosmetic Case","brand":"Retro Glam","group":"Accessories","cents":4400,"variant":"Onyx / ivory","description":"Retro illustrated travel cosmetic case."},
  {"key":"polka-bow","name":"Cherry Polka-Dot Satin Bow","brand":"Retro Glam","group":"Accessories","cents":1400,"variant":"Cherry / ivory","description":"Classic oversized satin hair bow."},
  {"key":"charm-bracelet","name":"Retro Glam Charm Bracelet Stack","brand":"Retro Glam","group":"Accessories","cents":3200,"variant":"Onyx / pearl / gold","description":"Coordinated retro-inspired bracelet stack."},
];

const apparelSamples = samples.flatMap(p => ["Retro Glam", "Retro Riviera"].includes(p.group)
  ? ["XS", "S", "M", "L", "XL", "2XL"].map(size => ({ ...p, key: p.key + "--" + size.toLowerCase(), variant: [p.variant, size].filter(Boolean).join(" / ") }))
  : [p]);

/** Display-only products; never inserted into inventory or accepted by the order action. */
export function intensityDemoProducts(): ShopProduct[] {
  return apparelSamples.map(p => ({
    id: "intensity-demo-" + p.key, name: p.name, brand: p.brand, group: p.group,
    variant: ["glam-blush-tee", "glam-red-tee", "good-vibes-ivory", "good-vibes-onyx"].some(k => p.key.startsWith(k + "--")) ? `Color: ${p.variant?.split(" / ")[0]} | Size: ${p.variant?.split(" / ").at(-1)}` : p.variant ?? null, size: p.size ?? null, priceCents: p.cents + (p.key.startsWith("glam-red-tee--") ? 200 : 0) + (["Apparel", "Retro Glam", "Retro Riviera"].includes(p.group) ? (/\b2XL$/.test(p.variant ?? "") ? 600 : /\bXL$/.test(p.variant ?? "") ? 300 : 0) : 0),
    available: 12, photo: INTENSITY_PRODUCT_ARTWORK_READY ? `${INTENSITY_PRODUCT_ARTWORK_ROOT}/${intensityProductArtworkKey(p.key)}.webp` : LUXE_ARTWORK[luxeCollection(p.group)?.id ?? "haircare"], delivery: p.delivery ?? "both",
  }));
}

export const intensityDemoDescriptions = Object.fromEntries(apparelSamples.map(p => ["intensity-demo-" + p.key, p.description]));
