import { NextResponse } from "next/server";
import { currentUser, canAccess } from "@/lib/core/auth";
import { pricesForRefs } from "@/lib/totvs/prices";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// GET ?scope=stores|matrix&refs=A,B,… (até 60) — preço de venda dessas referências (chave "ref|cor|tam" -> {filial: {price, promo}})
export async function GET(request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "não autenticado" }, { status: 401 });
  if (!canAccess(user, "estoque", "view")) return NextResponse.json({ error: "sem acesso ao Estoque" }, { status: 403 });
  const sp = new URL(request.url).searchParams;
  const scope = sp.get("scope") === "matrix" ? "matrix" : "stores";
  const refs = [...new Set((sp.get("refs") || "").split(",").map((r) => r.trim()).filter(Boolean))].slice(0, 60);
  if (!refs.length) return NextResponse.json({ priceName: null, prices: {} });
  try {
    // diagnóstico de desempenho (admin): ?diag=1&b=5,6&promo=0
    if (sp.get("diag") && user.role === "admin") {
      const b = (sp.get("b") || "5").split(",").map(Number).filter(Boolean);
      return NextResponse.json(await pricesForRefs(refs, scope, { branches: b, promo: sp.get("promo") !== "0" }));
    }
    return NextResponse.json(await pricesForRefs(refs, scope));
  } catch (e) {
    return NextResponse.json({ error: e.message || "Erro ao consultar preços na TOTVS" }, { status: 502 });
  }
}
