import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { randomInt } from "node:crypto";
import { sql, ensureSchema } from "./db";
import { SESSION_COOKIE, SESSION_HOURS, signSession, verifySession } from "./session";
import { MODULES, FULL_PERMS } from "../config/modules";

const DUMMY_HASH = bcrypt.hashSync("senha-inexistente", 10);

// usuário logado com permissões atuais (lidas do banco a cada request,
// então mudanças de permissão valem na hora)
// perms[módulo] = { read, create, edit, delete }; modules[módulo] = "view" | "edit" (resumo, compatibilidade)
export async function currentUser() {
  const uid = await verifySession(cookies().get(SESSION_COOKIE)?.value);
  if (!uid) return null;
  await ensureSchema();
  const db = sql();
  const [user] = await db`SELECT id, name, email, role, manager_id, all_branches, active, must_change_password
    FROM users WHERE id = ${uid}`;
  if (!user || !user.active) return null;
  const admin = user.role === "admin";
  const perms = {};
  if (admin) {
    for (const m of MODULES) perms[m.id] = { ...FULL_PERMS };
  } else {
    const rows = await db`SELECT module_id, can_read, can_create, can_edit, can_delete FROM user_modules WHERE user_id = ${uid}`;
    for (const r of rows) {
      const p = { read: !!r.can_read, create: !!r.can_create, edit: !!r.can_edit, delete: !!r.can_delete };
      if (p.create || p.edit || p.delete) p.read = true;
      if (p.read) perms[r.module_id] = p;
    }
  }
  const modules = Object.fromEntries(
    Object.entries(perms).map(([id, p]) => [id, p.create || p.edit || p.delete ? "edit" : "view"])
  );
  const branches = admin || user.all_branches
    ? []
    : (await db`SELECT branch_code FROM user_branches WHERE user_id = ${uid} ORDER BY branch_code`).map((r) => r.branch_code);
  return { ...user, perms, modules, branches };
}

// senha temporária: até trocar, o usuário só vê a tela de troca de senha
export const CHANGE_PASSWORD_PATH = "/configuracoes/senha";

export async function requireUser() {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (user.must_change_password) redirect(CHANGE_PASSWORD_PATH);
  return user;
}

// action: "read" | "create" | "edit" | "delete" ("view" = "read", nome antigo)
export function canAccess(user, moduleId, action = "read") {
  const p = user?.perms?.[moduleId];
  if (!p) return false;
  const a = action === "view" ? "read" : action;
  return !!p[a];
}

export async function requireModule(moduleId, action = "read") {
  const user = await requireUser();
  if (!canAccess(user, moduleId, action)) redirect("/?negado=" + moduleId);
  return user;
}

export async function requireAdmin() {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/?negado=admin");
  return user;
}

// admin ou gestor
export async function requireManager() {
  const user = await requireUser();
  if (user.role !== "admin" && user.role !== "gestor") redirect("/?negado=admin");
  return user;
}

export async function hashPassword(pw) {
  return bcrypt.hash(pw, 10);
}

export async function login(email, password) {
  await ensureSchema();
  const db = sql();
  const [user] = await db`SELECT id, password_hash, active FROM users WHERE lower(email) = lower(${email})`;
  // compara mesmo sem usuário, pra não revelar quais e-mails existem pelo tempo de resposta
  const ok = await bcrypt.compare(password, user?.password_hash || DUMMY_HASH);
  if (!user || !ok || !user.active) return false;
  await db`UPDATE users SET last_login_at = now() WHERE id = ${user.id}`;
  cookies().set(SESSION_COOKIE, await signSession(user.id), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_HOURS * 3600,
  });
  return true;
}

// confere a senha atual de um usuário (troca da própria senha)
export async function checkPassword(userId, password) {
  const [u] = await sql()`SELECT password_hash FROM users WHERE id = ${userId}`;
  return bcrypt.compare(password, u?.password_hash || DUMMY_HASH);
}

// senha temporária legível (sem 0/O, 1/l/I) — mostrada uma única vez a quem redefiniu
export function temporaryPassword(length = 10) {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  let out = "";
  for (let i = 0; i < length; i++) out += chars[randomInt(chars.length)];
  return out;
}

export function logout() {
  cookies().delete(SESSION_COOKIE);
}

export async function userCount() {
  await ensureSchema();
  const [{ n }] = await sql()`SELECT count(*)::int AS n FROM users`;
  return n;
}
