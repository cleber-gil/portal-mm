// Histórico de senhas: ninguém volta para a senha atual nem para as últimas HISTORY_SIZE.
import bcrypt from "bcryptjs";
import { sql, ensureSchema } from "./db";

export const HISTORY_SIZE = 5;

// true se a senha é a atual ou uma das últimas HISTORY_SIZE
export async function usedRecently(userId, password) {
  await ensureSchema();
  const db = sql();
  const [cur] = await db`SELECT password_hash FROM users WHERE id = ${userId}`;
  const old = await db`SELECT password_hash FROM password_history WHERE user_id = ${userId}
    ORDER BY created_at DESC LIMIT ${HISTORY_SIZE}`;
  for (const h of [cur?.password_hash, ...old.map((r) => r.password_hash)]) {
    if (h && (await bcrypt.compare(password, h))) return true;
  }
  return false;
}

// guarda o hash atual antes de trocar (e mantém só os mais recentes)
export async function rememberOldPassword(userId) {
  await ensureSchema();
  const db = sql();
  await db`INSERT INTO password_history (user_id, password_hash)
    SELECT id, password_hash FROM users WHERE id = ${userId} AND password_hash IS NOT NULL`;
  await db`DELETE FROM password_history WHERE user_id = ${userId} AND id NOT IN (
    SELECT id FROM password_history WHERE user_id = ${userId} ORDER BY created_at DESC LIMIT ${HISTORY_SIZE + 5})`;
}
