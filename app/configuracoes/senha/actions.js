"use server";

import { redirect } from "next/navigation";
import { currentUser, checkPassword, hashPassword, revokeSessions, startSession, clientIp } from "@/lib/core/auth";
import { sql, audit } from "@/lib/core/db";
import { usedRecently, rememberOldPassword, HISTORY_SIZE } from "@/lib/core/passwords";

// troca da própria senha (vale para todos, inclusive administrador)
export async function changeOwnPasswordAction(_prev, formData) {
  const user = await currentUser();
  if (!user) redirect("/login");
  const current = String(formData.get("current") || "");
  const next = String(formData.get("password") || "");
  const confirm = String(formData.get("confirm") || "");

  if (!current) return { error: "Informe a senha atual (ou a temporária que você recebeu)." };
  if (!(await checkPassword(user.id, current))) return { error: "Senha atual incorreta." };
  if (next.length < 8) return { error: "A nova senha precisa ter pelo menos 8 caracteres." };
  if (next !== confirm) return { error: "A confirmação não confere com a nova senha." };
  if (next === current) return { error: "A nova senha precisa ser diferente da atual." };
  if (await usedRecently(user.id, next)) {
    await audit(user.id, "admin", "senha_repetida_recusada", { userId: user.id, ip: clientIp() });
    return { error: `Essa senha já foi usada. Escolha uma diferente das suas últimas ${HISTORY_SIZE} senhas.` };
  }

  await rememberOldPassword(user.id);
  await sql()`UPDATE users SET password_hash = ${await hashPassword(next)}, must_change_password = FALSE,
    password_changed_at = now() WHERE id = ${user.id}`;
  // quem tinha a senha antiga (outro aparelho) cai fora; este aparelho continua logado
  await revokeSessions(user.id);
  await startSession(user.id);
  await audit(user.id, "admin", "trocar_propria_senha", { userId: user.id, eraTemporaria: !!user.must_change_password, ip: clientIp() });
  if (user.must_change_password) redirect("/");
  return { ok: "Senha alterada." };
}
