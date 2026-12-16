// Preço de venda por SKU e filial (product/v2/prices/search).
// O "tipo valor" de preço de venda na TOTVS é configurável em TOTVS_PRICE_CODE (padrão 1).
import { totvsSearchAll } from "./client";
import { STORE_BRANCH_CODES, MATRIX_BRANCH } from "../config/branches";

export const PRICE_CODE = Number(process.env.TOTVS_PRICE_CODE || 1);
const CHUNK = 40; // ~1 página de 1000 SKUs por chamada
const CONCURRENCY = 6;

const n = (v) => (v == null || v === "" ? null : Number(v));

// refs: referências; branches: filiais. Devolve { map: "ref|cor|tam" -> { [filial]: {price, promo} }, priceName }
export async function fetchPrices(refs, branches, { promo = true } = {}) {
  const map = new Map();
  const names = new Set();
  const chunks = [];
  const uniq = [...new Set(refs.filter(Boolean).map(String))];
  for (let i = 0; i < uniq.length; i += CHUNK) chunks.push(uniq.slice(i, i + CHUNK));
  const option = { prices: branches.map((branchCode) => ({ branchCode, priceCodeList: [PRICE_CODE], isPromotionalPrice: promo })) };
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


// cache curto em memória por referência (a mesma instância atende vários pedidos seguidos)
const TTL = 10 * 60 * 1000;
const memo = new Map(); // "scope|ref" -> { at, rows: { "ref|cor|tam": byBranch }, name }

// preço de um lote pequeno de referências (a tela pede só o que está aparecendo)
export async function pricesForRefs(refs, scope = "stores", diag = null) {
  if (diag) { const t = Date.now(); const r = await fetchPrices(refs, diag.branches, { promo: diag.promo }); return { diagMs: Date.now() - t, skus: r.map.size, priceName: r.priceName }; }
  const branches = scope === "matrix" ? [MATRIX_BRANCH] : STORE_BRANCH_CODES;
  const now = Date.now();
  const out = {};
  let priceName = null;
  const missing = [];
  for (const r of refs) {
    const m = memo.get(`${scope}|${r}`);
    if (m && now - m.at < TTL) { Object.assign(out, m.rows); priceName ||= m.name; } else missing.push(r);
  }
  if (missing.length) {
    const { map, priceName: name } = await fetchPrices(missing, branches);
    priceName ||= name;
    const byRef = Object.fromEntries(missing.map((r) => [r, {}]));
    for (const [k, v] of map) {
      if (!Object.keys(v).length) continue;
      out[k] = v;
      const ref = k.split("|")[0];
      if (byRef[ref]) byRef[ref][k] = v;
    }
    for (const r of missing) memo.set(`${scope}|${r}`, { at: now, rows: byRef[r] || {}, name });
  }
  return { priceName, prices: out };
}
