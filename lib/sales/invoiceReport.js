// Relatório de vendas por notas fiscais: carrega (com cache no banco) e agrega no servidor.
import { getOrRefresh } from "../core/cache";
import { fetchInvoiceSales, fetchSellerNames, fetchBranches } from "../totvs/invoiceSales";
import { ALL_BRANCH_CODES, BRANCHES } from "../config/branches";
import { getSalesConfig } from "./invoiceConfig";
import { GROUP_NAME_RE } from "./report";
import { fetchSellerIndex, applySellerIndex, fetchOrderSellers, applyOrderSellers } from "./sellerMatch";

const TODAY = () => new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10); // horário de Brasília

// nome curto da filial: "MEDEIROS ... - TANGARA" -> "TANGARA"; sem sufixo (razão social), usa o nome do portal
export function shortBranch(name, code) {
  const m = /\s-\s*([^-]+)$/.exec(String(name || ""));
  if (m) return m[1].trim();
  const known = BRANCHES.find((b) => b.code === Number(code));
  if (known) return known.name.toUpperCase();
  return name || `Empresa ${code}`;
}

// formas de pagamento em português (mesmo rótulo do app antigo)
const PAY_PT = {
  Invoice: "Faturado / boleto", CreditCard: "Cartão de crédito", DebitCard: "Cartão de débito", Credev: "Crédito de devolução",
  Advance: "Adiantamento", Pix: "PIX", PIX: "PIX", Money: "Dinheiro", Cash: "Dinheiro", Check: "Cheque", Cheque: "Cheque",
  Voucher: "Vale", GiftCard: "Vale-presente", Bonus: "Bônus",
};
export function payLabel(p) {
  const t = String(p.tipo || "").trim();
  const base = t && !/^\d+$/.test(t) ? PAY_PT[t] || t : p.portador || `Tipo ${t || "?"}`;
  return p.bandeira ? `${base} · ${p.bandeira}` : base;
}
const lower = (s) => String(s || "").toLowerCase();

export function monthsBetween(start, end) {
  const out = [];
  let [y, m] = start.split("-").map(Number);
  const [yf, mf] = end.split("-").map(Number);
  while (y < yf || (y === yf && m <= mf)) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    if (++m > 12) {
      m = 1;
      y++;
    }
  }
  return out;
}

export const isCompanyDoc = (doc) => String(doc || "").replace(/\D/g, "").length === 14;

// vendas entre matriz e filiais (cliente é empresa do grupo): mesma regra do Painel de vendas —
// nome do grupo ou mesma raiz de CNPJ (8 primeiros dígitos) de uma filial / empresa do grupo
const cnpjRoot = (d) => {
  const x = String(d || "").replace(/\D/g, "");
  return x.length === 14 ? x.slice(0, 8) : "";
};
export function groupDetector(notes, branches = []) {
  const roots = new Set(branches.map((b) => cnpjRoot(b.doc)).filter(Boolean));
  for (const n of notes) if (GROUP_NAME_RE.test(n.cliNome || "")) roots.add(cnpjRoot(n.cliDoc));
  roots.delete("");
  return (n) => GROUP_NAME_RE.test(n.cliNome || "") || roots.has(cnpjRoot(n.cliDoc));
}

