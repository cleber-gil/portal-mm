// Conferência TOTVS: explica por que o "Por notas" (notas fiscais) não bate com o movimento da TOTVS
// (Analytics fiscal-movement, mesma base do Analítico e do relatório COMR011).
// Liga notas e movimento pela chave loja + cliente + data + operação e classifica cada diferença.
import { getOrRefresh } from "../core/cache";
import { totvsSearchAll } from "../totvs/client";
import { fetchBranches } from "../totvs/invoiceSales";
import { ALL_BRANCH_CODES } from "../config/branches";
import { getSalesConfig } from "./invoiceConfig";
import { loadPeriod, groupDetector, shortBranch, isCompanyDoc } from "./invoiceReport";

const TODAY = () => new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);
const day = (d) => String(d || "").slice(0, 10);
const keyOf = (loja, cli, data, op) => `${Number(loja)}|${cli}|${day(data)}|${Number(op)}`;
const r2 = (v) => Math.round(v * 100) / 100;
const TOL = 1; // diferença abaixo de R$ 1 = arredondamento

export const REASONS = {
  fora: { label: "Operação fora do Analítico", hint: "A nota existe e conta no Por notas, mas a operação não é Venda/Devolução no movimento da TOTVS (ex.: venda futura 5923/1923)." },
  semMov: { label: "Nota sem movimento na TOTVS", hint: "Nota no Por notas sem nenhuma linha no movimento com a mesma loja, cliente, data e operação." },
  semNota: { label: "Movimento sem nota no Portal", hint: "Linha no movimento da TOTVS sem nota correspondente no Por notas (operação não configurada no Por notas ou nota cancelada)." },
  valor: { label: "Valor diferente", hint: "Nota e movimento existem, mas os valores não batem (desconto, frete ou itens diferentes)." },
  vendedor: { label: "Vendedor diferente", hint: "O total bate, mas a nota está com uma vendedora e a TOTVS conta para outra." },
  semCpf: { label: "Nota sem CPF de vendedor", hint: "A nota não tem CPF de vendedor (ATACADO, PRONTA ENTREGA…). O Portal usa o vendedor do movimento da TOTVS." },
};

// movimento da TOTVS agregado por chave: { k: { a: {sellerCode: valor±}, o: valor de outros modelos } }
async function loadMoves(start, end, branches) {
  const key = `conf1:${start}:${end}:${branches.join(",")}`;
  const maxAge = end >= TODAY() ? 10 * 60 * 1000 : 12 * 3600 * 1000;
  return getOrRefresh(key, maxAge, async () => {
    const filter = { startMovementDate: start, endMovementDate: end, branchCodeList: branches };
    const opt = (p) => ({ errorPrefix: `request_failed ${p}` });
    const P1 = "/api/totvsmoda/analytics/v2/fiscal-movement/search";
    const P2 = "/api/totvsmoda/analytics/v2/seller-fiscal-movement/search";
    const [moves, sellers] = await Promise.all([totvsSearchAll(P1, filter, opt(P1)), totvsSearchAll(P2, filter, opt(P2)).catch(() => [])]);
    const byKey = {};
    for (const m of moves) {
      const k = keyOf(m.branchCode, m.personCode, m.movementDate, m.operationCode);
      const e = (byKey[k] ||= { a: {}, o: 0 });
      const v = Math.abs(Number(m.netValue) || 0);
      if (m.operationModel === "Sales" || m.operationModel === "SaleReturns") {
        const s = m.sellerCode == null ? "-" : String(m.sellerCode);
        e.a[s] = r2((e.a[s] || 0) + (m.operationModel === "Sales" ? v : -v));
      } else {
        e.o = r2(e.o + v);
        e.om = m.operationModel || "";
      }
    }
    const names = {};
    for (const s of sellers) {
      const code = s.code ?? s.sellerCode;
      if (code != null && s.name) names[String(code)] = String(s.name).trim();
    }
    return { byKey, names };
  });
}

