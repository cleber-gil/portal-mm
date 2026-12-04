// Relatórios do Painel por notas fiscais (PDF, Word, Excel): blocos em tabelas, mesmos filtros da tela.
import { NextResponse } from "next/server";
import { currentUser, canAccess } from "../core/auth";
import { visibleBranches } from "../core/access";
import { audit } from "../core/db";
import { getInvoiceReport } from "./invoiceReport";
import { classifyCodes } from "../totvs/classify";

export const FILTERS = ["start", "end", "loja", "vend", "op", "pag", "uf", "cid", "cli", "prod"];
const FILTER_NAMES = { loja: "Loja", vend: "Vendedora", op: "Operação", pag: "Pagamento", uf: "UF", cid: "Cidade", cli: "Cliente", prod: "Produto" };

const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const BRL2 = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const NUM = new Intl.NumberFormat("pt-BR");
export const m0 = (v) => BRL.format(Number(v) || 0);
export const m2 = (v) => BRL2.format(Number(v) || 0);
export const n0 = (v) => NUM.format(Number(v) || 0);
const pctTxt = (v) => (v == null ? "–" : `${(v * 100).toFixed(1).replace(".", ",")}%`);
const br = (iso) => iso.split("-").reverse().join("/");

// colunas: h = cabeçalho, get = valor cru, kind = text | money | int | pct, w = peso da largura
const txt = (h, get, w = 2) => ({ h, get, w, kind: "text" });
const money = (h, get, w = 1.2) => ({ h, get, w, kind: "money" });
const int = (h, get, w = 0.8) => ({ h, get, w, kind: "int" });
const pct = (h, get, w = 0.8) => ({ h, get, w, kind: "pct" });
export const display = (c, row, i) => {
  const v = c.get(row, i);
  if (c.kind === "money") return v == null ? "–" : m0(v);
  if (c.kind === "int") return v == null ? "–" : n0(v);
  if (c.kind === "pct") return pctTxt(v);
  return v == null ? "" : String(v);
};

export const BLOCKS = [
  { id: "vendedoras", label: "Por vendedora (ranking e meta)" },
  { id: "lojas", label: "Por loja" },
  { id: "dia", label: "Venda por dia" },
  { id: "produtos", label: "Produtos vendidos (ranking)" },
  { id: "linha", label: "Por linha" },
  { id: "colecao", label: "Por coleção" },
  { id: "familia", label: "Por família" },
  { id: "clientes", label: "Por cliente" },
  { id: "pagamento", label: "Formas de pagamento" },
  { id: "cidade", label: "Por cidade" },
  { id: "uf", label: "Por UF" },
];
export const NOTAS_BLOCKS = ["vendedoras", "lojas", "pagamento", "cidade", "uf", "clientes", "produtos"];
const NEEDS_CLASS = new Set(["produtos", "linha", "colecao", "familia"]);

// itens das notas somados por produto, com linha/coleção/família; devolução abate
async function productData(notes, prodTxt) {
  const map = new Map();
  for (const n of notes) {
    const s = n.t === "d" ? -1 : 1;
    for (const i of n.itens || []) {
      if (prodTxt && !`${i.ref} ${i.nome}`.toLowerCase().includes(prodTxt)) continue;
      const a = map.get(i.ref) || { k: i.ref, name: i.nome, qtd: 0, liq: 0 };
      a.qtd += s * i.qtd;
      a.liq += s * i.liq;
      map.set(i.ref, a);
    }
  }
  const products = [...map.values()];
  const { map: cls, error } = await classifyCodes(products.map((p) => p.k));
  for (const p of products) Object.assign(p, cls.get(String(p.k)) || { linha: "Sem linha", familia: "Sem família", colecao: "Sem coleção" });
  products.sort((a, b) => b.liq - a.liq);
  const totalLiq = products.reduce((s, p) => s + p.liq, 0);
  const group = (key) => {
    const g = new Map();
    for (const p of products) {
      const a = g.get(p[key]) || { name: p[key], refs: 0, qtd: 0, liq: 0 };
      a.refs += 1; a.qtd += p.qtd; a.liq += p.liq;
      g.set(p[key], a);
    }
    return [...g.values()].map((a) => ({ ...a, share: totalLiq ? a.liq / totalLiq : null })).sort((a, b) => b.liq - a.liq);
  };
  return { products, byLinha: group("linha"), byColecao: group("colecao"), byFamilia: group("familia"), error };
}

