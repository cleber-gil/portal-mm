"use server";

import { redirect } from "next/navigation";
import { login, logout, hashPassword, userCount, currentUser, revokeSessions, clientIp } from "@/lib/core/auth";
import { sql, ensureSchema, audit } from "@/lib/core/db";

export async function loginAction(_prev, formData) {
  const email = String(formData.get("email") || "").trim();
  const password = String(formData.get("password") || "");
  if (!email || !password) return { error: "Informe usuário (ou e-mail) e senha." };
  if (email.length > 200 || password.length > 200) return { error: "Usuário ou senha inválidos." };
  let res;
  try {
    res = await login(email, password);
  } catch (e) {
    // detalhe técnico só no log do servidor, nunca na tela
    console.error("login:", e);
    return { error: "Não foi possível entrar agora. Tente de novo em instantes." };
  }
  if (!res.ok) return { error: res.error };
  redirect("/");
}

export async function logoutAction() {
  logout();
  redirect("/login");
}

// encerra a sessão em todos os dispositivos (celular, outro computador etc.)
export async function logoutAllAction() {
  const user = await currentUser();
  if (user) {
    await revokeSessions(user.id);
    await audit(user.id, "admin", "sair_todos_dispositivos", { userId: user.id });
  }
  logout();
  redirect("/login");
}

// cria o primeiro administrador; só funciona com o banco vazio
export async function setupAction(_prev, formData) {
  if ((await userCount()) > 0) redirect("/login");
  const name = String(formData.get("name") || "").trim();
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const password = String(formData.get("password") || "");
  if (!name || !email) return { error: "Preencha nome e e-mail." };
  if (password.length < 8) return { error: "A senha precisa ter pelo menos 8 caracteres." };
  await ensureSchema();
  await sql()`INSERT INTO users (name, email, password_hash, role, all_branches)
    VALUES (${name}, ${email}, ${await hashPassword(password)}, 'admin', TRUE)`;
  await login(email, password);
  redirect("/");
}

// "Esqueci minha senha": registra o pedido para o admin/gestor do usuário.
// A resposta é sempre a mesma, exista ou não o login (não revela quem tem conta).
const RESET_SENT = {
  ok: "Pedido enviado. O administrador (ou o seu gestor) vai gerar uma senha temporária e passar para você.",
};

export async function forgotPasswordAction(_prev, formData) {
  const login = String(formData.get("login") || "").trim().toLowerCase();
  if (!login) return { error: "Informe o seu usuário ou e-mail." };
  if (login.length > 200) return RESET_SENT;
  try {
    await ensureSchema();
    const db = sql();
    const ip = clientIp();
    // no máximo 10 pedidos por IP por hora
    const [{ n }] = await db`SELECT count(*)::int AS n FROM password_reset_requests
      WHERE ip = ${ip} AND created_at > now() - interval '1 hour'`;
    if (ip && n >= 10) return RESET_SENT;
    const [user] = await db`SELECT id, active FROM users WHERE lower(email) = ${login}`;
    if (!user || !user.active) return RESET_SENT;
    // um pedido aberto por usuário basta
    const [open] = await db`SELECT id FROM password_reset_requests WHERE user_id = ${user.id} AND resolved_at IS NULL`;
    if (!open) {
      await db`INSERT INTO password_reset_requests (user_id, ip) VALUES (${user.id}, ${ip})`;
      await audit(user.id, "admin", "pedido_nova_senha", { userId: user.id, ip });
    }
  } catch (e) {
    console.error("esqueci-senha:", e);
    return { error: "Não foi possível registrar o pedido agora. Tente de novo em instantes." };
  }
  return RESET_SENT;
}
