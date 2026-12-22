import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { audit } from "@/lib/core/db";
import { checkCbsAccess } from "@/lib/estoque/cbsAccess";
import { getSnapshot } from "@/lib/estoque/cbsCredit";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const M = "#,##0.00";
const Q = "#,##0.000";
const U = "#,##0.0000";
const br = (iso) => String(iso).slice(0, 10).split("-").reverse().join("/");

function sheet(wb, name, cols, rows) {
  const ws = wb.addWorksheet(name);
  ws.columns = cols.map(([header, key, width, numFmt]) => ({ header, key, width, style: numFmt ? { numFmt } : undefined }));
  ws.getRow(1).font = { bold: true };
  ws.getRow(1).alignment = { wrapText: true, vertical: "middle" };
  ws.views = [{ state: "frozen", ySplit: 1 }];
  rows.forEach((r) => ws.addRow(r));
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };
  return ws;
}

export async function GET(_request, { params }) {
  const { user, error } = await checkCbsAccess();
  if (error) return error;
  const snap = await getSnapshot(params.id);
  if (!snap) return NextResponse.json({ error: "foto não encontrada" }, { status: 404 });
  await audit(user.id, "estoque", "cbs_exportar_excel", { id: snap.id });
  const p = snap.payload;

  const wb = new ExcelJS.Workbook();
  wb.creator = "Portal MM — Estoque";
  wb.created = new Date();

  const res = sheet(
    wb,
    "Resumo por grupo",
    [
      ["Grupo", "ref", 13], ["Descrição", "name", 38], ["Espécie", "unit", 7], ["Estoque (qtd)", "qty", 12, Q],
      ["Custo últ. compra", "cost", 11, U], ["Valor estoque", "value", 13, M], ["Coberto NF PJ (qtd)", "pjQty", 12, Q],
      ["Coberto NF PJ (R$)", "pjValue", 13, M], ["Coberto NF PF (qtd)", "pfQty", 12, Q], ["Coberto NF PF (R$)", "pfValue", 13, M],
      ["Importado (qtd)", "impQty", 10, Q], ["Importado (R$)", "impValue", 11, M], ["Sem NF (qtd)", "noNfQty", 11, Q],
      ["Sem NF (R$ a custo)", "noNfValue", 13, M], ["Crédito CBS 9,25%", "credit", 13, M], ["Parcela mensal (1/12)", "installment", 12, M],
    ],
    p.summary
  );
  const last = res.rowCount;
  res.addRow({});
  const tot = res.addRow({ ref: "TOTAL" });
  for (const col of ["F", "H", "J", "L", "N", "O", "P"]) {
    const c = tot.getCell(col);
    c.value = { formula: `SUM(${col}2:${col}${last})` };
    c.numFmt = M;
  }
  tot.font = { bold: true };

  sheet(
    wb,
    "Notas que cobrem o estoque",
    [
      ["Grupo em estoque", "ref", 13], ["Descrição", "name", 34], ["Origem", "origin", 11], ["Grupo na nota", "refNota", 13],
      ["NF", "nf", 9], ["Série", "serie", 5], ["Data NF", "date", 10, "dd/mm/yyyy"], ["Fornecedor", "supplier", 40],
      ["CNPJ/CPF", "doc", 16], ["Tipo", "kind", 9], ["Operação", "op", 8], ["Empresa", "branch", 7], ["Chave de acesso", "key", 46],
      ["Qtd na nota", "qtyNote", 11, Q], ["Qtd usada", "qtyUsed", 11, Q], ["Valor unit. nota", "unit", 11, U],
      ["Valor usado", "value", 12, M], ["Elegível", "eligible", 8], ["Crédito 9,25%", "credit", 11, M],
    ],
    p.detail.map((d) => ({ ...d, date: d.date ? new Date(d.date + "T12:00:00Z") : null, eligible: d.eligible ? "Sim" : "Não" }))
  );

  const pr = wb.addWorksheet("Premissas");
  pr.getColumn(1).width = 140;
  [
    "Crédito presumido de CBS sobre estoque (LC 214/2025, art. 381) — Martha Medeiros, Matriz",
    `Foto nº ${snap.id} · data-base ${br(snap.base_date)}${snap.official ? " (OFICIAL)" : " (PRÉVIA)"} · tirada em ${new Date(snap.taken_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })} (${snap.source})`,
    "Saldo físico (saldo 1) da Matriz no momento da foto; grupos 01 e 02 (matéria-prima); valor a custo de última compra",
    "Cobertura: notas de compra (op. 1101, 3101, 1103, 1104, 2103; Normal/Emitida) da mais recente para a mais antiga até cobrir a quantidade em estoque",
    "Grupo tinto (…T): primeiro notas do próprio grupo; o que faltar, sobra das notas do grupo sem tingir (a mesma quantidade não é usada duas vezes)",
    "Notas na TOTVS só a partir de abril/2025; estoque mais antigo fica 'Sem NF'",
    "Crédito calculado só sobre notas de PJ nacional, 9,25% do valor líquido do item na nota",
    "PF (CPF) e importados separados e SEM crédito — confirmar com o contador",
    "A CONFIRMAR COM O CONTADOR: base (ICMS/IPI), compras de PF, itens tintos/industrializados, bens com alíquota zero/isenção",
  ].forEach((t, i) => {
    const r = pr.addRow([t]);
    if (!i) r.font = { bold: true };
  });

  const buf = await wb.xlsx.writeBuffer();
  return new NextResponse(buf, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="credito-cbs-estoque-${String(snap.base_date).slice(0, 10)}-foto${snap.id}.xlsx"`,
    },
  });
}
