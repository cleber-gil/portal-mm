// "Minhas vendas" da vendedora: notas da carteira dela (clientes vinculadas no CRM) + notas que ela atendeu.
// Mesma base do "Por notas fiscais" (operações configuradas, sem vendas entre empresas do grupo).
// A meta compara só o que ela atendeu, igual ao ranking de vendedoras.
import { getInvoiceReport, monthsBetween } from "./invoiceReport";
import { getSalesConfig } from "./invoiceConfig";
import { cpfDigits } from "../core/access";
import { getCarteira } from "../crm/painel";

const TODAY = () => new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);

// período em pedaços de um mês (cada mês fica no cache separado; mês fechado quase não muda)
function monthChunks(start, end) {
  const out = [];
  let cur = start;
  while (cur <= end) {
    const [y, m] = cur.split("-").map(Number);
    const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    const e = last < end ? last : end;
    out.push([cur, e]);
    cur = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
  }
  return out;
}

// carrega os meses em paralelo (2 por vez, para não sobrecarregar a TOTVS) até o limite de tempo; o que não der tempo continua
// carregando para o cache e a tela pede para atualizar (a Vercel corta a função em 60 s)
async function loadNotes(start, end, budgetMs = 40_000) {
  const chunks = monthChunks(start, end);
  const t0 = Date.now();
  const results = new Array(chunks.length).fill(null);
  let next = 0;
  const worker = async () => {
    while (next < chunks.length && Date.now() - t0 < budgetMs) {
      const i = next++;
      const [s, e] = chunks[i];
      results[i] = await getInvoiceReport({ start: s, end: e, withNotes: true }).catch((err) => ({ error: err.message || String(err) }));
    }
  };
  const timer = new Promise((r) => setTimeout(r, budgetMs));
  await Promise.race([Promise.all([worker(), worker()]), timer]);
  const notes = [];
  const pendentes = [];
  let erro = "";
  results.forEach((r, i) => {
    if (r?.notes) notes.push(...r.notes);
    else {
      pendentes.push(chunks[i][0].slice(0, 7));
      if (r?.error) erro = r.error;
    }
  });
  return { notes, pendentes, erro };
}

export async function getSellerReport(user, { start, end }) {
  const cpf = user.seller;
  let carteira = null;
  let carteiraError = "";
  const [rep, cart, config] = await Promise.all([
    loadNotes(start, end),
    getCarteira(user).catch((e) => {
      carteiraError = e.message || String(e);
      return null;
    }),
    getSalesConfig(),
  ]);
  if (cart) carteira = new Set(cart);

  const notas = [];
  for (const n of rep.notes) {
    const minha = cpfDigits(n.vend) === cpf;
    const daCarteira = !!carteira && n.cli != null && carteira.has(Number(n.cli));
    if (!minha && !daCarteira) continue;
    notas.push({
      emissao: n.emissao,
      nota: n.nota,
      loja: n.lojaNome,
      cliente: n.cliNome || "",
      // ficha no CRM só para cliente da carteira dela
      codigo: daCarteira ? Number(n.cli) : null,
      valor: n.t === "d" ? -n.valor : n.valor,
      devolucao: n.t === "d",
      pecas: n.t === "d" ? -n.qtd : n.qtd,
      origem: minha && daCarteira ? "ambas" : minha ? "atendida" : "carteira",
      outraVendedora: minha ? "" : n.vendNome || "(sem vendedora)",
    });
  }
  notas.sort((a, b) => b.emissao.localeCompare(a.emissao) || String(b.nota).localeCompare(String(a.nota)));

  const soma = (f) => notas.filter(f).reduce((s, n) => s + n.valor, 0);
  const vendas = notas.filter((n) => !n.devolucao);
  const total = {
    liq: soma(() => true),
    atendidas: soma((n) => n.origem !== "carteira"),
    carteiraOutras: soma((n) => n.origem === "carteira"),
    vendas: vendas.length,
    clientes: new Set(vendas.map((n) => n.cliente)).size,
    pecas: notas.reduce((s, n) => s + n.pecas, 0),
  };
  total.ticket = total.vendas ? vendas.reduce((s, n) => s + n.valor, 0) / total.vendas : 0;

  // meta do período (soma dos meses), pelo documento dela
  const metaDoMes = (m) => {
    const metas = config.metas?.[m] || {};
    const k = Object.keys(metas).find((d) => cpfDigits(d) === cpf);
    return k ? Number(metas[k]) || 0 : 0;
  };
  const metaTotal = monthsBetween(start, end).reduce((s, m) => s + metaDoMes(m), 0);
  let meta = null;
  if (metaTotal) {
    const hoje = TODAY();
    const projetavel = start === `${hoje.slice(0, 7)}-01` && end === hoje;
    const diasMes = new Date(Date.UTC(Number(hoje.slice(0, 4)), Number(hoje.slice(5, 7)), 0)).getUTCDate();
    const proj = projetavel ? (total.atendidas / Number(hoje.slice(8, 10))) * diasMes : null;
    meta = {
      valor: metaTotal,
      real: total.atendidas,
      pct: total.atendidas / metaTotal,
      falta: Math.max(0, metaTotal - total.atendidas),
      projPct: proj != null ? proj / metaTotal : null,
    };
  }

  return { period: { start, end }, total, meta, notas, carteiraError, pendentes: rep.pendentes, erroTotvs: rep.erro };
}
