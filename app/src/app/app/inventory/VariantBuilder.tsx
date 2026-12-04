"use client";

import { useState, useTransition } from "react";
import { generateVariants, type VariantOption, type GeneratedVariant } from "@/lib/store/variants";
import { createProductVariants, type ProductFields } from "./actions";

const input = "w-full rounded-lg border border-line bg-background px-2 py-2 text-sm";
type Axis = { name: string; values: string };
export default function VariantBuilder({ fields, onClose }: { fields: ProductFields; onClose: () => void }) {
  const [axes, setAxes] = useState<Axis[]>([{ name: "Size", values: "S, M, L, XL" }, { name: "Color", values: "Onyx, Ivory" }]);
  const [prefix, setPrefix] = useState("");
  const [rules, setRules] = useState<Record<string, { fixed: string; percent: string }>>({});
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [listed, setListed] = useState(false);
  const [error, setError] = useState("");
  const [saving, start] = useTransition();
  const options: VariantOption[] = axes.map(a => ({ name: a.name, values: a.values.split(",").map(v => v.trim()).filter(Boolean).map(value => {
    const rule = rules[JSON.stringify([a.name, value])];
    return { value, fixedCents: Math.round(Number(rule?.fixed || 0) * 100), percent: Number(rule?.percent || 0) };
  }) }));
  let rows: GeneratedVariant[] = [];
  let problem = "";
  try {
    if (!fields.price.trim()) throw Error("Enter the base retail price above.");
    rows = generateVariants(Math.round(Number(fields.price) * 100), prefix, options);
  } catch(e) { problem = e instanceof Error ? e.message : "Invalid options."; }
  const updateAxis = (i: number, patch: Partial<Axis>) => { setAxes(old => old.map((a,j) => i === j ? {...a,...patch} : a)); setOverrides({}); };
  return <details className="space-y-3 rounded-xl border border-line p-3">
    <summary className="cursor-pointer font-semibold">Generate product variants</summary>
    <p className="text-sm text-muted">Enter the brand, product name, group and base retail price above. Each combination becomes a separate SKU. Stock starts at zero; receive or count stock using the normal inventory controls.</p>
    <label className="block text-sm">Unique SKU prefix<input className={input} value={prefix} onChange={e => { setPrefix(e.target.value); setOverrides({}); }} placeholder="TEE-001" /></label>
    {axes.map((a,i) => <div key={i} className="space-y-2 rounded-lg border border-line p-2">
      <label className="block text-sm">Option name<input className={input} value={a.name} onChange={e => updateAxis(i,{name:e.target.value})}/></label>
      <label className="block text-sm">Values (comma separated)<input className={input} value={a.values} onChange={e => updateAxis(i,{values:e.target.value})}/></label>
      {options[i].values.map(v => { const key = JSON.stringify([a.name,v.value]); const rule = rules[key] ?? {fixed:"",percent:""}; return <div key={key} className="grid grid-cols-3 items-center gap-2 text-sm"><span>{v.value}</span><label>Adjust $<input className={input} inputMode="decimal" value={rule.fixed} onChange={e => {setRules(old => ({...old,[key]:{...rule,fixed:e.target.value}}));setOverrides({});}}/></label><label>Adjust %<input className={input} inputMode="decimal" value={rule.percent} onChange={e => {setRules(old => ({...old,[key]:{...rule,percent:e.target.value}}));setOverrides({});}}/></label></div>; })}
      <button type="button" className="text-sm underline" onClick={() => {setAxes(old => old.filter((_,j)=>i!==j));setOverrides({});}}>Remove option</button>
    </div>)}
    <button type="button" disabled={axes.length>=4} className="rounded-lg border border-line p-2 text-sm disabled:opacity-50" onClick={()=>{setAxes(old=>[...old,{name:"",values:""}]);setOverrides({});}}>Add custom option</button>
    {problem ? <p className="text-sm text-muted">{problem}</p> : <div className="space-y-2"><p className="text-sm font-semibold">{rows.length} variants · edit final prices below</p>{rows.map(row=><div key={row.sku} className="grid grid-cols-[1fr_6rem] items-center gap-2 text-sm"><span>{row.label}<span className="block text-xs text-muted">{row.sku}</span></span><label>Price $<input className={input} inputMode="decimal" value={overrides[row.sku] ?? (row.priceCents/100).toFixed(2)} onChange={e=>setOverrides(old=>({...old,[row.sku]:e.target.value}))}/></label></div>)}</div>}
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={listed} onChange={e=>setListed(e.target.checked)}/> List new variants online</label>
    {error && <p role="alert" className="text-sm staff-error">{error}</p>}
    <button type="button" disabled={saving||!!problem||!rows.length} className="rounded-lg bg-foreground px-4 py-2 text-sm font-semibold text-background disabled:opacity-50" onClick={()=>start(async()=>{
      setError("");
      if(Object.values(overrides).some(v=>!v.trim()||!Number.isFinite(Number(v)))) {setError("Enter a valid override price.");return;}
      const r=await createProductVariants(fields,prefix,options,Object.fromEntries(Object.entries(overrides).map(([k,v])=>[k,Math.round(Number(v)*100)])),listed);
      if(r.ok)onClose();else setError(r.error);
    })}>{saving?"Creating…":"Create variants"}</button>
  </details>;
}
