import { NextResponse } from "next/server";
import { currentUser, canAccess } from "@/lib/core/auth";
import { stockPrices } from "@/lib/totvs/prices";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// GET — preço de venda das peças em saldo ("ref|cor|tam" -> {price, promo}) e quanto falta carregar
export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "não autenticado" }, { status: 401 });
  if (!canAccess(user, "estoque", "view")) return NextResponse.json({ error: "sem acesso ao Estoque" }, { status: 403 });
  try {
    return NextResponse.json(await stockPrices());
  } catch (e) {
    return NextResponse.json({ error: e.message || "Erro ao ler os preços" }, { status: 500 });
  }
}
