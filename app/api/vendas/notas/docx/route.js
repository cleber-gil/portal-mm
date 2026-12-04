import { notasExportRoute } from "@/lib/sales/notasExport";
import { renderDocx } from "@/lib/sales/reportRender";

export const dynamic = "force-dynamic";
export const maxDuration = 300;
export const GET = notasExportRoute("docx", renderDocx);
