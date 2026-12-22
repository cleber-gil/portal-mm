// Estoque de matéria-prima (grupos 01 e 02) na Matriz, com o fornecedor da última compra.
// Mesma regra do select usado na TOTVS (PRDFM157 / Bloco H):
// - saldo físico atual (saldo 1) da empresa 1, só referências que começam com "01 " ou "02 ", saldo ≠ 0
// - valor = saldo × custo "ULTIMA COMPRA" (custo 2 da empresa 1); custo do grupo = valor ÷ saldo
// - fornecedor = última nota de entrada (1101, 3101, 1103, 1104, 2103; Normal/Emitida) com item da
//   própria referência (PROPRIA); se não houver e a referência for tinta ("...T"), a da referência
//   sem o T (SEM TINGIR); senão SEM NF. Desempate: data da nota, número da fatura, menor empresa.
import { getOrRefresh } from "../core/cache";
import { totvsSearch } from "./client";
import { ALL_BRANCH_CODES } from "../config/branches";

const TTL = 30 * 60 * 1000;
const MATRIX = 1;
const GROUP_PREFIXES = ["01 ", "02 "];
const PURCHASE_OPS = [1101, 3101, 1103, 1104, 2103];
const INVOICES_FROM = "2025-01-01"; // a TOTVS da Martha só tem notas de compra a partir de 2025
const COST_CODE = 2; // ULTIMA COMPRA

async function limited(tasks, limit = 6) {
  const out = new Array(tasks.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, tasks.length) }, async () => {
      while (next < tasks.length) {
        const i = next++;
        out[i] = await tasks[i]();
      }
    })
  );
  return out;
}

// todas as páginas de uma busca, com as páginas seguintes em paralelo (limitado)
async function searchAll(path, body, pageSize, limit = 4) {
  const first = await totvsSearch(path, { ...body, page: 1, pageSize });
  const rest = await limited(
    Array.from({ length: Math.max(0, (first.totalPages ?? 1) - 1) }, (_, i) => () => totvsSearch(path, { ...body, page: i + 2, pageSize })),
    limit
  );
  return [first, ...rest].flatMap((r) => r.items ?? []);
}

const chunk = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));

function quarters(fromIso, to = new Date()) {
  const out = [];
  let c = new Date(fromIso + "T00:00:00Z");
  while (c <= to) {
    const next = new Date(Date.UTC(c.getUTCFullYear(), c.getUTCMonth() + 3, 1));
    const end = new Date(next.getTime() - 1000);
    out.push({ start: c.toISOString().slice(0, 19), end: end.toISOString().slice(0, 19) });
    c = next;
  }
  return out;
}

// coleta crua na TOTVS: saldo + custo dos grupos 01/02, notas de compra e cadastro dos produtos
export async function collectRawMaterial() {
  // 1) saldo físico da Matriz
  const balances = await searchAll(
    "/api/totvsmoda/product/v2/balances/search",
    {
      filter: { hasStock: true, branchStockCode: MATRIX, stockCode: 1, branchInfo: { branchCode: MATRIX } },
      option: { balances: [{ branchCode: MATRIX, stockCodeList: [1] }] },
    },
    1000
  );
  const products = new Map(); // productCode -> { ref, qty, cost }
  for (const it of balances) {
    const ref = String(it.referenceCode ?? "").trim();
    if (!GROUP_PREFIXES.some((p) => ref.startsWith(p))) continue;
    const qty = (it.balances ?? [])
      .filter((b) => b.branchCode === MATRIX && b.stockCode === 1)
      .reduce((s, b) => s + (Number(b.stock) || 0), 0);
    if (!qty) continue;
    products.set(Number(it.productCode), { ref, qty, cost: 0 });
  }

  // 2) custo última compra
  const costPages = await limited(
    chunk([...products.keys()], 500).map((codes) => () =>
      searchAll(
        "/api/totvsmoda/product/v2/costs/search",
        { filter: { productCodeList: codes }, option: { costs: [{ branchCode: MATRIX, costCodeList: [COST_CODE] }] } },
        1000
      )
    ),
    3
  );
  for (const it of costPages.flat()) {
    const p = products.get(Number(it.productCode));
    const c = (it.costs ?? []).find((x) => x.branchCode === MATRIX && x.costCode === COST_CODE);
    if (p && c) p.cost = Number(c.cost) || 0;
  }

  // 3) notas de entrada de compra (todas as empresas), por trimestre
  const invPages = await limited(
    quarters(INVOICES_FROM).map((w) => () =>
      searchAll(
        "/api/totvsmoda/fiscal/v2/invoices/search",
        {
          filter: {
            branchCodeList: ALL_BRANCH_CODES,
            operationCodeList: PURCHASE_OPS,
            invoiceStatusList: ["Normal", "Issued"],
            startIssueDate: w.start,
            endIssueDate: w.end,
          },
          expand: "items,person",
          order: "issueDate",
        },
        100,
        3
      )
    ),
    4
  );
  const invoices = invPages.flat();

  // 4) referência e descrição de cada produto (estoque + comprados)
  const codes = new Set(products.keys());
  for (const n of invoices) for (const it of n.items ?? []) for (const p of it.products ?? []) if (p.productCode) codes.add(Number(p.productCode));
  const infoPages = await limited(
    chunk([...codes], 300).map((list) => () =>
      searchAll("/api/totvsmoda/product/v2/products/search", { filter: { productCodeList: list }, option: { branchInfoCode: MATRIX } }, 1000)
    ),
    4
  );
  const info = new Map();
  for (const it of infoPages.flat()) {
    info.set(Number(it.productCode), {
      ref: String(it.ReferenceCode ?? it.referenceCode ?? "").trim(),
      name: it.referenceName ?? "",
      unit: it.measuredUnit ?? "",
    });
  }
  return { products, invoices, info };
}

