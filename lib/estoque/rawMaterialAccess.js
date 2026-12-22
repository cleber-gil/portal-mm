import { NextResponse } from "next/server";
import { currentUser, canAccess } from "@/lib/core/auth";
import { visibleBranches } from "@/lib/core/access";

// checagem comum: Estoque (leitura) + acesso à Matriz
export async function checkRawMaterialAccess() {
  const user = await currentUser();
  if (!user) return { error: NextResponse.json({ error: "não autenticado" }, { status: 401 }) };
  if (!canAccess(user, "estoque", "read")) return { error: NextResponse.json({ error: "sem acesso ao Estoque" }, { status: 403 }) };
  const allowed = visibleBranches(user);
  if (allowed && !allowed.includes(1)) return { error: NextResponse.json({ error: "Seu usuário não tem acesso à Matriz." }, { status: 403 }) };
  return { user };
}

