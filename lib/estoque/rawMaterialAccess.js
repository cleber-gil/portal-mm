import { NextResponse } from "next/server";
import { currentUser, canAccess } from "@/lib/core/auth";
import { visibleBranches } from "@/lib/core/access";

// Matéria-prima (custo e fornecedor): admin, gestor e os e-mails liberados abaixo,
// sempre com Estoque (leitura) e Matriz liberados
const EXTRA_EMAILS = ["cida@marthamedeiros.com.br"];

export function canSeeRawMaterial(user) {
  if (!user || !canAccess(user, "estoque", "read")) return false;
  const allowed = visibleBranches(user);
  if (allowed && !allowed.includes(1)) return false;
  return user.role === "admin" || user.role === "gestor" || EXTRA_EMAILS.includes(String(user.email || "").trim().toLowerCase());
}

export async function checkRawMaterialAccess() {
  const user = await currentUser();
  if (!user) return { error: NextResponse.json({ error: "não autenticado" }, { status: 401 }) };
  if (!canSeeRawMaterial(user)) return { error: NextResponse.json({ error: "sem acesso à Matéria-prima" }, { status: 403 }) };
  return { user };
}
