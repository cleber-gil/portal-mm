// Relatório de vendas por notas fiscais: carrega (com cache no banco) e agrega no servidor.
import { getOrRefresh } from "../core/cache";
import { fetchInvoiceSales, fetchSellerNames, fetchBranches } from "../totvs/invoiceSales";
import { ALL_BRANCH_CODES } from "../config/branches";
import { getSalesConfig } from "./invoiceConfig";

const TODAY = () => new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10); // horário de Brasília

// nome curto da filial: "MM INDUSTRIA ... - TANGARA" -> "TANGARA"
export function shortBranch(name, code) {
  const m = /-\s*([^-]+)$/.exec(String(name || ""));
  return m ? m[1].trim() : name || `Empresa ${code}`;
}

export const isCompanyDoc = (doc) => String(doc || "").replace(/\D/g, "").length === 14;

// período inteiro, todas as filiais (o recorte por usuário/filtro é feito depois, em memória)
async function loadPeriod(start, end, config, branchCodes) {
  const key = `notas:${start}:${end}:${config.opsVenda.join(",")}:${config.opsDevolucao.join(",")}:${branchCodes.join(",")}`;
  // período que inclui hoje muda o tempo todo; período fechado quase nunca
  const maxAge = end >= TODAY() ? 10 * 60 * 1000 : 12 * 3600 * 1000;
  return getOrRefresh(key, maxAge, async () => {
    const notes = await fetchInvoiceSales({
      start,
      end,
      branches: branchCodes,
      opsVenda: config.opsVenda,
      opsDevolucao: config.opsDevolucao,
    });
    const docs = [...new Set(notes.map((n) => n.vend).filter(Boolean))];
    let names = {};
    let namesError = "";
    try {
      names = await fetchSellerNames(docs);
    } catch (e) {
      namesError = e.message || String(e);
    }
    return { notes, names, namesError, loadedAt: new Date().toISOString() };
  });
}

function newGroup(k) {
  return { k, liq: 0, bruto: 0, dev: 0, vendas: 0, pecas: 0, clientes: new Set(), lojas: {} };
}
function addNote(g, n) {
  const s = n.t === "d" ? -1 : 1;
  g.liq += s * n.valor;
  g.pecas += s * n.qtd;
  if (s > 0) {
    g.bruto += n.valor;
    g.vendas += 1;
    g.clientes.add(n.cli ?? n.cliDoc ?? n.cliNome);
  } else {
    g.dev += n.valor;
  }
  g.lojas[n.loja] = (g.lojas[n.loja] || 0) + 1;
}
function groupBy(notes, keyFn) {
  const map = new Map();
  for (const n of notes) {
    const k = keyFn(n);
    if (k == null || k === "") continue;
    if (!map.has(k)) map.set(k, newGroup(k));
    addNote(map.get(k), n);
  }
  return [...map.values()];
}
function plain(g) {
  const { clientes, ...rest } = g;
  return { ...rest, clientes: clientes.size, ticket: g.vendas ? g.bruto / g.vendas : 0 };
}

// filtros: { start, end, loja, vend, op, showCompany, allowedBranches (null = todas) }
export async function getInvoiceReport({ start, end, loja = "", vend = "", op = "", showCompany = false, allowedBranches = null }) {
  const config = await getSalesConfig();
  const { branches: allBranches } = await fetchBranches();
  const allowed = allowedBranches ? new Set(allowedBranches.map(Number)) : null;
  const branches = allBranches.filter((b) => !allowed || allowed.has(b.code));
  const branchNames = Object.fromEntries(allBranches.map((b) => [b.code, shortBranch(b.name, b.code)]));
  // busca sempre o conjunto completo de filiais (um cache só para todos os usuários)
  const allCodes = allBranches.length ? allBranches.map((b) => b.code) : ALL_BRANCH_CODES;
  const data = await loadPeriod(start, end, config, allCodes);

  const names = data.names || {};
  const sellerName = (doc) => (doc ? names[doc] || `Doc. ${doc}` : "(sem vendedora)");

  const visible = data.notes.filter((n) => !allowed || allowed.has(n.loja));
  const filtered = visible.filter(
    (n) =>
      (!loja || String(n.loja) === String(loja)) &&
      (!vend || (vend === "-" ? !n.vend : n.vend === vend)) &&
      (!op || String(n.op) === String(op))
  );

  const total = plain(groupBy(filtered, () => "total")[0] || newGroup("total"));

  const ranking = groupBy(filtered, (n) => n.vend || "-")
    .filter((g) => showCompany || (g.k !== "-" && !isCompanyDoc(g.k)))
    .map((g) => {
      const [mainBranch] = Object.entries(g.lojas).sort((a, b) => b[1] - a[1])[0] || [];
      return { ...plain(g), name: g.k === "-" ? "(sem vendedora)" : sellerName(g.k), company: isCompanyDoc(g.k), branch: branchNames[mainBranch] || mainBranch || "" };
    })
    .sort((a, b) => b.liq - a.liq);
  const rankingTotal = ranking.reduce((s, r) => s + r.liq, 0);

  const byBranch = groupBy(filtered, (n) => String(n.loja))
    .map((g) => ({ ...plain(g), name: branchNames[g.k] || g.k }))
    .sort((a, b) => b.liq - a.liq);

  const byDay = groupBy(filtered, (n) => n.emissao)
    .map(plain)
    .sort((a, b) => a.k.localeCompare(b.k));

  // operações encontradas (para conferir e filtrar)
  const byOperation = groupBy(filtered, (n) => `${n.t}|${n.op}`)
    .map((g) => {
      const [t, code] = g.k.split("|");
      const sample = filtered.find((n) => n.t === t && String(n.op) === code);
      return { ...plain(g), type: t === "d" ? "Devolução" : "Venda", code, name: sample?.opNome || "", notas: Object.values(g.lojas).reduce((a, b) => a + b, 0) };
    })
    .sort((a, b) => b.bruto + b.dev - (a.bruto + a.dev));

  const sellerOptions = [...new Set(visible.map((n) => n.vend).filter(Boolean))]
    .map((d) => ({ code: d, name: sellerName(d), company: isCompanyDoc(d) }))
    .sort((a, b) => a.company - b.company || a.name.localeCompare(b.name, "pt-BR"));
  const opOptions = [...new Map(visible.map((n) => [String(n.op), `${n.op} · ${n.opNome || (n.t === "d" ? "devolução" : "venda")}`])).entries()]
    .map(([code, name]) => ({ code, name }))
    .sort((a, b) => Number(a.code) - Number(b.code));

  return {
    period: { start, end },
    config: { opsVenda: config.opsVenda, opsDevolucao: config.opsDevolucao },
    branches: branches.map((b) => ({ code: b.code, name: branchNames[b.code] })),
    sellerOptions,
    opOptions,
    total,
    ranking,
    rankingTotal,
    byBranch,
    byDay,
    byOperation,
    notesCount: filtered.length,
    loadedAt: data.loadedAt,
    refreshing: !!data.refreshing,
    namesError: data.namesError || "",
  };
}
