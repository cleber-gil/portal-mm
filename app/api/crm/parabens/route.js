import { NextResponse } from "next/server";
import { currentUser, canAccess } from "@/lib/core/auth";
import { marcarParabens } from "@/lib/crm/painel";

export const dynamic = "force-dynamic";

// botão "Parabéns" da tela inicial: registra o contato no CRM (o WhatsApp abre no próprio aparelho)
export async function POST(req) {
  const user = await currentUser();
  if (!user || user.must_change_password) return NextResponse.json({ erro: "Sessão expirada." }, { status: 401 });
  if (!canAccess(user, "crm")) return NextResponse.json({ erro: "Sem acesso ao CRM." }, { status: 403 });
  const { codigo } = await req.json().catch(() => ({}));
  if (!Number.isInteger(Number(codigo))) return NextResponse.json({ erro: "Cliente inválido." }, { status: 400 });
  try {
    const r = await marcarParabens(user, Number(codigo));
    if (r.semCpf) return NextResponse.json({ erro: "Seu usuário não tem CPF de vendedora." }, { status: 403 });
    return NextResponse.json(r);
  } catch (e) {
    return NextResponse.json({ erro: e.message || "Falha ao registrar." }, { status: 502 });
  }
}