// período inteiro, todas as filiais (o recorte por usuário/filtro é feito depois, em memória)
async function loadPeriod(start, end, config, branchCodes) {
  const key = `notas4:${start}:${end}:${config.opsVenda.join(",")}:${config.opsDevolucao.join(",")}:${branchCodes.join(",")}`;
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
    // vendedor igual ao do relatório da TOTVS (inclui ATACADO / PRONTA ENTREGA, que não têm CPF)
    let sellerMatch = { byOrder: 0, byIndex: 0, error: "" };
    let idx = { index: {}, names: {} };
    try {
      idx = await fetchSellerIndex(start, end, branchCodes);
    } catch (e) {
      sellerMatch.error = e.message || String(e);
    }
    try {
      const orders = await fetchOrderSellers(notes.flatMap((n) => n.ped || []), branchCodes);
      // vendedor do pedido que tem CPF ainda sem nome no cache de nomes
      const novos = [...new Set(Object.values(orders).map((o) => o.doc).filter((d) => d && !names[d]))];
      if (novos.length) Object.assign(names, await fetchSellerNames(novos).catch(() => ({})));
      sellerMatch.byOrder = applyOrderSellers(notes, orders, idx.names, names);
    } catch (e) {
      sellerMatch.error = [sellerMatch.error, e.message || String(e)].filter(Boolean).join(" · ");
    }
    sellerMatch.byIndex = applySellerIndex(notes, idx, names);
    sellerMatch.pedidosAchados = notes.filter((n) => n.fromOrder).length;
    return { notes, names, namesError, sellerMatch, loadedAt: new Date().toISOString() };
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

// filtros: { start, end, loja, vend, op, pag, uf, cid, cli, prod, showCompany, allowedBranches (null = todas) }
// cli/prod: texto livre (cliente: nome ou CPF/CNPJ; produto: referência ou nome)
export async function getInvoiceReport({
  start, end, loja = "", vend = "", op = "", pag = "", uf = "", cid = "", cli = "", prod = "",
  showCompany = false, allowedBranches = null, withNotes = false,
}) {
  const config = await getSalesConfig();
  const { branches: allBranches } = await fetchBranches();
  const allowed = allowedBranches ? new Set(allowedBranches.map(Number)) : null;
  const branches = allBranches.filter((b) => !allowed || allowed.has(b.code));
  const branchNames = Object.fromEntries(allBranches.map((b) => [b.code, shortBranch(b.name, b.code)]));
  // busca sempre o conjunto completo de filiais (um cache só para todos os usuários)
  const allCodes = allBranches.length ? allBranches.map((b) => b.code) : ALL_BRANCH_CODES;
  const data = await loadPeriod(start, end, config, allCodes);

  const names = data.names || {};
  const digitsOf = (d) => String(d || "").replace(/\D/g, "");
  // empresas do grupo aparecem com o mesmo nome; o final do CNPJ diferencia
  const sellerName = (doc) => {
    if (!doc) return "(sem vendedora)";
    const n = names[doc] || `Doc. ${doc}`;
    return isCompanyDoc(doc) ? `${n} · CNPJ …${digitsOf(doc).slice(-6)}` : n;
  };

  // vendas entre matriz e filiais ficam fora de tudo (detecção com o período inteiro, antes do recorte)
  const isGroup = groupDetector(data.notes, allBranches);
  const grupo = { notas: 0, liq: 0 };
  const visible = data.notes
    .filter((n) => !allowed || allowed.has(n.loja))
    .filter((n) => {
      if (!isGroup(n)) return true;
      grupo.notas += 1;
      grupo.liq += n.t === "d" ? -n.valor : n.valor;
      return false;
    })
    .map((n) => ({ ...n, payLabels: [...new Set((n.pags || []).map(payLabel))], city: n.cidade ? `${n.cidade}/${n.uf}` : "" }));
  const cliTxt = lower(cli).trim();
  const cliDigits = digitsOf(cli);
  const prodTxt = lower(prod).trim();
  const filtered = visible.filter(
    (n) =>
      (!loja || String(n.loja) === String(loja)) &&
      (!vend || (vend === "-" ? !n.vend : n.vend === vend)) &&
      (!op || String(n.op) === String(op)) &&
      (!pag || n.payLabels.includes(pag)) &&
      (!uf || n.uf === uf) &&
      (!cid || n.city === cid) &&
      (!cliTxt || lower(n.cliNome).includes(cliTxt) || (cliDigits.length >= 3 && digitsOf(n.cliDoc).includes(cliDigits))) &&
      (!prodTxt || (n.itens || []).some((i) => lower(`${i.ref} ${i.nome}`).includes(prodTxt)))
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

  const geo = (keyFn) =>
    groupBy(filtered, keyFn)
      .map((g) => ({ ...plain(g), name: g.k }))
      .sort((a, b) => b.liq - a.liq);
  const byUf = geo((n) => n.uf || "—");
  const byCity = geo((n) => n.city).slice(0, 100);

  // pagamentos: só vendas, valor de cada forma
  const payMap = new Map();
  for (const n of filtered) {
    if (n.t !== "v") continue;
    for (const p of n.pags || []) {
      const k = payLabel(p);
      const a = payMap.get(k) || { k, name: k, valor: 0, notas: new Set() };
      a.valor += p.valor;
      a.notas.add(`${n.loja}|${n.serie}|${n.nota}`);
      payMap.set(k, a);
    }
  }
  const byPayment = [...payMap.values()].map((a) => ({ ...a, notas: a.notas.size })).sort((a, b) => b.valor - a.valor);

  // clientes: vendedora principal = quem mais vendeu para ele no período
  const clientInfo = new Map();
  for (const n of filtered) {
    const k = n.cli ?? n.cliDoc ?? n.cliNome;
    const c = clientInfo.get(k) || { name: n.cliNome, doc: n.cliDoc, city: n.city, sellers: {} };
    if (n.t === "v" && n.vend) c.sellers[n.vend] = (c.sellers[n.vend] || 0) + n.valor;
    clientInfo.set(k, c);
  }
  const byClient = groupBy(filtered, (n) => n.cli ?? n.cliDoc ?? n.cliNome)
    .map((g) => {
      const c = clientInfo.get(g.k) || {};
      const [mainSeller] = Object.entries(c.sellers || {}).sort((a, b) => b[1] - a[1])[0] || [];
      return { ...plain(g), name: c.name, doc: c.doc, city: c.city, seller: mainSeller ? sellerName(mainSeller) : "" };
    })
    .sort((a, b) => b.liq - a.liq);

  // produtos: itens das notas filtradas; devolução abate
  const prodMap = new Map();
  for (const n of filtered) {
    const s = n.t === "d" ? -1 : 1;
    for (const i of n.itens || []) {
      if (prodTxt && !lower(`${i.ref} ${i.nome}`).includes(prodTxt)) continue;
      const a = prodMap.get(i.ref) || { k: i.ref, name: i.nome, qtd: 0, liq: 0 };
      a.qtd += s * i.qtd;
      a.liq += s * i.liq;
      prodMap.set(i.ref, a);
    }
  }
  const byProduct = [...prodMap.values()].sort((a, b) => b.liq - a.liq);

  const uniq = (fn) => [...new Set(visible.map(fn).filter((x) => x !== "" && x != null))];
  const payOptions = [...new Set(visible.flatMap((n) => n.payLabels))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const ufOptions = uniq((n) => n.uf).sort();
  const cityOptions = uniq((n) => n.city).sort((a, b) => a.localeCompare(b, "pt-BR"));

  const sellerOptions = [...new Set(visible.map((n) => n.vend).filter(Boolean))]
    .map((d) => ({ code: d, name: sellerName(d), company: isCompanyDoc(d) }))
    .sort((a, b) => a.company - b.company || a.name.localeCompare(b.name, "pt-BR"));
  const opOptions = [...new Map(visible.map((n) => [String(n.op), `${n.op} · ${n.opNome || (n.t === "d" ? "devolução" : "venda")}`])).entries()]
    .map(([code, name]) => ({ code, name }))
    .sort((a, b) => Number(a.code) - Number(b.code));

  // ---------- metas (por mês e documento da vendedora) ----------
  const months = monthsBetween(start, end);
  const goalOf = (doc) => months.reduce((s, m) => s + Number(config.metas?.[m]?.[doc] || 0), 0);
  const today = TODAY();
  // projeção só quando o período é o mês corrente, do dia 1 até hoje
  const projectable = start === `${today.slice(0, 7)}-01` && end === today;
  const daysInMonth = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0)).getUTCDate();
  const project = (liq) => (projectable ? (liq / Number(today.slice(8, 10))) * daysInMonth : null);
  for (const r of ranking) {
    const meta = goalOf(r.k);
    r.meta = meta;
    r.pctMeta = meta ? r.liq / meta : null;
    r.falta = meta ? Math.max(0, meta - r.liq) : null;
    r.projPct = meta && projectable ? project(r.liq) / meta : null;
  }
  const goalTotal = vend
    ? goalOf(vend)
    : months.reduce((s, m) => s + Object.values(config.metas?.[m] || {}).reduce((a, b) => a + Number(b || 0), 0), 0);
  let goal = null;
  if (goalTotal) {
    // compara só o que vendeu quem tem meta no período
    const real = filtered.reduce((s, n) => s + (goalOf(n.vend) > 0 ? (n.t === "d" ? -n.valor : n.valor) : 0), 0);
    const proj = project(real);
    goal = { total: goalTotal, real, pct: real / goalTotal, projPct: proj != null ? proj / goalTotal : null };
  }

  return {
    period: { start, end },
    config: { opsVenda: config.opsVenda, opsDevolucao: config.opsDevolucao },
    goal,
    hasGoals: ranking.some((r) => r.meta > 0),
    projectable,
    branches: branches.map((b) => ({ code: b.code, name: branchNames[b.code] })),
    sellerOptions,
    opOptions,
    payOptions,
    ufOptions,
    cityOptions,
    total,
    ranking,
    rankingTotal,
    byBranch,
    byDay,
    byOperation,
    byUf,
    byCity,
    byPayment,
    byClient,
    byProduct,
    notesCount: filtered.length,
    grupo,
    ...(withNotes
      ? {
          notes: filtered.map((n) => ({
            ...n,
            lojaNome: branchNames[n.loja] || String(n.loja),
            vendNome: n.vend ? sellerName(n.vend) : "",
          })),
        }
      : {}),
    loadedAt: data.loadedAt,
    refreshing: !!data.refreshing,
    namesError: data.namesError || "",
    sellerMatch: { ...(data.sellerMatch || {}), comPedido: data.notes.filter((n) => n.ped?.length).length, total: data.notes.length },
  };
}

// vendedoras para a tela de metas: as que venderam no mês + as que já têm meta nele
export async function sellersForGoals(month, allowedBranches = null) {
  const config = await getSalesConfig();
  const today = TODAY();
  const start = `${month}-01`;
  const last = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);
  const end = last > today ? today : last;
  const goals = config.metas?.[month] || {};
  let ranking = [];
  let names = {};
  let error = "";
  if (start <= today) {
    try {
      const r = await getInvoiceReport({ start, end, allowedBranches });
      ranking = r.ranking.filter((x) => x.k !== "-" && !x.company);
      names = Object.fromEntries(r.sellerOptions.map((o) => [o.code, o.name]));
    } catch (e) {
      error = e.message || String(e);
    }
  }
  const byDoc = new Map(ranking.map((x) => [x.k, x]));
  const docs = new Set([...byDoc.keys(), ...Object.keys(goals)]);
  const list = [...docs].map((doc) => ({
    doc,
    name: byDoc.get(doc)?.name || names[doc] || `Doc. ${doc}`,
    branch: byDoc.get(doc)?.branch || "",
    liq: byDoc.get(doc)?.liq || 0,
    meta: goals[doc] || null,
  }));
  list.sort((a, b) => a.branch.localeCompare(b.branch, "pt-BR") || a.name.localeCompare(b.name, "pt-BR"));
  return { month, list, error, hasPrevious: !!Object.keys(config.metas?.[prevMonth(month)] || {}).length };
}

export function prevMonth(month) {
  let [y, m] = month.split("-").map(Number);
  if (--m < 1) {
    m = 12;
    y--;
  }
  return `${y}-${String(m).padStart(2, "0")}`;
}
