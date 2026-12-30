// Vendas no TOTVS Moda (Analytics V2) com a família de cada produto
import { totvsSearch, totvsSearchAll } from "./client";
import { ALL_BRANCH_CODES as ALL_BRANCHES } from "../config/branches";
import { fetchInvoiceSales, fetchSellerNames } from "./invoiceSales";

const RELEVANT_OPERATIONS = ["Sales", "SaleReturns"];
// Venda futura não gera movimento fiscal no Analytics (S/KARDEX): entra pelas notas fiscais,
// item a item, para o Analítico bater com o COMR011 da TOTVS (decisão de 30/12/2026).
const FUTURE_SALE_OPS = [5923];
const FUTURE_RETURN_OPS = [1923];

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
          reference: (item.ReferenceCode ?? item.referenceCode ?? null) ? String(item.ReferenceCode ?? item.referenceCode).trim() : null,
          referenceName: item.referenceName ?? null,
          productName: item.productName ?? item.name ?? null,
          color: item.colorName ?? null,
          size: item.sizeName ?? item.size ?? null,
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

// notas de venda futura do período, item a item; se a TOTVS falhar, o painel segue só com o movimento
async function fetchFutureSales(start, end) {
  try {
    const notes = await fetchInvoiceSales({ start, end, branches: ALL_BRANCHES, opsVenda: FUTURE_SALE_OPS, opsDevolucao: FUTURE_RETURN_OPS });
    const rows = [];
    for (const n of notes) {
      const base = {
        date: n.emissao,
        type: n.t === "d" ? "devolucao" : "venda",
        branchCode: n.loja,
        clientCode: n.cli,
        clientName: n.cliNome,
        clientDoc: n.cliDoc || null,
        sellerDoc: n.vend || "",
      };
      const itens = n.itens?.length ? n.itens : [{ ref: null, nome: "(nota sem itens)", qtd: n.qtd, liq: n.valor }];
      for (const i of itens) {
        const liq = Number(i.liq) || 0;
        const bruto = Number(i.bruto ?? i.liq) || 0;
        const prods = (i.prods || []).filter((p) => p.c != null && p.q);
        if (!prods.length) {
          rows.push({ ...base, productCode: null, productName: i.nome || String(i.ref ?? ""), quantity: Number(i.qtd) || 0, grossValue: bruto, discountValue: Math.max(0, bruto - liq), netValue: liq });
          continue;
        }
        // divide o valor do item entre os SKUs pela quantidade × valor unitário (o total do item fica exato)
        const peso = prods.map((p) => p.q * (p.u || 1));
        const soma = peso.reduce((a, b) => a + b, 0) || 1;
        prods.forEach((p, k) => {
          const f = peso[k] / soma;
          rows.push({
            ...base,
            productCode: p.c,
            productName: p.n || i.nome || "",
            quantity: p.q,
            grossValue: bruto * f,
            discountValue: Math.max(0, (bruto - liq) * f),
            netValue: liq * f,
          });
        });
      }
    }
    const docs = [...new Set(rows.map((r) => r.sellerDoc).filter(Boolean))];
    const names = docs.length ? await fetchSellerNames(docs).catch(() => ({})) : {};
    return { rows, names, error: null };
  } catch (e) {
    return { rows: [], names: {}, error: `venda futura fora do painel: ${e instanceof Error ? e.message : String(e)}` };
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
  const future = await fetchFutureSales(start, end);
  const productCodes = [
    ...new Set([...relevant.map((m) => m.productCode), ...future.rows.map((r) => r.productCode)].filter((c) => c != null)),
  ];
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

  // venda futura (notas 5923/1923): mesmo formato das linhas do movimento
  // nome da pessoa (CPF da nota) -> código de vendedor do movimento; ignora acento e letra dobrada (WANESSA = WANESA)
  const nameKey = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z ]/g, "").replace(/([A-Z])\1+/g, "$1").replace(/\s+/g, " ").trim();
  const codeByName = new Map([...sellerMap].map(([code, name]) => [nameKey(name), code]));
  const branchDocs = new Map(branches.map((b) => [b.code, b]));
  for (const r of future.rows) {
    const fam = families.get(r.productCode) ?? {};
    const name = r.sellerDoc ? future.names[r.sellerDoc] ?? null : null;
    const code = name ? codeByName.get(nameKey(name)) ?? `cpf:${r.sellerDoc}` : null;
    const branch = branchDocs.get(r.branchCode) ?? {};
    sales.push({
      ...r,
      branchName: branch.fantasyName ?? branch.name ?? String(r.branchCode),
      branchDoc: branch.cpfCnpj ?? branch.cnpj ?? branch.document ?? branch.branchCnpj ?? null,
      productName: fam.productName ?? r.productName,
      reference: fam.reference ?? null,
      referenceName: fam.referenceName ?? r.productName,
      color: fam.color ?? null,
      size: fam.size ?? null,
      family: fam.family ?? NO_FAMILY,
      familyCode: fam.familyCode ?? null,
      sellerCode: code,
      sellerName: code && sellerMap.has(code) ? sellerMap.get(code) : name,
    });
  }

  return { sales, familyError, sellerError: sellerResult.error, futureError: future.error };
}
