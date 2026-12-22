import { NextResponse } from "next/server";
import { checkRawMaterialAccess } from "@/lib/estoque/rawMaterialAccess";
import { fetchRawMaterialReport } from "@/lib/totvs/rawMaterial";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET() {
  const { error } = await checkRawMaterialAccess();
  if (error) return error;
  try {
    return NextResponse.json(await fetchRawMaterialReport());
  } catch (e) {
    return NextResponse.json({ error: e.message || "Erro ao consultar a TOTVS" }, { status: 502 });
  }
}
