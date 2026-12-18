import ExcelJS from "exceljs";
import { NextResponse } from "next/server";
import { currentUser } from "@/lib/core/auth";
import { getReconciliation, REASONS } from "@/lib/sales/reconcile";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(req) {
  const user = await currentUser();
  if (!user || user.role !== "admin") return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const sp = new URL(req.url).searchParams;
  const start = sp.get("start"), end = sp.get("end");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start || "") || !/^\d{4}-\d{2}-\d{2}$/.test(end || "")) return NextResponse.json({ error: "período inválido" }, { status: 400 });
  const r = await getReconciliation({ start, end });
  const wb = new ExcelJS.Workbook();
  const money = "R$ #,##0.00";
  const head = (ws) => {
    ws.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF587589" } };
    ws.views = [{ state: "frozen", ySplit: 1 }];
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: ws.columnCount } };
  };
  const ws1 = wb.addWorksheet("Notas com diferença");
  ws1.columns = [
    { header: "Motivo", key: "motivo", width: 30 }, { header: "Loja", key: "loja", width: 14 }, { header: "Nota", key: "nota", width: 10 },
    { header: "Tipo", key: "tipo", width: 11 }, { header: "Emissão", key: "data", width: 11 }, { header: "Operação", key: "op", width: 10 },
    { header: "Cliente", key: "cliente", width: 38 }, { header: "Por notas", key: "vp", width: 14, style: { numFmt: money } },
    { header: "TOTVS", key: "vt", width: 14, style: { numFmt: money } }, { header: "Vendedora na nota", key: "vn", width: 32 },
    { header: "Vendedor TOTVS", key: "vtv", width: 32 }, { header: "Ambíguo", key: "amb", width: 9 },
  ];
  for (const i of r.items)
    ws1.addRow({ motivo: REASONS[i.motivo].label, loja: i.lojaNome, nota: i.nota, tipo: i.tipo, data: i.data.split("-").reverse().join("/"), op: i.op, cliente: i.cliente, vp: i.valorPortal, vt: i.valorTotvs, vn: i.vendPortal, vtv: i.vendTotvs, amb: i.ambiguo ? "sim" : "" });
  head(ws1);
  const ws2 = wb.addWorksheet("Por vendedora");
  ws2.columns = [
    { header: "Vendedora", key: "n", width: 36 }, { header: "Por notas", key: "p", width: 15, style: { numFmt: money } },
    { header: "Movimento TOTVS", key: "t", width: 17, style: { numFmt: money } }, { header: "Diferença", key: "d", width: 15, style: { numFmt: money } },
    { header: "Motivo", key: "m", width: 80 },
  ];
  for (const s of r.sellers)
    ws2.addRow({ n: s.name, p: s.portal, t: s.totvs, d: s.diff, m: Object.entries(s.motivos).filter(([, v]) => Math.abs(v) >= 1).map(([k, v]) => `${REASONS[k].label}: ${v.toFixed(2)}`).join(" · ") });
  head(ws2);
  const buf = await wb.xlsx.writeBuffer();
  return new NextResponse(buf, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="conferencia_totvs_${start}_a_${end}.xlsx"`,
    },
  });
}
