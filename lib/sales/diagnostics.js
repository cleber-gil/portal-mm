// Diagnóstico de vendas: mostra tudo o que o TOTVS devolve no período, agrupado por
// operação/CFOP, e marca o que o Painel de Vendas conta hoje e o que ele descarta.
// Duas fontes, para comparar:
//   1. Analytics V2 (fiscal-movement) — a mesma base do painel;
//   2. Fiscal V2 (invoices/search) — as notas, com código de operação e CFOP dos itens.
import { totvsSearchAll, totvsCall } from "../totvs/client";
import { ALL_BRANCH_CODES, branchName } from "../config/branches";
import { isGroupCnpj } from "../config/group-cnpjs";

const COUNTED_MODELS = ["Sales", "SaleReturns"]; // o que lib/totvs/sales.js usa hoje
const MAX_INVOICE_PAGES = 80; // por filial (100 notas por página)
const CONCURRENCY = 4;

const num = (v) => Number(v) || 0;
function pick(obj, keys) {
  if (!obj) return null;
  for (const k of keys) if (obj[k] !== undefined && obj[k] !== null && obj[k] !== "") return obj[k];
  return null;
}
const digits = (v) => String(v || "").replace(/\D/g, "");

function sortedGroups(map) {
  return [...map.values()].sort((a, b) => Math.abs(b.net) - Math.abs(a.net));
}

// ---------- 1. Analytics (base do painel) ----------
async function analyticsBreakdown(start, end, branches) {
  const filter = { startMovementDate: start, endMovementDate: end, branchCodeList: branches };
  const [movements, persons] = await Promise.all([
    totvsSearchAll("/api/totvsmoda/analytics/v2/fiscal-movement/search", filter),
    totvsSearchAll("/api/totvsmoda/analytics/v2/person-fiscal-movement/search", filter),
  ]);

  // mesma regra do painel para vendas entre empresas do grupo (lista fixa de CNPJs)
  const personMap = new Map(persons.map((p) => [p.code, p]));
  const isGroup = (code) => isGroupCnpj(personMap.get(code)?.cpfCnpj);

  const groups = new Map();
  for (const m of movements) {
    const model = m.operationModel ?? "(vazio)";
    const opCode = pick(m, ["operationCode", "operation"]);
    const opName = pick(m, ["operationName", "operationDescription"]);
    const cfop = pick(m, ["cfop", "cfopCode"]);
    const key = [model, opCode, cfop].join("|");
    const g =
      groups.get(key) ??
      { model, operationCode: opCode, operationName: opName, cfop, counted: COUNTED_MODELS.includes(model), lines: 0, quantity: 0, gross: 0, discount: 0, net: 0, groupNet: 0, branches: new Set() };
    g.lines += 1;
    g.quantity += num(m.quantity);
    g.gross += num(m.grossValue);
    g.discount += num(m.discountValue);
    g.net += num(m.netValue);
    if (isGroup(m.personCode)) g.groupNet += num(m.netValue);
    g.branches.add(m.branchCode);
    groups.set(key, g);
  }

  const rows = sortedGroups(groups).map((g) => ({ ...g, branches: [...g.branches].map(branchName) }));
  // o que o painel mostra hoje, com e sem as vendas do grupo
  const panel = { all: 0, clients: 0 };
  for (const g of rows) {
    if (!g.counted) continue;
    const sign = g.model === "SaleReturns" ? -1 : 1;
    panel.all += sign * g.net;
    panel.clients += sign * (g.net - g.groupNet);
  }
  return {
    lines: movements.length,
    fields: movements[0] ? Object.keys(movements[0]).sort() : [],
    rows,
    panel,
  };
}

// ---------- 2. Notas fiscais (operação + CFOP dos itens) ----------
async function invoicesPage(branchCode, start, end, page) {
  const r = await totvsCall("POST", "/api/totvsmoda/fiscal/v2/invoices/search", {
    filter: { branchCodeList: [branchCode], startIssueDate: `${start}T00:00:00`, endIssueDate: `${end}T23:59:59` },
    expand: "items,person",
    order: "issueDate",
    page,
    pageSize: 100,
  });
  if (r.status === 403) throw new Error("usuário de integração sem permissão no módulo Fiscal da TOTVS (403)");
  if (!r.ok) throw new Error(`filial ${branchCode}: HTTP ${r.status} ${r.text.slice(0, 200)}`);
  return r.json ?? {};
}

async function runLimited(tasks, limit) {
  const results = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, tasks.length) }, async () => {
      while (next < tasks.length) {
        const i = next++;
        results[i] = await tasks[i]();
      }
    })
  );
  return results;
}

