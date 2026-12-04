import { NextResponse } from "next/server";
import { notasExportRoute } from "@/lib/sales/notasExport";
import { renderPdf, renderDocx, renderXlsx } from "@/lib/sales/reportRender";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const opts = { fromQuery: true, prefix: "relatorio_vendas", heading: "Relatório de vendas" };
const ROUTES = {
  pdf: notasExportRoute("pdf", renderPdf, opts),
  docx: notasExportRoute("docx", renderDocx, opts),
  xlsx: notasExportRoute("xlsx", renderXlsx, opts),
};

export async function GET(request, { params }) {
  const route = ROUTES[params.fmt];
  if (!route) return NextResponse.json({ error: "formato inválido" }, { status: 404 });
  return route(request);
}
