import PrintActions from "@/components/PrintActions";
import QRCode from "@/components/QRCode";
import { requirePermission } from "@/lib/context";
import { code128Svg } from "@/lib/print/code128";
import { LABEL_FORMATS, type LabelFormat } from "@/lib/print/jobs";
import { FORMATS, labelContent, pages, withCopies, type LabelContent } from "@/lib/print/labels";
import { mediaUrl } from "@/lib/media";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata = { title: "Print labels" };
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f-]{36}$/i;
const site = () => (process.env.SITE_URL ?? "https://chairvana.app").replace(/\/$/, "");

function Barcode({ code, height }: { code: string; height: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- generated barcode
  return <img src={`data:image/svg+xml;utf8,${encodeURIComponent(code128Svg(code))}`} alt={`Barcode ${code}`} style={{ height, width: "100%", imageRendering: "pixelated" }} />;
}

/** Labels, shelf tags, placards, tent cards and hanging signs for chosen products, ready to print. */
export default async function PrintLabelsPage({ searchParams }: { searchParams: Promise<{ ids?: string; format?: string; price?: string; copies?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission(["inventory.manage", "inventory.view", "sell"]);
  const format: LabelFormat = LABEL_FORMATS.includes(sp.format as LabelFormat) ? (sp.format as LabelFormat) : "sheet30";
  const f = FORMATS[format];
  const showPrice = sp.price !== "0";
  const ids = [...new Set((sp.ids ?? "").split(",").filter((x) => UUID.test(x)))].slice(0, 300);
  const copies = Object.fromEntries((sp.copies ?? "").split(",").map((x) => x.split(":")).filter(([id, n]) => UUID.test(id ?? "") && Number(n) > 0).map(([id, n]) => [id, Number(n)]));
  const db = createAdminClient();
  const [{ data: rows }, { data: photos }, { data: b }] = await Promise.all([
    ids.length ? db.from("products").select("id,brand,line,name,variant_label,size,unit,price_cents,barcode,sku,storefront_listed").eq("business_id", ctx.business.id).in("id", ids) : Promise.resolve({ data: [] }),
    f.sign && ids.length ? db.from("product_photos").select("product_id,path,sort").in("product_id", ids).order("sort") : Promise.resolve({ data: [] }),
    db.from("businesses").select("slug").eq("id", ctx.business.id).single(),
  ]);
  const photo = new Map<string, string>();
  for (const ph of photos ?? []) if (!photo.has(ph.product_id as string)) photo.set(ph.product_id as string, mediaUrl(ph.path as string)!);
  const byId = new Map((rows ?? []).map((r) => [r.id as string, r]));
  const items = withCopies(ids.filter((id) => byId.has(id)).map((id) => {
    const r = byId.get(id)!;
    return { id, listed: !!r.storefront_listed, content: labelContent({ id, brand: r.brand as string, line: r.line as string | null, name: r.name as string, variant: r.variant_label as string | null, size: r.size as number | null, unit: r.unit as string | null, priceCents: r.price_cents as number | null, barcode: r.barcode as string | null, sku: r.sku as string | null }, showPrice) };
  }), copies);
  const shopUrl = b?.slug ? `${site()}/s/${b.slug}/shop` : null;
  const sheet = pages(items, f.perPage);

  const small = (c: LabelContent, i: number) => (
    <div key={i} className="flex flex-col justify-between overflow-hidden bg-white text-black" style={{ width: `${f.w}in`, height: `${f.h}in`, padding: format === "sheet30" ? "0.06in 0.12in" : "0.08in 0.12in", outline: format === "shelf" ? "0.5pt dashed #999" : undefined }}>
      <div className="flex items-start justify-between gap-1">
        <div className="min-w-0">
          <p className="truncate font-bold" style={{ fontSize: format === "shelf" ? "10pt" : "8pt", lineHeight: 1.1 }}>{c.title}</p>
          <p className="truncate" style={{ fontSize: "6.5pt" }}>{c.sub}</p>
        </div>
        {c.price && <p className="shrink-0 font-bold" style={{ fontSize: format === "shelf" ? "16pt" : "12pt", lineHeight: 1 }}>{c.price}</p>}
      </div>
      {c.code && (
        <div>
          <Barcode code={c.code} height={format === "sheet30" ? "0.32in" : "0.4in"} />
          <p className="text-center font-mono" style={{ fontSize: "6pt", lineHeight: 1 }}>{c.code}</p>
        </div>
      )}
    </div>
  );

  const sign = (it: (typeof items)[number], i: number) => {
    const c = it.content;
    const big = format !== "placard";
    const body = (
      <div className="flex h-full flex-col items-center justify-center gap-[0.15in] text-center text-black" style={{ padding: big ? "0.6in" : "0.3in" }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- the salon's own product photo */}
        {photo.get(it.id) && <img src={photo.get(it.id)} alt="" style={{ maxHeight: big ? (format === "tent" ? "1.6in" : "3.5in") : "2in", maxWidth: "80%", objectFit: "contain" }} />}
        <p style={{ fontSize: big ? "13pt" : "9pt", letterSpacing: "0.15em" }} className="uppercase">{c.sub}</p>
        <p className="font-display" style={{ fontSize: big ? (format === "tent" ? "26pt" : "40pt") : "20pt", lineHeight: 1.05 }}>{c.title}</p>
        {c.price && <p className="font-bold" style={{ fontSize: big ? (format === "tent" ? "40pt" : "72pt") : "34pt", lineHeight: 1 }}>{c.price}</p>}
        {it.listed && shopUrl && (
          <div className="flex items-center gap-2" style={{ fontSize: big ? "11pt" : "8pt" }}>
            <QRCode text={shopUrl} className={big ? "size-[1in]" : "size-[0.7in]"} label="Online shop" />
            <span>Scan to order<br />and pick up</span>
          </div>
        )}
      </div>
    );
    if (format === "tent") {
      // Top half upside down, so it reads from both sides once folded.
      return (
        <div key={i} className="flex flex-col bg-white" style={{ width: "8.5in", height: "11in", breakAfter: "page" }}>
          <div style={{ height: "5.5in", transform: "rotate(180deg)" }}>{body}</div>
          <div style={{ height: 0, borderTop: "0.5pt dashed #999" }} aria-hidden />
          <div style={{ height: "5.5in" }}>{body}</div>
        </div>
      );
    }
    return (
      <div key={i} className="relative bg-white" style={{ width: `${f.w}in`, height: `${f.h}in`, breakAfter: "page" }}>
        {format === "hanging" && <span aria-hidden className="absolute left-1/2 top-[0.35in] size-[0.25in] -translate-x-1/2 rounded-full border border-neutral-400" />}
        {body}
      </div>
    );
  };

  return (
    <main className="min-h-dvh bg-neutral-200 py-6 print:bg-white print:py-0">
      <style>{`@page { size: ${f.page}; margin: ${f.margin} } @media print { .no-print { display: none !important } body { background: #fff } .sheet { box-shadow: none !important; margin: 0 !important; break-after: page } }`}</style>
      <p className="no-print mb-4 text-center font-sans text-sm text-neutral-800 print:hidden">{f.label}: {items.length} label{items.length === 1 ? "" : "s"}. Print at 100% (“Actual size”), not “Fit to page”.</p>
      {items.length === 0 ? <p className="text-center font-sans">No products chosen.</p> : f.sign ? (
        <div className="mx-auto flex w-fit flex-col gap-6 print:gap-0">{items.map((it, i) => <div key={i} className="sheet shadow-xl">{sign(it, i)}</div>)}</div>
      ) : f.perPage === 1 ? (
        <div className="mx-auto flex w-fit flex-col gap-4 print:gap-0">{items.map((it, i) => <div key={i} className="sheet shadow-xl" style={{ breakAfter: "page" }}>{small(it.content, i)}</div>)}</div>
      ) : (
        <div className="mx-auto flex w-fit flex-col gap-6 print:gap-0">
          {sheet.map((pg, pi) => (
            <div key={pi} className="sheet grid bg-white shadow-xl" style={{ gridTemplateColumns: `repeat(${f.cols}, ${f.w}in)`, columnGap: `${f.gapX}in`, rowGap: `${f.gapY}in`, alignContent: "start" }}>
              {pg.map((it, i) => small(it.content, pi * f.perPage + i))}
            </div>
          ))}
        </div>
      )}
      <div className="mx-auto max-w-xl px-4"><PrintActions kind="labels" payload={{ ids, format, showPrice }} slip={false} /></div>
    </main>
  );
}
