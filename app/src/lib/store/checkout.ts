import { DEFAULT_HOLD_DAYS } from "./rules";

export const PRODUCT_DELIVERY = [
  ["pickup", "Pickup only"],
  ["shipping", "Shipping only"],
  ["both", "Pickup or shipping"],
] as const;

export type ProductDelivery = typeof PRODUCT_DELIVERY[number][0];
export type Delivery = "pickup" | "shipping";
export type PickupPayment = "at_pickup" | "online" | "choice";
export type PaymentChoice = "at_pickup" | "online";

export type CheckoutSettings = {
  pickupPayment: PickupPayment;
  holdDays: number;
  shippingEnabled: boolean;
  shippingBaseCents: number;
  shippingExtraCents: number;
};

const whole = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;

export function readCheckoutSettings(value: unknown): CheckoutSettings {
  const raw = value as Partial<CheckoutSettings> | null;
  return {
    pickupPayment: raw?.pickupPayment === "online" || raw?.pickupPayment === "choice" ? raw.pickupPayment : "at_pickup",
    holdDays: whole(raw?.holdDays, 1, 30) ? raw.holdDays : DEFAULT_HOLD_DAYS,
    shippingEnabled: raw?.shippingEnabled === true,
    shippingBaseCents: whole(raw?.shippingBaseCents, 0, 99999) ? raw.shippingBaseCents : 0,
    shippingExtraCents: whole(raw?.shippingExtraCents, 0, 99999) ? raw.shippingExtraCents : 0,
  };
}

export function validCheckoutSettings(value: unknown): value is CheckoutSettings {
  if (!value || typeof value !== "object") return false;
  const raw = value as Partial<CheckoutSettings>;
  return (raw.pickupPayment === "at_pickup" || raw.pickupPayment === "online" || raw.pickupPayment === "choice")
    && whole(raw.holdDays, 1, 30) && typeof raw.shippingEnabled === "boolean"
    && whole(raw.shippingBaseCents, 0, 99999) && whole(raw.shippingExtraCents, 0, 99999);
}

export const productDelivery = (value: unknown): ProductDelivery => value === "both" || value === "shipping" ? value : "pickup";
export const supports = (product: ProductDelivery, delivery: Delivery) => product === "both" || product === delivery;

export function pickupPaymentChoices(settings: CheckoutSettings, online: boolean): PaymentChoice[] {
  const choices: PaymentChoice[] = [];
  if (settings.pickupPayment !== "online") choices.push("at_pickup");
  if (online && settings.pickupPayment !== "at_pickup") choices.push("online");
  return choices;
}

export const shippingCents = (settings: CheckoutSettings, qty: number) =>
  qty > 0 ? settings.shippingBaseCents + settings.shippingExtraCents * (qty - 1) : 0;

export const US_STATES = "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split(" ");

export type ShippingAddress = { line1: string; line2: string; city: string; state: string; postal_code: string; country: "US" };

export function cleanShippingAddress(value: unknown): ShippingAddress | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Partial<ShippingAddress>;
  const trim = (s: unknown, len: number) => typeof s === "string" ? s.trim().slice(0, len) : "";
  const line1 = trim(raw.line1, 160);
  const line2 = trim(raw.line2, 100);
  const city = trim(raw.city, 100);
  const state = trim(raw.state, 10).toUpperCase();
  const postal_code = trim(raw.postal_code, 20);
  if (!line1 || !city || !US_STATES.includes(state) || !/^\d{5}(-\d{4})?$/.test(postal_code)) return null;
  return { line1, line2, city, state, postal_code, country: "US" };
}
