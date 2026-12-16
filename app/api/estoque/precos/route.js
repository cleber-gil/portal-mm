import { NextResponse } from "next/server";
import { currentUser, canAccess } from "@/lib/core/auth";
import { fetchStockPrices } from "@/lib/totvs/prices";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// GET ?scope=stores|matrix — preço de venda das peças em saldo (chave "ref|cor|tam" -> {filial: {price, promo}})
export async function GET(request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "não autenticado" }, { status: 401 });
  if (!canAccess(user, "estoque", "view")) return NextResponse.json({ error: "sem acesso ao Estoque" }, { status: 403 });
  const scope = new URL(request.url).searchParams.get("scope") === "matrix" ? "matrix" : "stores";
  try {
    return NextResponse.json(await fetchStockPrices(scope));
  } catch (e) {
    return NextResponse.json({ error: e.message || "Erro ao consultar preços na TOTVS" }, { status: 502 });
  }
}