// código do vendedor TOTVS -> CPF, pelas notas em que os dois aparecem juntos (um CPF por código)
function codeToDoc(notes) {
  const votes = {};
  for (const n of notes) {
    const cpf = n.vendNota === undefined ? n.vend : n.vendNota;
    if (n.tv && cpf) ((votes[n.tv] ||= {})[cpf] = (votes[n.tv][cpf] || 0) + 1);
  }
  const pairs = [];
  for (const [code, v] of Object.entries(votes)) for (const [cpf, c] of Object.entries(v)) pairs.push([code, cpf, c]);
  pairs.sort((a, b) => b[2] - a[2]);
  const map = {}, used = new Set();
  for (const [code, cpf] of pairs) {
    if (map[code] || used.has(cpf)) continue;
    map[code] = cpf;
    used.add(cpf);
  }
  return map;
}

export async function getReconciliation({ start, end }) {
  const config = await getSalesConfig();
  const { branches: allBranches } = await fetchBranches();
  const codes = allBranches.length ? allBranches.map((b) => b.code) : ALL_BRANCH_CODES;
  const branchName = Object.fromEntries(allBranches.map((b) => [b.code, shortBranch(b.name, b.code)]));
  const [data, mv] = await Promise.all([loadPeriod(start, end, config, codes), loadMoves(start, end, codes)]);

  // vendas entre matriz e filiais ficam fora dos dois lados
  const isGroup = groupDetector(data.notes, allBranches);
  const groupCli = new Set();
  const notes = [];
  for (const n of data.notes) {
    if (isGroup(n)) groupCli.add(String(n.cli));
    else notes.push(n);
  }
  const docOf = codeToDoc(data.notes);
  const names = data.names || {};
  // vendedor: chave única (CPF, ou cod:X para quem não tem CPF) e nome
  const sellerKeyOfCode = (code) => (code === "-" ? "-" : docOf[code] || `cod:${code}`);
  const sellerName = (k) => {
    if (!k || k === "-") return "(sem vendedor)";
    if (k.startsWith("cod:")) return names[k] || mv.names[k.slice(4)] || `Vendedor ${k.slice(4)}`;
    return names[k] || `Doc. ${k}`;
  };

  // lado Portal por chave
  const nByKey = {};
  for (const n of notes) {
    const k = keyOf(n.loja, n.cli, n.emissao, n.op);
    (nByKey[k] ||= []).push(n);
  }
  // operações que existem como Venda/Devolução no movimento do período; as outras ficam fora do Analítico
  const opsNoMov = new Set();
  for (const [k, e] of Object.entries(mv.byKey)) if (Object.keys(e.a).length) opsNoMov.add(k.split("|")[3]);
  const keys = new Set([...Object.keys(nByKey), ...Object.keys(mv.byKey).filter((k) => !groupCli.has(k.split("|")[1]))]);

  const sellers = {}; // k -> { portal, totvs, motivos: {reason: valor} }
  const S = (k) => (sellers[k] ||= { k, portal: 0, totvs: 0, motivos: {} });
  const bridge = { fora: {}, semMov: 0, semNota: 0, valor: 0 };
  const items = [];
  let totalPortal = 0, totalTotvs = 0;
  const opName = {};

  for (const k of keys) {
    const ns = nByKey[k] || [];
    const m = mv.byKey[k];
    const [loja, cli, data_, op] = k.split("|");
    const nVal = r2(ns.reduce((s, n) => s + (n.t === "d" ? -n.valor : n.valor), 0));
    const aMap = m?.a || {};
    const aVal = r2(Object.values(aMap).reduce((s, v) => s + v, 0));
    totalPortal += nVal;
    totalTotvs += aVal;
    for (const n of ns) if (n.opNome) opName[op] = n.opNome;

    // categoria da chave (diferença de total)
    const diff = r2(nVal - aVal);
    let cat = "";
    if (Math.abs(diff) >= TOL) {
      if (!Object.keys(aMap).length && ns.length) cat = m?.o || !opsNoMov.has(op) ? "fora" : "semMov";
      else if (!ns.length) cat = "semNota";
      else cat = "valor";
      if (cat === "fora") bridge.fora[op] = r2((bridge.fora[op] || 0) + diff);
      else bridge[cat] = r2(bridge[cat] + diff);
    }

    // por vendedor: Portal (n.vend) × TOTVS (sellerCode do movimento)
    const pS = {}, tS = {};
    for (const n of ns) {
      const sk = n.vend || "-";
      pS[sk] = (pS[sk] || 0) + (n.t === "d" ? -n.valor : n.valor);
    }
    for (const [code, v] of Object.entries(aMap)) {
      const sk = sellerKeyOfCode(code);
      tS[sk] = (tS[sk] || 0) + v;
    }
    let vendDiv = false;
    for (const sk of new Set([...Object.keys(pS), ...Object.keys(tS)])) {
      const p = pS[sk] || 0, t = tS[sk] || 0;
      const s = S(sk);
      s.portal += p;
      s.totvs += t;
      const c = r2(p - t);
      if (Math.abs(c) < 0.01) continue;
      const reason = cat || "vendedor";
      if (!cat && Math.abs(c) >= TOL) vendDiv = true;
      s.motivos[reason] = r2((s.motivos[reason] || 0) + c);
    }

    // linhas da lista
    const totvsTop = Object.entries(tS).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).map(([sk]) => sellerName(sk));
    const base = { loja: Number(loja), lojaNome: branchName[loja] || loja, data: data_, op: Number(op), vendTotvs: totvsTop.join(" / ") };
    if (!ns.length) {
      if (cat) items.push({ ...base, nota: "", tipo: aVal < 0 ? "Devolução" : "Venda", cliente: `Cód. ${cli}`, valorPortal: 0, valorTotvs: aVal, vendPortal: "", motivo: cat });
      continue;
    }
    for (const n of ns) {
      const semCpf = n.vendNota !== undefined && !n.vendNota;
      const motivo = cat || (vendDiv ? "vendedor" : semCpf ? "semCpf" : "");
      if (!motivo) continue;
      items.push({
        ...base,
        nota: n.nota,
        tipo: n.t === "d" ? "Devolução" : "Venda",
        cliente: n.cliNome,
        valorPortal: n.t === "d" ? -n.valor : n.valor,
        valorTotvs: ns.length === 1 ? aVal : null,
        vendPortal: semCpf ? `(sem CPF) → ${sellerName(n.vend)}` : sellerName(n.vend),
        motivo,
        ambiguo: Object.keys(aMap).length > 1,
      });
    }
  }

  const sellerRows = Object.values(sellers)
    .map((s) => ({ ...s, portal: r2(s.portal), totvs: r2(s.totvs), diff: r2(s.portal - s.totvs), name: sellerName(s.k), empresa: isCompanyDoc(s.k) }))
    .filter((s) => Math.abs(s.portal) >= 0.01 || Math.abs(s.totvs) >= 0.01)
    .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff) || b.portal - a.portal);

  items.sort((a, b) => a.motivo.localeCompare(b.motivo) || a.loja - b.loja || a.data.localeCompare(b.data) || String(a.nota).localeCompare(String(b.nota)));

  return {
    start,
    end,
    totalTotvs: r2(totalTotvs),
    totalPortal: r2(totalPortal),
    bridge: {
      fora: Object.entries(bridge.fora).map(([op, v]) => ({ op: Number(op), nome: opName[op] || "", valor: v })).sort((a, b) => b.valor - a.valor),
      semMov: bridge.semMov,
      semNota: bridge.semNota,
      valor: bridge.valor,
    },
    sellers: sellerRows,
    items,
    loadedAt: data.loadedAt,
  };
}