const groupCols = (label) => [txt(label, (x) => x.name, 3), int("Refs.", (x) => x.refs), int("Peças", (x) => x.qtd), money("Valor líquido", (x) => x.liq, 1.4), pct("% do total", (x) => x.share)];

export async function buildReport(r, f, blocks, { title = "Relatório de vendas por notas fiscais" } = {}) {
  const t = r.total;
  const filtros = FILTERS.filter((k) => k !== "start" && k !== "end" && f[k]).map((k) => `${FILTER_NAMES[k]}: ${f[k]}`);
  const kpis = [
    ["Venda líquida", m0(t.liq)],
    ["Venda bruta", m0(t.bruto)],
    ["Devoluções", t.dev ? m0(-t.dev) : "R$ 0"],
    ["Nº de vendas", n0(t.vendas)],
    ["Ticket médio", t.vendas ? m2(t.ticket) : "–"],
    ["Clientes", n0(t.clientes)],
    ["Peças (líq.)", n0(t.pecas)],
    ...(r.goal ? [["Meta", `${m0(r.goal.total)} · ${pctTxt(r.goal.pct)}`]] : []),
  ];
  const want = new Set(blocks);
  const pd = [...want].some((b) => NEEDS_CLASS.has(b)) ? await productData(r.notes || [], (f.prod || "").toLowerCase()) : null;
  const notes = [];
  if (pd?.error) notes.push(`Linha/família indisponíveis agora (${pd.error.slice(0, 120)}).`);

  const all = {
    vendedoras: { title: "Por vendedora", cols: [int("#", (x, i) => i + 1, 0.4), txt("Vendedora", (x) => x.name, 3), txt("Loja", (x) => x.branch, 1.4), money("Líquido", (x) => x.liq), money("Meta", (x) => x.meta || null), pct("% meta", (x) => (x.meta ? x.liq / x.meta : null)), int("Vendas", (x) => x.vendas), money("Ticket", (x) => x.ticket, 1.1), int("Clientes", (x) => x.clientes), int("Peças", (x) => x.pecas, 0.7)], rows: r.ranking },
    lojas: { title: "Por loja", cols: [txt("Loja", (x) => x.name), money("Líquido", (x) => x.liq), money("Bruto", (x) => x.bruto), money("Devoluções", (x) => (x.dev ? -x.dev : null)), int("Vendas", (x) => x.vendas), money("Ticket", (x) => x.ticket, 1), int("Clientes", (x) => x.clientes), int("Peças", (x) => x.pecas)], rows: r.byBranch },
    dia: { title: "Venda por dia", cols: [txt("Dia", (x) => br(x.k), 1), money("Líquido", (x) => x.liq), money("Bruto", (x) => x.bruto), int("Vendas", (x) => x.vendas), int("Peças", (x) => x.pecas)], rows: r.byDay },
    produtos: pd && { title: "Produtos vendidos", note: `${n0(pd.products.length)} referências${pd.products.length > 300 ? " · top 300 (o Excel traz todas)" : ""} · devolução abate`, cols: [int("#", (x, i) => i + 1, 0.4), txt("Ref.", (x) => x.k, 1.2), txt("Produto", (x) => x.name, 3.4), txt("Linha", (x) => x.linha, 1.3), txt("Coleção", (x) => x.colecao, 1), txt("Família", (x) => x.familia, 1.4), int("Qtd", (x) => x.qtd, 0.6), money("Valor líq.", (x) => x.liq)], rows: pd.products, limit: 300 },
    linha: pd && { title: "Por linha", cols: groupCols("Linha"), rows: pd.byLinha },
    colecao: pd && { title: "Por coleção", cols: groupCols("Coleção"), rows: pd.byColecao },
    familia: pd && { title: "Por família", cols: groupCols("Família"), rows: pd.byFamilia },
    clientes: { title: "Por cliente", note: `${n0(r.byClient.length)} clientes${r.byClient.length > 300 ? " · top 300 (o Excel traz todos)" : ""}`, cols: [txt("Cliente", (x) => x.name, 3), txt("CPF/CNPJ", (x) => x.doc, 1.4), txt("Cidade", (x) => x.city, 1.6), money("Líquido", (x) => x.liq), int("Compras", (x) => x.vendas), money("Devol.", (x) => (x.dev ? -x.dev : null), 1), txt("Vendedora", (x) => x.seller, 2.2)], rows: r.byClient, limit: 300 },
    pagamento: { title: "Formas de pagamento", cols: [txt("Forma", (x) => x.name, 3), money("Valor", (x) => x.valor, 1.4), int("Vendas", (x) => x.notas, 1)], rows: r.byPayment },
    cidade: { title: "Por cidade", note: "até 100 cidades", cols: [txt("Cidade", (x) => x.name, 3), money("Líquido", (x) => x.liq, 1.4), int("Vendas", (x) => x.vendas, 1), int("Clientes", (x) => x.clientes, 1)], rows: r.byCity },
    uf: { title: "Por UF", cols: [txt("UF", (x) => x.name, 1), money("Líquido", (x) => x.liq, 1.4), int("Vendas", (x) => x.vendas, 1), int("Clientes", (x) => x.clientes, 1)], rows: r.byUf },
  };
  return {
    title: "Painel de Vendas — Martha Medeiros",
    heading: title,
    subtitle: [`Período: ${br(f.start)} a ${br(f.end)}`, ...filtros].join(" · "),
    generated: `Gerado em ${new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })} · Portal MM`,
    notes,
    kpis,
    sections: BLOCKS.map((b) => b.id).filter((id) => want.has(id) && all[id]).map((id) => all[id]),
  };
}

