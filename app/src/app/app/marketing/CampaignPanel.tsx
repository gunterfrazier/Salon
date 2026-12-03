"use client";

import Link from "next/link";
import { useState } from "react";
import QRCode, { downloadQR } from "@/components/QRCode";
import { money } from "@/lib/format";
import { CAMPAIGN_CHANNELS, campaignLink, type CampaignChannel } from "@/lib/promo/campaign";
import { promoLabel, type Promo } from "@/lib/promo/promo";

export type CampaignMetric = { channel: CampaignChannel; clicks: number; completed: number; discount: number; paidPickups: number; pickupCents: number };

export default function CampaignPanel({ offer, salonUrl, metrics, showScreens }: {
  offer: Promo; salonUrl: string; metrics: CampaignMetric[]; showScreens: boolean;
}) {
  const [channel, setChannel] = useState<CampaignChannel>("social");
  const [notice, setNotice] = useState("");
  const url = campaignLink(salonUrl, offer.code, channel);
  const terms = [offer.newClientsOnly ? "First visits only." : null, offer.serviceIds ? "Eligible services only." : null,
    offer.minSpendCents ? `Minimum ${money(offer.minSpendCents)}.` : null, `Appointments through ${offer.endsOn}.`].filter(Boolean).join(" ");
  const message = `${promoLabel(offer)}. ${terms} Use ${offer.code} when you book: ${url}`;
  return (
    <details className="w-full rounded-xl border border-line bg-background p-3">
      <summary className="cursor-pointer text-sm font-semibold">Campaign links, graphics and results</summary>
      <div className="mt-3 grid gap-4 md:grid-cols-[minmax(0,1fr)_auto]">
        <div className="space-y-2">
          <label className="flex flex-wrap items-center gap-2 text-sm">Sharing channel
            <select className="staff-control" value={channel} onChange={(event) => { setChannel(event.target.value as CampaignChannel); setNotice(""); }}>
              {CAMPAIGN_CHANNELS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          <p className="break-words text-sm text-muted">{message}</p>
          {(channel === "email" || channel === "sms") && <p className="text-xs text-muted">Use this draft for clients who have agreed to receive marketing on this channel.</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="staff-control" onClick={async () => {
              try { await navigator.clipboard.writeText(message); setNotice("Campaign message copied."); }
              catch { setNotice("Select and copy the text above."); }
            }}>Copy message and link</button>
            <Link href={`/app/marketing/studio?offer=${encodeURIComponent(offer.code)}`} className="staff-control">Make graphics</Link>
            {showScreens && <Link href="/app/screens" className="staff-control">Set up on a screen</Link>}
          </div>
          {notice && <p role="status" className="text-sm">{notice}</p>}
        </div>
        <div className="grid justify-items-start gap-2 md:justify-items-center">
          <div className="rounded-lg bg-white p-2"><QRCode text={url} className="size-24" label={`QR code for ${offer.code}`} /></div>
          <button type="button" className="staff-control" onClick={() => downloadQR(url, `${offer.code}-${channel}.png`)}>Download QR</button>
        </div>
      </div>
      <h3 className="mt-4 text-sm font-semibold">Campaign activity</h3>
      <p className="text-xs text-muted">Link clicks show the last 30 days. Completed visits and paid pickups count recorded use of this offer by channel.</p>
      <div className="mt-2 overflow-auto">
        <table className="w-full min-w-[29rem] text-left text-xs tabular-nums">
          <thead><tr><th scope="col">Channel</th><th scope="col">Clicks</th><th scope="col">Visits</th><th scope="col">Visit discounts</th><th scope="col">Paid pickups</th></tr></thead>
          <tbody>{metrics.map((row) => <tr key={row.channel} className="border-t border-line">
            <th scope="row" className="py-2 font-medium">{CAMPAIGN_CHANNELS.find(([key]) => key === row.channel)?.[1]}</th>
            <td>{row.clicks}</td><td>{row.completed}</td><td>{money(row.discount)}</td><td>{row.paidPickups} · {money(row.pickupCents)}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </details>
  );
}
