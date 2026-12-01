import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { currentUser, canAccess } from "@/lib/core/auth";
import { audit } from "@/lib/core/db";
import { CLASSIFICATION_TYPES } from "@/lib/totvs/products";
import { listChanges, parseFilters, summarize, SOURCES } from "@/lib/cadastro/history";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const TZ = "America/Sao_Paulo";
// data/hora local como Date "ingênua" para o Excel não deslocar o fuso
function localDate(d) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date(d))
      .map((x) => [x.type, x.value])
  );
  return new Date(Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second));
}

function sheet(wb, name, columns, rows) {
  const ws = wb.addWorksheet(name);
  ws.columns = columns;
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: "frozen", ySplit: 1 }];
  rows.forEach((r) => ws.addRow(r));
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
  return ws;
}

export async function GET(request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "não autenticado" }, { status: 401 });
  if (!canAccess(user, "cadastro", "view")) return NextResponse.json({ error: "sem acesso ao Cadastro" }, { status: 403 });
  try {
    const { searchParams } = new URL(request.url);
    const { form, query } = parseFilters((k) => searchParams.get(k));
    const rows = await listChanges({ ...query, limit: 20000 });
    const typeName = Object.fromEntries(CLASSIFICATION_TYPES.map((t) => [t.code, t.name]));
    const s = summarize(rows, typeName);
    await audit(user.id, "cadastro", "exportar_historico", form);

    const wb = new ExcelJS.Workbook();
    wb.creator = "Portal MM";
    wb.created = new Date();

    const det = sheet(
      wb,
      "Alterações",
      [
        { header: "Data/hora", key: "at", width: 17 },
        { header: "Usuário", key: "user", width: 22 },
        { header: "Referência", key: "ref", width: 14 },
        { header: "Coleção", key: "col", width: 9 },
        { header: "Classificação", key: "type", width: 13 },
        { header: "Antes", key: "from", width: 22 },
        { header: "Depois", key: "to", width: 22 },
        { header: "Origem", key: "source", width: 22 },
        { header: "Status", key: "status", width: 12 },
        { header: "Erro", key: "error", width: 40 },
      ],
      rows.map((r) => ({
        at: localDate(r.created_at),
        user: r.user_name,
        ref: r.reference_code,
        col: r.collection_code,
        type: typeName[r.type_code] || r.type_code,
        from: r.from_mixed ? "(misto)" : r.from_name || r.from_code || "(vazio)",
        to: r.to_name || r.to_code || "",
        source: SOURCES[r.source] || r.source,
        status: !r.ok ? "Falhou" : r.undone_by ? "Desfeita" : "OK",
        error: r.error || "",
      }))
    );
    det.getColumn("at").numFmt = "dd/mm/yyyy hh:mm";

    const users = sheet(
      wb,
      "Por usuário",
      [
        { header: "Usuário", key: "name", width: 24 },
        { header: "Alterações", key: "changes", width: 12 },
        { header: "Referências", key: "refs", width: 12 },
        { header: "Desfeitas", key: "undone", width: 11 },
        { header: "Falhas", key: "failed", width: 9 },
        { header: "Desfazeres feitos", key: "undos", width: 17 },
        { header: "Última", key: "last", width: 17 },
      ],
      s.users.map((u) => ({ ...u, last: u.last ? localDate(u.last) : null }))
    );
    users.getColumn("last").numFmt = "dd/mm/yyyy hh:mm";

    sheet(
      wb,
      "Por classificação",
      [
        { header: "Classificação", key: "name", width: 16 },
        { header: "Alterações", key: "changes", width: 12 },
        { header: "Referências", key: "refs", width: 12 },
        { header: "Preencheu vazio", key: "filled", width: 16 },
        { header: "Trocou valor", key: "swapped", width: 13 },
        { header: "Desfeitas", key: "undone", width: 11 },
      ],
      s.types
    );

    const days = sheet(
      wb,
      "Por dia",
      [
        { header: "Dia", key: "day", width: 12 },
        { header: "Alterações", key: "changes", width: 12 },
      ],
      s.days.map((d) => ({ day: new Date(`${d.day}T00:00:00Z`), changes: d.changes }))
    );
    days.getColumn("day").numFmt = "dd/mm/yyyy";

    const body = await wb.xlsx.writeBuffer();
    const stamp = new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
    return new Response(body, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="historico_cadastro_${stamp}.xlsx"`,
      },
    });
  } catch (e) {
    return NextResponse.json({ error: e.message || String(e) }, { status: 500 });
  }
}
