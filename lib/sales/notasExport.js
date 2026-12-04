// Exportação do Painel por notas fiscais em PDF e Word: mesmas seções da tela, em tabelas.
import { NextResponse } from "next/server";
import { currentUser, canAccess } from "../core/auth";
import { visibleBranches } from "../core/access";
import { audit } from "../core/db";
import { getInvoiceReport } from "./invoiceReport";

export const FILTERS = ["start", "end", "loja", "vend", "op", "pag", "uf", "cid", "cli", "prod"];
const FILTER_NAMES = { loja: "Loja", vend: "Vendedora", op: "Operação", pag: "Pagamento", uf: "UF", cid: "Cidade", cli: "Cliente", prod: "Produto" };

const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const BRL2 = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const NUM = new Intl.NumberFormat("pt-BR");
export const m0 = (v) => BRL.format(Number(v) || 0);
export const m2 = (v) => BRL2.format(Number(v) || 0);
export const n0 = (v) => NUM.format(Number(v) || 0);
const br = (iso) => iso.split("-").reverse().join("/");

// seções do relatório: { title, note?, cols: [[cabeçalho, fn, peso, numérico?]], rows }
export function buildSections(r, f) {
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
    ...(r.goal ? [["Meta", `${m0(r.goal.total)} · ${(r.goal.pct * 100).toFixed(1)}%`]] : []),
  ];
  const sections = [
    {
      title: "Ranking de vendedoras",
      cols: [["#", (x, i) => i + 1, 0.4, 1], ["Vendedora", (x) => x.name, 3], ["Loja", (x) => x.branch, 1.4], ["Líquido", (x) => m0(x.liq), 1.3, 1],
        ["Meta", (x) => (x.meta ? m0(x.meta) : "–"), 1.2, 1], ["% meta", (x) => (x.meta ? `${((x.liq / x.meta) * 100).toFixed(0)}%` : "–"), 0.8, 1],
        ["Vendas", (x) => n0(x.vendas), 0.8, 1], ["Ticket", (x) => m0(x.ticket), 1.1, 1], ["Clientes", (x) => n0(x.clientes), 0.8, 1], ["Peças", (x) => n0(x.pecas), 0.7, 1]],
      rows: r.ranking,
    },
    { title: "Por loja", cols: [["Loja", (x) => x.name, 2], ["Líquido", (x) => m0(x.liq), 1.2, 1], ["Bruto", (x) => m0(x.bruto), 1.2, 1], ["Devoluções", (x) => (x.dev ? m0(-x.dev) : "–"), 1.2, 1], ["Vendas", (x) => n0(x.vendas), 0.8, 1], ["Ticket", (x) => m0(x.ticket), 1, 1], ["Peças", (x) => n0(x.pecas), 0.8, 1]], rows: r.byBranch },
    { title: "Formas de pagamento", cols: [["Forma", (x) => x.name, 3], ["Valor", (x) => m0(x.valor), 1.4, 1], ["Vendas", (x) => n0(x.notas), 1, 1]], rows: r.byPayment },
    { title: "Por cidade", note: "até 100 cidades", cols: [["Cidade", (x) => x.name, 3], ["Líquido", (x) => m0(x.liq), 1.4, 1], ["Vendas", (x) => n0(x.vendas), 1, 1], ["Clientes", (x) => n0(x.clientes), 1, 1]], rows: r.byCity },
    { title: "Por UF", cols: [["UF", (x) => x.name, 1], ["Líquido", (x) => m0(x.liq), 1.4, 1], ["Vendas", (x) => n0(x.vendas), 1, 1], ["Clientes", (x) => n0(x.clientes), 1, 1]], rows: r.byUf },
    { title: "Clientes", note: `${n0(r.byClient.length)} clientes · top 100`, cols: [["Cliente", (x) => x.name, 3], ["Cidade", (x) => x.city, 1.8], ["Líquido", (x) => m0(x.liq), 1.2, 1], ["Compras", (x) => n0(x.vendas), 0.8, 1], ["Devol.", (x) => (x.dev ? m0(-x.dev) : "–"), 1, 1], ["Vendedora", (x) => x.seller, 2.4]], rows: r.byClient.slice(0, 100) },
    { title: "Ranking de produtos", note: "top 150 · devolução abate", cols: [["#", (x, i) => i + 1, 0.4, 1], ["Ref.", (x) => x.k, 1.2], ["Produto", (x) => x.name, 4], ["Qtd", (x) => n0(x.qtd), 0.7, 1], ["Valor líq.", (x) => m0(x.liq), 1.2, 1]], rows: r.byProduct.slice(0, 150) },
  ];
  return {
    title: "Painel de Vendas — Martha Medeiros",
    subtitle: [`Período: ${br(f.start)} a ${br(f.end)}`, ...filtros].join(" · "),
    generated: `Gerado em ${new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })} · Portal MM`,
    kpis,
    sections,
  };
}

export const CT = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

export function notasExportRoute(ext, build) {
  return async function GET(request) {
    const user = await currentUser();
    if (!user) return NextResponse.json({ error: "não autenticado" }, { status: 401 });
    if (!canAccess(user, "vendas", "read")) return NextResponse.json({ error: "sem acesso ao Painel de Vendas" }, { status: 403 });
    const sp = new URL(request.url).searchParams;
    const f = Object.fromEntries(FILTERS.map((k) => [k, (sp.get(k) || "").trim()]));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.start) || !/^\d{4}-\d{2}-\d{2}$/.test(f.end) || f.start > f.end) {
      return NextResponse.json({ error: "período inválido" }, { status: 400 });
    }
    try {
      await audit(user.id, "vendas", `exportar_${ext}_notas`, f);
      const r = await getInvoiceReport({ ...f, showCompany: sp.get("empresa") === "1", allowedBranches: visibleBranches(user) });
      const body = await build(buildSections(r, f));
      return new Response(body, {
        status: 200,
        headers: { "Content-Type": CT[ext], "Content-Disposition": `attachment; filename="vendas_notas_${f.start}_a_${f.end}.${ext}"` },
      });
    } catch (e) {
      return NextResponse.json({ error: e.message || String(e) }, { status: 500 });
    }
  };
}