export const CT = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

// rota de exportação: blocks fixos (painel por notas) ou vindos de ?b=... (relatório completo)
export function notasExportRoute(ext, render, { defaultBlocks = NOTAS_BLOCKS, fromQuery = false, prefix = "vendas_notas", heading } = {}) {
  return async function GET(request) {
    const user = await currentUser();
    if (!user) return NextResponse.json({ error: "não autenticado" }, { status: 401 });
    if (!canAccess(user, "vendas", "read")) return NextResponse.json({ error: "sem acesso ao Painel de Vendas" }, { status: 403 });
    const sp = new URL(request.url).searchParams;
    const f = Object.fromEntries(FILTERS.map((k) => [k, (sp.get(k) || "").trim()]));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.start) || !/^\d{4}-\d{2}-\d{2}$/.test(f.end) || f.start > f.end) {
      return NextResponse.json({ error: "período inválido" }, { status: 400 });
    }
    const valid = new Set(BLOCKS.map((b) => b.id));
    const blocks = fromQuery ? sp.getAll("b").filter((b) => valid.has(b)) : defaultBlocks;
    if (!blocks.length) return NextResponse.json({ error: "escolha pelo menos um bloco" }, { status: 400 });
    try {
      await audit(user.id, "vendas", `exportar_${ext}_${prefix}`, { ...f, blocks });
      const r = await getInvoiceReport({ ...f, showCompany: sp.get("empresa") === "1", allowedBranches: visibleBranches(user), withNotes: blocks.some((b) => NEEDS_CLASS.has(b)) });
      const rep = await buildReport(r, f, blocks, heading ? { title: heading } : undefined);
      const body = await render(rep);
      return new Response(body, {
        status: 200,
        headers: { "Content-Type": CT[ext], "Content-Disposition": `attachment; filename="${prefix}_${f.start}_a_${f.end}.${ext}"` },
      });
    } catch (e) {
      return NextResponse.json({ error: e.message || String(e) }, { status: 500 });
    }
  };
}