// estoque por referência (grupo): quantidade, valor a custo de última compra, descrição e espécie
export function groupStock(products, info) {
  const groups = new Map();
  for (const [code, p] of products) {
    const g = groups.get(p.ref) ?? { ref: p.ref, name: "", unit: "", qty: 0, value: 0 };
    const i = info.get(code);
    g.name ||= i?.name ?? "";
    g.unit ||= i?.unit ?? "";
    g.qty += p.qty;
    g.value += p.qty * p.cost;
    groups.set(p.ref, g);
  }
  return groups;
}

async function build() {
  const { products, invoices, info } = await collectRawMaterial();

  // 5) última nota por referência
  const last = new Map();
  for (const n of invoices) {
    const key = [n.invoiceDate ?? n.issueDate ?? "", Number(n.invoiceSequence) || 0, -(Number(n.branchCode) || 0)];
    const refs = new Set();
    for (const it of n.items ?? []) for (const p of it.products ?? []) {
      const r = info.get(Number(p.productCode))?.ref;
      if (r) refs.add(r);
    }
    for (const r of refs) {
      const cur = last.get(r);
      if (!cur || cmpKey(key, cur.key) > 0) last.set(r, { key, n });
    }
  }

  // 6) agrupa por referência
  const groups = groupStock(products, info);
  const rows = [...groups.values()]
    .sort((a, b) => a.ref.localeCompare(b.ref))
    .map((g) => {
      let src = last.get(g.ref);
      let origin = src ? "PROPRIA" : "SEM NF";
      if (!src && g.ref.endsWith("T") && last.get(g.ref.slice(0, -1))) {
        src = last.get(g.ref.slice(0, -1));
        origin = "SEM TINGIR";
      }
      const n = src?.n;
      return {
        ref: g.ref,
        name: g.name,
        unit: g.unit,
        qty: round(g.qty),
        cost: g.qty ? round(g.value / g.qty) : 0,
        value: round(g.value),
        supplier: n?.personName ?? n?.person?.personName ?? "",
        supplierDoc: n?.person?.personCpfCnpj ?? "",
        invoice: n?.invoiceCode ?? null,
        serie: n?.serialCode ?? "",
        invoiceDate: n?.invoiceDate ?? n?.issueDate ?? null,
        operation: n?.operationCode ?? null,
        invoiceBranch: n?.branchCode ?? null,
        origin,
      };
    });
  return { updatedAt: new Date().toISOString(), invoicesFrom: INVOICES_FROM, invoicesRead: invoices.length, rows };
}

export const round = (v) => Math.round((Number(v) || 0) * 100) / 100;
function cmpKey(a, b) {
  for (let i = 0; i < a.length; i++) {
    if (a[i] < b[i]) return -1;
    if (a[i] > b[i]) return 1;
  }
  return 0;
}

export function fetchRawMaterialReport() {
  return getOrRefresh("estoque:mp:v1", TTL, build);
}
