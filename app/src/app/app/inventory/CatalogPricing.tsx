import { useState, useTransition } from "react";
import { money } from "@/lib/format";
import { cleanMarkup, matchFields, suggestPrice, type Markup, type MarkupRule } from "@/lib/inventory/markup";
import { catalogType, salesProductLabel, type Product } from "@/lib/inventory/stock";
import { publishPrices, saveMarkup, setStorefrontListing, undoPrices } from "./markup-actions";

const field = "min-w-0 rounded-lg border border-muted bg-background px-2 py-2 text-sm";
const button = "min-h-10 rounded-lg border border-line px-3 text-sm hover:bg-background disabled:opacity-40";

export default function CatalogPricing({ products, markup, batches }: { products: Product[]; markup: Markup; batches: { id: string; created_at: string }[] }) {
  const [draft, setDraft] = useState(markup);
  const [marked, setMarked] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  const dirty = JSON.stringify(draft) !== JSON.stringify(markup);
  const rows = products.map((product) => ({
    product,
    quote: suggestPrice({ ...product, override: product.priceOverrideCents ?? null, tags: product.catalogTags ?? [] }, draft),
  }));
  const chosen = rows.filter(({ product, quote }) => marked.includes(product.id) && quote.price !== null && quote.price !== product.priceCents);
  const visible = rows.filter(({ product }) => `${salesProductLabel(product)} ${product.sku ?? ""}`.toLowerCase().includes(search.trim().toLowerCase()));
  const patch = (index: number, change: Partial<MarkupRule>) => setDraft({ ...draft, rules: draft.rules.map((rule, i) => i === index ? { ...rule, ...change } : rule) });
  const run = (action: () => Promise<{ ok: true } | { ok: false; error: string }>, success: string) => start(async () => {
    const result = await action();
    setMessage(result.ok ? success : result.error);
  });
  return (
    <section aria-labelledby="pricing-title" className="space-y-3">
      <h2 id="pricing-title" className="text-lg font-semibold">Catalog pricing</h2>
      <details className="space-y-2 rounded-xl border border-line bg-surface p-3">
        <summary className="cursor-pointer font-semibold">Markup rules</summary>
        <label className="mt-2 flex flex-wrap items-center gap-2 text-sm">Default markup %
          <input className={`${field} w-24`} type="number" min="0" max="1000" step="0.01" value={draft.defaultMarkup ?? ""} onChange={(event) => setDraft({ ...draft, defaultMarkup: event.target.value === "" ? null : Number(event.target.value) })} />
        </label>
        <p className="text-sm text-muted">Smaller priority numbers win. A manual price override takes precedence.</p>
        {draft.rules.map((rule, index) => (
          <fieldset key={index} className="grid grid-cols-2 gap-2 rounded-lg border border-line p-2 sm:grid-cols-4">
            <legend className="text-xs">Rule {index + 1}</legend>
            <label className="grid gap-1 text-sm">Match by<select className={field} value={rule.field} onChange={(event) => patch(index, { field: event.target.value as MarkupRule["field"] })}>
              {matchFields.map((value) => <option key={value} value={value}>{value === "vendor" ? "Supplier" : value}</option>)}
            </select></label>
            <label className="grid gap-1 text-sm">Match value
              {rule.field === "vendor" ? <select className={field} value={rule.match} onChange={(event) => patch(index, { match: event.target.value })}>
                <option value="">Choose supplier</option><option value="saloncentric">SalonCentric</option><option value="cosmoprof">CosmoProf</option><option value="other">Other</option>
              </select> : <input className={field} value={rule.match} onChange={(event) => patch(index, { match: event.target.value })} maxLength={80} />}
            </label>
            <label className="grid gap-1 text-sm">Priority<input className={field} min="0" max="100" type="number" value={rule.priority} onChange={(event) => patch(index, { priority: Number(event.target.value) })} /></label>
            <label className="grid gap-1 text-sm">Markup %<input className={field} min="0" max="1000" step="0.01" type="number" value={rule.markup} onChange={(event) => patch(index, { markup: Number(event.target.value) })} /></label>
            <button type="button" className={button} onClick={() => setDraft({ ...draft, rules: draft.rules.filter((_, i) => i !== index) })}>Remove rule</button>
          </fieldset>
        ))}
        <div className="flex flex-wrap gap-2">
          <button type="button" className={button} disabled={draft.rules.length >= 60} onClick={() => setDraft({ ...draft, rules: [...draft.rules, { field: "brand", match: "", priority: 10, markup: 50 }] })}>Add rule</button>
          <button type="button" className={button} disabled={pending || !dirty} onClick={() => run(async () => {
            const result = await saveMarkup(draft);
            const cleaned = cleanMarkup(draft);
            if (result.ok && cleaned) setDraft(cleaned);
            return result;
          }, "Rules saved.")}>Save rules</button>
        </div>
      </details>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <input type="search" aria-label="Search pricing products" placeholder="Search products" className={field} value={search} onChange={(event) => setSearch(event.target.value)} />
        <button type="button" className={button} disabled={pending || dirty || !chosen.length} onClick={() => run(async () => {
          const result = await publishPrices(chosen.map(({ product, quote }) => ({ id: product.id, current: product.priceCents, price: quote.price! })));
          if (result.ok) setMarked([]);
          return result;
        }, "Selected prices published.")}>Publish {chosen.length} prices</button>
      </div>
      {dirty && <p className="text-sm text-muted">Save the rules before publishing prices.</p>}
      {message && <p role="status" className="text-sm">{message}</p>}
      <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
        {visible.map(({ product, quote }) => (
          <li key={product.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
            <div className="min-w-0">
              <label className="flex items-center gap-2 font-semibold">
                <input type="checkbox" checked={marked.includes(product.id)} disabled={quote.price === null || quote.price === product.priceCents || (marked.length >= 100 && !marked.includes(product.id))}
                  onChange={(event) => setMarked((current) => event.target.checked ? [...current, product.id] : current.filter((id) => id !== product.id))} />
                <span className="break-words">{salesProductLabel(product)}</span>
              </label>
              <p className="text-sm text-muted">Cost {product.costCents === null ? "—" : money(product.costCents)} · Current {product.priceCents === null ? "—" : money(product.priceCents)} · Suggested {quote.price === null ? "—" : money(quote.price)}</p>
              <p className={`text-sm ${quote.conflict ? "font-semibold text-red-700 dark:text-red-300" : "text-muted"}`}>{quote.reason}</p>
            </div>
            {(catalogType(product) !== "professional" || product.storefrontListed) && <button type="button" aria-pressed={!!product.storefrontListed} className={button}
              disabled={pending || (!product.storefrontListed && !(product.priceCents && product.priceCents > 0))}
              onClick={() => run(() => setStorefrontListing(product.id, !product.storefrontListed), product.storefrontListed ? "Listing disabled." : "Listing enabled.")}>
              {product.storefrontListed ? "Remove listing" : "Opt in to storefront"}
            </button>}
            {(catalogType(product) !== "professional" || product.storefrontListed) && <a href={`/app/inventory/photos?product=${product.id}`} className={button}>Photos</a>}
          </li>
        ))}
      </ul>
      {batches.length > 0 && <details className="rounded-lg border border-line p-3">
        <summary className="cursor-pointer font-semibold">Recent price batches</summary>
        <ul>{batches.map((batch) => <li key={batch.id} className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          {batch.created_at.slice(0, 16).replace("T", " ")} UTC
          <button type="button" className={button} disabled={pending} onClick={() => run(() => undoPrices(batch.id), "Batch prices restored.")}>Undo batch</button>
        </li>)}</ul>
      </details>}
    </section>
  );
}
