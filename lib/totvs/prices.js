// Preço de venda por SKU e filial (product/v2/prices/search).
// O "tipo valor" de preço de venda na TOTVS é configurável em TOTVS_PRICE_CODE (padrão 1).
import { totvsSearchAll } from "./client";
import { getOrRefresh } from "../core/cache";
import { fetchBalances } from "./stock";
import { STORE_BRANCH_CODES, MATRIX_BRANCH } from "../config/branches";

export const PRICE_CODE = Number(process.env.TOTVS_PRICE_CODE || 1);
const CHUNK = 40; // ~1 página de 1000 SKUs por chamada
const CONCURRENCY = 6;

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

// preços das peças que estão no saldo (Lojas ou Matriz): consulta separada do saldo, com cache próprio de 10 min,
// para o saldo nunca esperar o preço
export function fetchStockPrices(scope = "stores") {
  return getOrRefresh(`estoque:precos1:${scope}:p${PRICE_CODE}`, 10 * 60 * 1000, async () => {
    const { products } = await fetchBalances(scope);
    const branches = scope === "matrix" ? [MATRIX_BRANCH] : STORE_BRANCH_CODES;
    const { map, priceName } = await fetchPrices(products.map((p) => p.reference), branches);
    const prices = {};
    for (const [k, v] of map) if (Object.keys(v).length) prices[k] = v;
    return { updatedAt: new Date().toISOString(), priceName, prices };
  });
}
