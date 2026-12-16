// Preço de venda por SKU e filial (product/v2/prices/search).
// O "tipo valor" de preço de venda na TOTVS é configurável em TOTVS_PRICE_CODE (padrão 1).
import { totvsSearchAll } from "./client";

export const PRICE_CODE = Number(process.env.TOTVS_PRICE_CODE || 1);
const CHUNK = 100;
const CONCURRENCY = 4;

const n = (v) => (v == null || v === "" ? null : Number(v));

// refs: referências; branches: filiais. Devolve { map: "ref|cor|tam" -> { [filial]: {price, promo} }, priceName }
export async function fetchPrices(refs, branches) {
  const map = new Map();
  const names = new Set();
  const chunks = [];
  const uniq = [...new Set(refs.filter(Boolean).map(String))];
  for (let i = 0; i < uniq.length; i += CHUNK) chunks.push(uniq.slice(i, i + CHUNK));
  const option = { prices: branches.map((branchCode) => ({ branchCode, priceCodeList: [PRICE_CODE], isPromotionalPrice: true })) };
  let next = 0;
  async function worker() {
    while (next < chunks.length) {
      const chunk = chunks[next++];
      const items = await totvsSearchAll(
        "/api/totvsmoda/product/v2/prices/search",
        { referenceCodeList: chunk },
        { extra: { option }, errorPrefix: "Falha ao consultar preços TOTVS" }
      );
      for (const it of items) {
        const key = `${it.referenceCode ?? ""}|${it.colorName ?? ""}|${it.sizeName ?? ""}`;
        const byBranch = map.get(key) ?? {};
        for (const p of it.prices ?? []) {
          if (Number(p.priceCode) !== PRICE_CODE) continue;
          const price = n(p.price);
          if (!(price > 0)) continue;
          const promo = n(p.promotionalPrice);
          byBranch[p.branchCode] = { price, promo: promo > 0 && promo < price ? promo : null };
          if (p.priceName) names.add(p.priceName);
        }
        map.set(key, byBranch);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, chunks.length) }, worker));
  return { map, priceName: [...names].join(" / ") || null };
}
