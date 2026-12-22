import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { audit } from "@/lib/core/db";
import { fetchRawMaterialReport } from "@/lib/totvs/rawMaterial";
import { checkRawMaterialAccess } from "@/lib/estoque/rawMaterialAccess";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const NUM = "#,##0.00";

// GET ?origem=PROPRIA|SEM TINGIR|SEM NF &busca=texto — mesmos filtros da tela
export async function GET(request) {
  const { user, error } = await checkRawMaterialAccess();
  if (error) return error;
  const sp = new URL(request.url).searchParams;
  const origem = sp.get("origem") || "";
  const busca = (sp.get("busca") || "").trim().toUpperCase().slice(0, 80);
  try {
    const data = await fetchRawMaterialReport();
    const rows = data.rows.filter(
      (r) =>
        (!origem || r.origin === origem) &&
        (!busca || [r.ref, r.name, r.supplier, r.supplierDoc, String(r.invoice ?? "")].some((v) => String(v || "").toUpperCase().includes(busca)))
    );
    await audit(user.id, "estoque", "exportar_excel_materia_prima", { origem, busca, linhas: rows.length });

    const wb = new ExcelJS.Workbook();
    wb.creator = "Portal MM — Estoque";
    wb.created = new Date();
    const ws = wb.addWorksheet("Estoque MP");
    ws.columns = [
      { header: "Grupo", key: "ref", width: 14 },
      { header: "Descrição", key: "name", width: 40 },
      { header: "Espécie", key: "unit", width: 8 },
      { header: "Físico", key: "qty", width: 12, style: { numFmt: NUM } },
      { header: "Custo última compra", key: "cost", width: 12, style: { numFmt: NUM } },
      { header: "Valor total", key: "value", width: 14, style: { numFmt: NUM } },
      { header: "Fornecedor", key: "supplier", width: 44 },
      { header: "CNPJ/CPF", key: "supplierDoc", width: 17 },
      { header: "NF entrada última", key: "invoice", width: 12 },
      { header: "Série", key: "serie", width: 6 },
      { header: "Data NF", key: "invoiceDate", width: 11, style: { numFmt: "dd/mm/yyyy" } },
      { header: "Operação", key: "operation", width: 9 },
      { header: "Empresa NF", key: "invoiceBranch", width: 10 },
      { header: "Origem", key: "origin", width: 12 },
    ];
    ws.getRow(1).font = { bold: true };
    ws.views = [{ state: "frozen", ySplit: 1 }];
    for (const r of rows) {
      ws.addRow({ ...r, invoiceDate: r.invoiceDate ? new Date(r.invoiceDate + "T12:00:00Z") : null });
    }
    const last = ws.rowCount;
    ws.autoFilter = { from: "A1", to: `N${last}` };
    ws.addRow({});
    const tot = ws.addRow({ ref: "TOTAL", value: { formula: `SUM(F2:F${last})`, result: rows.reduce((s, r) => s + r.value, 0) } });
    tot.font = { bold: true };

    const buf = await wb.xlsx.writeBuffer();
    const day = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
    return new NextResponse(buf, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="estoque-materia-prima-${day}.xlsx"`,
      },
    });
  } catch (e) {
    return NextResponse.json({ error: e.message || "Erro ao gerar o Excel" }, { status: 502 });
  }
}
