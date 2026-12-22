import { NextResponse } from "next/server";
import { audit } from "@/lib/core/db";
import { checkCbsAccess } from "@/lib/estoque/cbsAccess";
import { listSnapshots, takeSnapshot } from "@/lib/estoque/cbsCredit";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET() {
  const { error } = await checkCbsAccess();
  if (error) return error;
  try {
    return NextResponse.json({ snapshots: await listSnapshots() });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}

// tira uma foto agora (só admin)
export async function POST() {
  const { user, error } = await checkCbsAccess({ adminOnly: true });
  if (error) return error;
  try {
    const row = await takeSnapshot({ source: "manual", userId: user.id });
    await audit(user.id, "estoque", "cbs_foto_estoque", { id: row.id, base: row.base_date, oficial: row.official });
    return NextResponse.json({ snapshot: row });
  } catch (e) {
    return NextResponse.json({ error: e.message || "Erro ao consultar a TOTVS" }, { status: 502 });
  }
}
