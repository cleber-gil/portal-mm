import { notasExportRoute } from "@/lib/sales/notasExport";
import { renderPdf } from "@/lib/sales/reportRender";

export const dynamic = "force-dynamic";
export const maxDuration = 300;
export const GET = notasExportRoute("pdf", renderPdf);