async function invoiceBreakdown(start, end, branches) {
  const truncated = [];
  const firsts = await runLimited(branches.map((b) => () => invoicesPage(b, start, end, 1).then((r) => ({ b, r }))), CONCURRENCY);
  const extra = firsts.flatMap(({ b, r }) => {
    const total = num(r.totalPages) || 1;
    if (total > MAX_INVOICE_PAGES) truncated.push(branchName(b));
    return Array.from({ length: Math.min(total, MAX_INVOICE_PAGES) - 1 }, (_, i) => () => invoicesPage(b, start, end, i + 2));
  });
  const rest = await runLimited(extra, CONCURRENCY);
  const invoices = [...firsts.map((f) => f.r), ...rest].flatMap((p) => p.items ?? []);

  const groups = new Map();
  const notes = [];
  let sampleItem = null;
  for (const inv of invoices) {
    const status = pick(inv, ["invoiceStatus", "status"]) ?? "?";
    const opCode = pick(inv, ["operationCode"]);
    const opName = pick(inv, ["operatioName", "operationName", "operationDescription"]);
    const movement = pick(inv, ["movementType", "operationType", "invoiceType"]); // entrada/saída, se vier
    const items = inv.items ?? [];
    if (!sampleItem && items[0]) sampleItem = items[0];
    // um grupo por operação + CFOP do item (nota sem itens entra com CFOP da nota)
    // lista nota a nota (para achar uma diferença: nota, cliente, operação, CFOP)
    const doc = digits(pick(inv.person, ["personCpfCnpj", "cpfCnpj"]) ?? pick(inv, ["personCpfCnpj"]));
    notes.push({
      branch: branchName(inv.branchCode), date: String(pick(inv, ["issueDate", "invoiceDate"]) || "").slice(0, 10),
      invoice: pick(inv, ["invoiceCode", "invoiceNumber", "number"]), serie: pick(inv, ["serialCode", "serie"]) ?? "", status,
      movement, operationCode: opCode, operationName: opName,
      cfops: [...new Set(items.map((i) => pick(i, ["cfop", "cfopCode"])).filter(Boolean))],
      client: pick(inv.person, ["personName", "name"]) ?? pick(inv, ["personName"]) ?? String(inv.personCode ?? ""), doc, group: isGroupCnpj(doc),
      total: num(pick(inv, ["totalValue", "invoiceValue"])), items: items.reduce((t, i) => t + num(pick(i, ["netValue", "totalValue", "value"])), 0),
    });
    const parts = items.length ? items : [null];
    for (const item of parts) {
      const cfop = pick(item, ["cfop", "cfopCode"]) ?? pick(inv, ["cfop", "cfopCode"]) ?? "—";
      const key = [opCode, cfop, status].join("|");
      const g =
        groups.get(key) ??
        { operationCode: opCode, operationName: opName, movement, cfop, status, invoices: new Set(), quantity: 0, net: 0, branches: new Set() };
      g.invoices.add(`${inv.branchCode}|${pick(inv, ["invoiceCode", "invoiceNumber", "number"])}|${pick(inv, ["serialCode", "serie"])}`);
      g.branches.add(inv.branchCode);
      if (item) {
        g.quantity += num(pick(item, ["quantity"]));
        g.net += num(pick(item, ["netValue", "totalValue", "value"]));
      } else {
        g.net += num(pick(inv, ["totalValue", "invoiceValue", "productValue"]));
      }
      groups.set(key, g);
    }
  }
  const rows = sortedGroups(groups).map((g) => ({ ...g, invoices: g.invoices.size, branches: [...g.branches].map(branchName) }));
  return {
    invoices: invoices.length,
    truncated,
    fields: invoices[0] ? Object.keys(invoices[0]).sort() : [],
    itemFields: sampleItem ? Object.keys(sampleItem).sort() : [],
    rows,
    notes: notes.sort((x, y) => y.total - x.total),
  };
}

// start/end: "AAAA-MM-DD"; branch: código da filial ou "" (todas as permitidas)
export async function diagnoseSales({ start, end, branch, allowedBranches = null }) {
  const days = (new Date(end) - new Date(start)) / 86400000;
  if (!(days >= 0)) throw new Error("período inválido");
  if (days > 183) throw new Error("o diagnóstico aceita no máximo 6 meses por consulta");
  let branches = allowedBranches ? allowedBranches.map(Number) : ALL_BRANCH_CODES;
  if (branch) branches = branches.filter((b) => b === Number(branch));
  if (!branches.length) throw new Error("filial sem permissão");

  const [analytics, fiscal] = await Promise.allSettled([
    analyticsBreakdown(start, end, branches),
    invoiceBreakdown(start, end, branches),
  ]);
  return {
    period: { start, end },
    branches: branches.map(branchName),
    analytics: analytics.status === "fulfilled" ? analytics.value : { error: analytics.reason?.message || String(analytics.reason) },
    fiscal: fiscal.status === "fulfilled" ? fiscal.value : { error: fiscal.reason?.message || String(fiscal.reason) },
  };
}
