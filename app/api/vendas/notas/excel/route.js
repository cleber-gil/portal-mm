import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { currentUser, canAccess } from "@/lib/core/auth";
import { visibleBranches } from "@/lib/core/access";
import { audit } from "@/lib/core/db";
import { getInvoiceReport, payLabel } from "@/lib/sales/invoiceReport";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const MONEY = '"R$" #,##0.00';
const FILTERS = ["start", "end", "loja", "vend", "op", "pag", "uf", "cid", "cli", "prod"];

function sheet(wb, name, columns, rows) {
  const ws = wb.addWorksheet(name);
  ws.columns = columns.map(([header, key, width, fmt]) => ({ header, key, width: width || 14, style: fmt ? { numFmt: fmt } : undefined }));
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: "frozen", ySplit: 1 }];
  rows.forEach((r) => ws.addRow(r));
  return ws;
}

export async function GET(request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "não autenticado" }, { status: 401 });
  if (!canAccess(user, "vendas", "read")) return NextResponse.json({ error: "sem acesso ao Painel de Vendas" }, { status: 403 });

  const sp = new URL(request.url).searchParams;
  const f = Object.fromEntries(FILTERS.map((k) => [k, (sp.get(k) || "").trim()]));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.start) || !/^\d{4}-\d{2}-\d{2}$/.test(f.end) || f.start > f.end) {
    return NextResponse.json({ error: "período inválido" }, { status: 400 });
  }
  try {
    await audit(user.id, "vendas", "exportar_excel_notas", f);
    const r = await getInvoiceReport({ ...f, showCompany: sp.get("empresa") === "1", allowedBranches: visibleBranches(user), withNotes: true });

    const wb = new ExcelJS.Workbook();
    wb.creator = "Portal MM — Painel de Vendas";
    wb.created = new Date();

    const t = r.total;
    const filtros = Object.entries(f).filter(([k, v]) => v && k !== "start" && k !== "end");
    const resumo = sheet(wb, "Resumo", [["Item", "item", 32], ["Valor", "valor", 22]], [
      { item: "Período", valor: `${f.start.split("-").reverse().join("/")} a ${f.end.split("-").reverse().join("/")}` },
      ...filtros.map(([k, v]) => ({ item: `Filtro: ${k}`, valor: v })),
      { item: "Venda líquida", valor: t.liq },
      { item: "Venda bruta", valor: t.bruto },
      { item: "Devoluções", valor: -t.dev },
      { item: "Nº de vendas", valor: t.vendas },
      { item: "Ticket médio", valor: t.ticket },
      { item: "Clientes", valor: t.clientes },
      { item: "Peças (líq.)", valor: t.pecas },
      ...(r.goal ? [{ item: "Meta", valor: r.goal.total }, { item: "% da meta", valor: `${(r.goal.pct * 100).toFixed(1)}%` }] : []),
      { item: "Operações de venda", valor: r.config.opsVenda.join(", ") },
      { item: "Operações de devolução", valor: r.config.opsDevolucao.join(", ") },
    ]);
    const moneyItems = new Set(["Venda líquida", "Venda bruta", "Devoluções", "Ticket médio", "Meta"]);
    resumo.eachRow((row) => {
      if (moneyItems.has(row.getCell(1).value)) row.getCell(2).numFmt = MONEY;
    });

    sheet(wb, "Vendedoras", [
      ["Vendedora", "name", 40], ["Loja", "branch", 18], ["Líquido", "liq", 16, MONEY],
      ["Meta", "meta", 16, MONEY], ["% meta", "pctMeta", 10, "0.0%"], ["Falta", "falta", 16, MONEY], ["Bruto", "bruto", 16, MONEY],
      ["Devoluções", "devNeg", 16, MONEY], ["Vendas", "vendas", 10], ["Ticket", "ticket", 14, MONEY], ["Clientes", "clientes", 10], ["Peças", "pecas", 10],
    ], r.ranking.map((x) => ({ ...x, devNeg: -x.dev, meta: x.meta || null })));

    sheet(wb, "Lojas", [
      ["Loja", "name", 24], ["Líquido", "liq", 16, MONEY], ["Bruto", "bruto", 16, MONEY], ["Devoluções", "devNeg", 16, MONEY],
      ["Vendas", "vendas", 10], ["Ticket", "ticket", 14, MONEY], ["Clientes", "clientes", 10], ["Peças", "pecas", 10],
    ], r.byBranch.map((x) => ({ ...x, devNeg: -x.dev })));

    sheet(wb, "Clientes", [
      ["Cliente", "name", 40], ["CPF/CNPJ", "doc", 20], ["Cidade", "city", 24], ["Líquido", "liq", 16, MONEY],
      ["Compras", "vendas", 10], ["Devoluções", "devNeg", 16, MONEY], ["Vendedora", "seller", 36],
    ], r.byClient.map((x) => ({ ...x, devNeg: -x.dev })));

    sheet(wb, "Produtos", [["Referência", "k", 16], ["Produto", "name", 44], ["Qtd", "qtd", 10], ["Valor líquido", "liq", 16, MONEY]], r.byProduct);
    sheet(wb, "Pagamentos", [["Forma", "name", 32], ["Valor", "valor", 16, MONEY], ["Vendas", "notas", 10]], r.byPayment);
    sheet(wb, "Operações", [["Tipo", "type", 12], ["Código", "code", 10], ["Operação", "name", 50], ["Notas", "notas", 10], ["Valor", "valor", 16, MONEY]],
      r.byOperation.map((o) => ({ ...o, valor: o.type === "Devolução" ? -o.dev : o.bruto })));

    sheet(wb, "Notas", [
      ["Loja", "lojaNome", 18], ["Nota", "nota", 10], ["Série", "serie", 8], ["Emissão", "emissao", 12], ["Tipo", "tipo", 11],
      ["Operação", "opTxt", 40], ["Cliente", "cliNome", 36], ["CPF/CNPJ", "cliDoc", 20], ["Cidade", "cidade", 20], ["UF", "uf", 6],
      ["Valor", "valorSin", 14, MONEY], ["Peças", "qtd", 8], ["Vendedora", "vendNome", 36], ["Pagamento", "pagTxt", 36],
    ], r.notes.map((n) => ({
      ...n,
      tipo: n.t === "d" ? "Devolução" : "Venda",
      opTxt: `${n.op}${n.opNome ? ` · ${n.opNome}` : ""}`,
      valorSin: n.t === "d" ? -n.valor : n.valor,
      emissao: n.emissao.split("-").reverse().join("/"),
      pagTxt: [...new Set((n.pags || []).map(payLabel))].join(", "),
    })));

    const body = await wb.xlsx.writeBuffer();
    return new Response(body, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="vendas_notas_${f.start}_a_${f.end}.xlsx"`,
      },
    });
  } catch (e) {
    return NextResponse.json({ error: e.message || String(e) }, { status: 500 });
  }
}
