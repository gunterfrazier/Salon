export const CAMPAIGN_CHANNELS = [
  ["salon", "Salon site"], ["social", "Social"], ["email", "Email"], ["sms", "Text"], ["screen", "Salon screen"],
] as const;

export type CampaignChannel = typeof CAMPAIGN_CHANNELS[number][0];

export function campaignChannel(value: unknown): CampaignChannel | undefined {
  return CAMPAIGN_CHANNELS.find(([key]) => key === value)?.[0];
}

export function campaignKey(code: string, channel: CampaignChannel) {
  return `offer:${code}:${channel}`;
}

export function campaignLink(salonUrl: string, code: string, channel: CampaignChannel) {
  return `${salonUrl}/go/campaign/${encodeURIComponent(code)}?channel=${channel}`;
}
