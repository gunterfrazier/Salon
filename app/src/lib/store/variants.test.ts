import { describe, expect, it } from "vitest";
import { generateVariants, parseVariantLabel } from "./variants";
import { storefrontCards } from "./apparel";
import type { ShopProduct } from "./rules";

describe("product variants", () => {
  it("generates combinations with additive fixed and base percentage adjustments", () => {
    const rows = generateVariants(3200,"TEE",[
      {name:"Size",values:[{value:"S",fixedCents:0,percent:0},{value:"XL",fixedCents:300,percent:0}]},
      {name:"Color",values:[{value:"Black",fixedCents:0,percent:0},{value:"Gold",fixedCents:400,percent:10}]},
    ]);
    expect(rows.map(r=>r.priceCents)).toEqual([3200,3920,3500,4220]);
    expect(new Set(rows.map(r=>r.sku)).size).toBe(4);
    expect(parseVariantLabel(rows[3].label)).toEqual({Size:"XL",Color:"Gold"});
  });
  it("rejects negative final prices, duplicate dimensions and oversized grids", () => {
    const axis = {name:"Size",values:[{value:"S",fixedCents:-1000,percent:0}]};
    expect(()=>generateVariants(100,"TEE",[axis])).toThrow();
    expect(()=>generateVariants(10000,"TEE",[axis,axis])).toThrow();
    expect(()=>generateVariants(10000,"TEE",[{name:"Size",values:Array.from({length:101},(_,i)=>({value:String(i),fixedCents:0,percent:0}))}])).toThrow();
  });
  it("groups structured combinations while preserving SKU prices", () => {
    const p = (id:string,variant:string,priceCents:number):ShopProduct=>({id,variant,priceCents,name:"Tee",brand:"Sample",group:"Apparel",available:1,photo:null,delivery:"both"});
    const cards=storefrontCards([p("a","Size: S | Color: Black",3200),p("b","Size: XL | Color: Gold",3900)]);
    expect(cards).toHaveLength(1);
    expect(cards[0].variants.map(v=>v.priceCents)).toEqual([3200,3900]);
  });
});
