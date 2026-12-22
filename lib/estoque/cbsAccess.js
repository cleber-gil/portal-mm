import { NextResponse } from "next/server";
import { currentUser, canAccess } from "@/lib/core/auth";
import { visibleBranches } from "@/lib/core/access";

// crédito CBS: só admin e gestor, com Estoque e Matriz liberados
export async function checkCbsAccess({ adminOnly = false } = {}) {
  const user = await currentUser();
  if (!user) return { error: NextResponse.json({ error: "não autenticado" }, { status: 401 }) };
  const roleOk = adminOnly ? user.role === "admin" : user.role === "admin" || user.role === "gestor";
  const allowed = visibleBranches(user);
  if (!roleOk || !canAccess(user, "estoque", "read") || (allowed && !allowed.includes(1))) {
    return { error: NextResponse.json({ error: adminOnly ? "só o administrador" : "sem acesso" }, { status: 403 }) };
  }
  return { user };
}
