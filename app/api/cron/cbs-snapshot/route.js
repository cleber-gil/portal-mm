// Foto automática do estoque de matéria-prima para o crédito presumido de CBS.
// Agendada no vercel.json para 01/01 02:30 UTC (31/12 23:30 em São Paulo). A Vercel envia
// "Authorization: Bearer <CRON_SECRET>"; sem o segredo configurado, a rota recusa.
import { timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import { takeSnapshot } from "@/lib/estoque/cbsCredit";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

function authorized(request) {
  const secret = process.env.CRON_SECRET || "";
  const got = request.headers.get("authorization") || "";
  const want = `Bearer ${secret}`;
  return secret.length >= 16 && got.length === want.length && timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

export async function GET(request) {
  if (!authorized(request)) return NextResponse.json({ error: "proibido" }, { status: 403 });
  try {
    const row = await takeSnapshot({ source: "automatica" });
    return NextResponse.json({ ok: true, id: row.id, base: row.base_date, official: row.official });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 502 });
  }
}
