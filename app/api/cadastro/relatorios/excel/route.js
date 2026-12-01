import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { currentUser, canAccess } from "@/lib/core/auth";
import { audit } from "@/lib/core/db";
import { DIMENSIONS, loadReportData, completeness, pivot, detailRows } from "@/lib/cadastro/reports";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function sheet(wb, name, columns, rows) {
  const ws = wb.addWorksheet(name);
  ws.columns = columns;
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: "frozen", ySplit: 1, xSplit: 1 }];
  rows.forEach((r) => ws.addRow(r));
  return ws;
}

export async function GET(request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "não autenticado" }, { status: 401 });
  if (!canAccess(user, "cadastro", "view")) return NextResponse.json({ error: "sem acesso ao Cadastro" }, { status: 403 });
  try {
    const { searchParams } = new URL(request.url);
    const data = await loadReportData(searchParams.getAll("c"));
    const cols = data.collections.map((c) => c.code);
    await audit(user.id, "cadastro", "exportar_relatorio", { colecoes: cols });

    const wb = new ExcelJS.Workbook();
    wb.creator = "Portal MM";
    wb.created = new Date();

    // completude
    const comp = completeness(data);
    const cws = sheet(
      wb,
      "Completude",
      [
        { header: "Coleção", key: "code", width: 12 },
        { header: "Nome", key: "name", width: 22 },
        { header: "Referências", key: "refs", width: 12 },
        { header: "SKUs", key: "skus", width: 10 },
        ...DIMENSIONS.flatMap((t) => [
          { header: `% com ${t.name}`, key: `p${t.code}`, width: 12 },
          { header: `Sem ${t.name}`, key: `m${t.code}`, width: 11 },
        ]),
        { header: "Mistos", key: "mixed", width: 9 },
      ],
      [...comp.rows, comp.total].map((r) => ({
        code: r.code,
        name: r.name,
        refs: r.refs,
        skus: r.skus,
        mixed: r.mixed,
        ...Object.fromEntries(DIMENSIONS.flatMap((t) => [[`p${t.code}`, r.by[t.code].pct], [`m${t.code}`, r.by[t.code].missing]])),
      }))
    );
    DIMENSIONS.forEach((t) => (cws.getColumn(`p${t.code}`).numFmt = "0%"));
    cws.getRow(cws.rowCount).font = { bold: true };

    // cruzamentos (referências e SKUs) por família, linha, grupo e tipo
    const order = [104, 100, 101, 102];
    for (const code of order) {
      for (const metric of ["refs", "skus"]) {
        const pv = pivot(data, code, metric);
        const ws = sheet(
          wb,
          `${pv.type.name} - ${metric === "refs" ? "Refs" : "SKUs"}`,
          [
            { header: pv.type.name, key: "name", width: 26 },
            ...cols.map((c) => ({ header: c, key: c, width: 10 })),
            { header: "Total", key: "total", width: 10 },
            { header: "% do total", key: "share", width: 11 },
          ],
          [
            ...pv.rows.map((r) => ({ name: r.name, ...r.byCol, total: r.total, share: pv.grand ? r.total / pv.grand : 0 })),
            { name: "Total", ...pv.colTotals, total: pv.grand },
          ]
        );
        ws.getColumn("share").numFmt = "0.0%";
        ws.getRow(ws.rowCount).font = { bold: true };
      }
    }

    // detalhe, para quem quiser montar tabela dinâmica
    const det = sheet(
      wb,
      "Referências",
      [
        { header: "Coleção", key: "collection", width: 10 },
        { header: "Referência", key: "code", width: 14 },
        { header: "Nome", key: "name", width: 34 },
        { header: "Linha", key: "line", width: 16 },
        { header: "Grupo", key: "group", width: 16 },
        { header: "Tipo", key: "type", width: 16 },
        { header: "Família", key: "family", width: 20 },
        { header: "Valores mistos em", key: "mixed", width: 18 },
        { header: "Cores", key: "colors", width: 8 },
        { header: "SKUs", key: "skus", width: 8 },
      ],
      detailRows(data)
    );
    det.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: 10 } };

    const body = await wb.xlsx.writeBuffer();
    return new Response(body, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="cadastro_${cols.join("-") || "colecoes"}.xlsx"`,
      },
    });
  } catch (e) {
    return NextResponse.json({ error: e.message || String(e) }, { status: 500 });
  }
}
