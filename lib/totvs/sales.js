// Vendas no TOTVS Moda (Analytics V2) com a família de cada produto
import { totvsSearch, totvsSearchAll } from "./client";
import { ALL_BRANCH_CODES as ALL_BRANCHES } from "../config/branches";

const RELEVANT_OPERATIONS = ["Sales", "SaleReturns"];

const fetchAll = (path, filter) => totvsSearchAll(path, filter, { errorPrefix: `request_failed ${path}` });

// ---------- família (classificação tipo 104 do TOTVS) ----------
const FAMILY_TYPE_CODE = 104;
const NO_FAMILY = "Sem família";
const FAMILY_CACHE_TTL_MS = 60 * 60 * 1000; // 1h
const familyCache = new Map(); // productCode -> { family, familyCode, expires }

async function fetchProductsPage(codes) {
  const json = await totvsSearch(
    "/api/totvsmoda/product/v2/products/search",
    {
      filter: { productCodeList: codes },
      option: { branchInfoCode: 1 },
      expand: "classifications",
      page: 1,
      pageSize: codes.length,
    },
    "products_failed"
  );
  return json.items ?? [];
}

// devolve Map productCode -> { family, familyCode }; se o TOTVS falhar, não derruba as vendas
async function fetchFamilies(productCodes) {
  const now = Date.now();
  const result = new Map();
  const missing = [];
  for (const code of productCodes) {
    const hit = familyCache.get(code);
    if (hit && hit.expires > now) result.set(code, hit);
    else missing.push(code);
  }

  const CHUNK = 200;
  const chunks = [];
  for (let i = 0; i < missing.length; i += CHUNK) chunks.push(missing.slice(i, i + CHUNK));

  let error = null;
  const CONCURRENCY = 4;
  for (let i = 0; i < chunks.length; i += CONCURRENCY) {
    const batch = chunks.slice(i, i + CONCURRENCY);
    const settled = await Promise.allSettled(batch.map((c) => fetchProductsPage(c)));
    settled.forEach((s, idx) => {
      if (s.status === "rejected") {
        error = s.reason instanceof Error ? s.reason.message : String(s.reason);
        return;
      }
      const found = new Set();
      for (const item of s.value) {
        const cls = (item.classifications ?? []).find((c) => Number(c.typeCode) === FAMILY_TYPE_CODE);
        const entry = {
          family: cls?.name?.trim() || NO_FAMILY,
          familyCode: cls?.code ?? null,
          expires: now + FAMILY_CACHE_TTL_MS,
        };
        familyCache.set(item.productCode, entry);
        result.set(item.productCode, entry);
        found.add(item.productCode);
      }
      // produto não retornado pelo TOTVS: marca sem família (cache curto pra tentar de novo depois)
      for (const code of batch[idx]) {
        if (!found.has(code)) result.set(code, { family: NO_FAMILY, familyCode: null });
      }
    });
  }
  return { families: result, error };
}

function groupBy(rows, keyFn) {
  const map = new Map();
  for (const row of rows) {
    const key = keyFn(row);
    const sign = row.type === "devolucao" ? -1 : 1;
    const current = map.get(key) ?? { key, quantity: 0, grossValue: 0, netValue: 0 };
    current.quantity += sign * row.quantity;
    current.grossValue += sign * row.grossValue;
    current.netValue += sign * row.netValue;
    map.set(key, current);
  }
  return [...map.values()].sort((a, b) => b.netValue - a.netValue);
}


// ---------- vendedora (nome a partir do sellerCode) ----------
// Analytics V2 devolve o cadastro das vendedoras que aparecem no período; se falhar,
// as vendas seguem normais, só com o código no lugar do nome.
async function fetchSellers(filter) {
  try {
    const items = await fetchAll("/api/totvsmoda/analytics/v2/seller-fiscal-movement/search", filter);
    const map = new Map();
    for (const s of items) {
      const code = s.code ?? s.sellerCode;
      const name = s.name ?? s.sellerName ?? s.fantasyName ?? null;
      if (code != null && name) map.set(String(code), String(name).trim());
    }
    return { sellers: map, error: null };
  } catch (e) {
    return { sellers: new Map(), error: e instanceof Error ? e.message : String(e) };
  }
}

// busca as vendas do período no TOTVS (Analytics V2) e devolve as linhas normalizadas
export async function fetchSales(start, end) {
  const filter = { startMovementDate: start, endMovementDate: end, branchCodeList: ALL_BRANCHES };

  const [movements, products, persons, branches, sellerResult] = await Promise.all([
    fetchAll("/api/totvsmoda/analytics/v2/fiscal-movement/search", filter),
    fetchAll("/api/totvsmoda/analytics/v2/product-fiscal-movement/search", filter),
    fetchAll("/api/totvsmoda/analytics/v2/person-fiscal-movement/search", filter),
    fetchAll("/api/totvsmoda/analytics/v2/branch-fiscal-movement/search", filter),
    fetchSellers(filter),
  ]);
  const sellerMap = sellerResult.sellers;

  const productMap = new Map(products.map((p) => [p.productCode, p]));
  const personMap = new Map(persons.map((p) => [p.code, p]));
  const branchMap = new Map(branches.map((b) => [b.code, b]));

  const relevant = movements.filter((m) => RELEVANT_OPERATIONS.includes(m.operationModel));
  const productCodes = [...new Set(relevant.map((m) => m.productCode).filter((c) => c != null))];
  const { families, error: familyError } = await fetchFamilies(productCodes);

  const sales = relevant
    .map((m) => {
      const fam = families.get(m.productCode) ?? { family: NO_FAMILY, familyCode: null };
      const product = productMap.get(m.productCode) ?? {};
      const person = personMap.get(m.personCode) ?? {};
      const branch = branchMap.get(m.branchCode) ?? {};
      return {
        date: m.movementDate,
        type: m.operationModel === "Sales" ? "venda" : "devolucao",
        branchCode: m.branchCode,
        branchName: branch.fantasyName ?? branch.name ?? String(m.branchCode),
        branchDoc: branch.cpfCnpj ?? branch.cnpj ?? branch.document ?? branch.branchCnpj ?? null,
        clientCode: m.personCode,
        clientName: person.name ?? String(m.personCode),
        clientDoc: person.cpfCnpj ?? null,
        productCode: m.productCode,
        productName: product.name ?? String(m.productCode),
        reference: product.referenceCode ?? null,
        referenceName: product.referenceName ?? null,
        color: product.colorName ?? null,
        size: product.sizeName ?? null,
        family: fam.family,
        familyCode: fam.familyCode,
        sellerCode: m.sellerCode,
        sellerName: m.sellerCode != null ? sellerMap.get(String(m.sellerCode)) ?? null : null,
        quantity: Number(m.quantity) || 0,
        grossValue: Number(m.grossValue) || 0,
        discountValue: Number(m.discountValue) || 0,
        netValue: Number(m.netValue) || 0,
      };
    });

  return { sales, familyError, sellerError: sellerResult.error };
}
