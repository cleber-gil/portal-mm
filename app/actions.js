"use server";

import { redirect } from "next/navigation";
import { login, logout, hashPassword, userCount, currentUser, revokeSessions } from "@/lib/core/auth";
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
