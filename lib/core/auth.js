import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { randomInt } from "node:crypto";
import { sql, ensureSchema, audit } from "./db";
import { SESSION_COOKIE, SESSION_HOURS, signSession, readSession } from "./session";
import { MODULES, FULL_PERMS } from "../config/modules";
import { cpfDigits } from "./access";

const DUMMY_HASH = bcrypt.hashSync("senha-inexistente", 10);

// usuário logado com permissões atuais (lidas do banco a cada request,
// então mudanças de permissão valem na hora)
// perms[módulo] = { read, create, edit, delete }; modules[módulo] = "view" | "edit" (resumo, compatibilidade)
export async function currentUser() {
  const session = await readSession(cookies().get(SESSION_COOKIE)?.value);
  if (!session) return null;
  const uid = session.uid;
  await ensureSchema();
  const db = sql();
  const [row] = await db`SELECT id, name, email, role, manager_id, all_branches, active, must_change_password, session_version, crm_cpf
    FROM users WHERE id = ${uid}`;
  // sessão revogada (troca de senha, "sair de todos") ou usuário inativo
  if (!row || !row.active || row.session_version !== session.sv) return null;
  const { session_version, crm_cpf, ...user } = row;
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
  // pedidos de "Esqueci minha senha" em aberto que este usuário pode atender (alerta no menu e na Home)
  let pendingResets = 0;
  if (admin || user.role === "gestor") {
    const [{ n }] = admin
      ? await db`SELECT count(DISTINCT r.user_id)::int AS n FROM password_reset_requests r JOIN users u ON u.id = r.user_id
          WHERE r.resolved_at IS NULL AND u.active AND u.id <> ${uid}`
      : await db`SELECT count(DISTINCT r.user_id)::int AS n FROM password_reset_requests r JOIN users u ON u.id = r.user_id
          WHERE r.resolved_at IS NULL AND u.active AND u.manager_id = ${uid} AND u.role = 'usuario'`;
    pendingResets = n;
  }
  // vendedora (usuário comum com CPF de vendedora): no Painel de Vendas só vê "Minhas vendas"
  // (carteira + atendimentos), sem exportar e sem as outras abas
  const seller = user.role === "usuario" && perms.vendas ? cpfDigits(crm_cpf) || null : null;
  return { ...user, perms, modules, branches, pendingResets, seller };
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
  // vendedora não entra no Painel de Vendas completo (nem exportações): só em /vendas/minhas
  if (moduleId === "vendas" && user?.seller) return false;
  const p = user?.perms?.[moduleId];
  if (!p) return false;
  const a = action === "view" ? "read" : action;
  return !!p[a];
}

export async function requireModule(moduleId, action = "read") {
  const user = await requireUser();
  if (moduleId === "vendas" && user.seller) redirect("/vendas/minhas");
  if (!canAccess(user, moduleId, action)) redirect("/?negado=" + moduleId);
  return user;
}

// tela "Minhas vendas": só para a vendedora com acesso de leitura ao Painel de Vendas
export async function requireSeller() {
  const user = await requireUser();
  if (!user.seller) redirect(canAccess(user, "vendas") ? "/vendas/notas" : "/?negado=vendas");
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
  return bcrypt.hash(pw, 12);
}

// --- anti força bruta ---
// 5 erros seguidos no mesmo login em 15 min bloqueiam esse login por 15 min;
// 20 erros do mesmo IP em 15 min bloqueiam o IP (pega quem testa vários usuários).
const WINDOW_MIN = 15;
const MAX_FAILS_LOGIN = 5;
const MAX_FAILS_IP = 20;

export function clientIp() {
  const h = headers();
  return (h.get("x-real-ip") || h.get("x-forwarded-for")?.split(",")[0] || "").trim() || null;
}

// minutos até liberar (0 = liberado)
async function lockMinutes(db, loginKey, ip) {
  const [r] = await db`
    WITH last_ok AS (
      SELECT coalesce(max(created_at), 'epoch') AS t FROM login_attempts WHERE login = ${loginKey} AND ok
    ),
    by_login AS (
      SELECT count(*)::int AS n, max(created_at) AS last FROM login_attempts
      WHERE login = ${loginKey} AND NOT ok
        AND created_at > now() - make_interval(mins => ${WINDOW_MIN})
        AND created_at > (SELECT t FROM last_ok)
    ),
    by_ip AS (
      SELECT count(*)::int AS n, max(created_at) AS last FROM login_attempts
      WHERE ${ip}::text IS NOT NULL AND ip = ${ip} AND NOT ok
        AND created_at > now() - make_interval(mins => ${WINDOW_MIN})
    )
    SELECT
      CASE WHEN (SELECT n FROM by_login) >= ${MAX_FAILS_LOGIN}
        THEN ceil(extract(epoch FROM (SELECT last FROM by_login) + make_interval(mins => ${WINDOW_MIN}) - now()) / 60) ELSE 0 END AS login_min,
      CASE WHEN (SELECT n FROM by_ip) >= ${MAX_FAILS_IP}
        THEN ceil(extract(epoch FROM (SELECT last FROM by_ip) + make_interval(mins => ${WINDOW_MIN}) - now()) / 60) ELSE 0 END AS ip_min`;
  return Math.max(Number(r?.login_min) || 0, Number(r?.ip_min) || 0, 0);
}

// cria o cookie de sessão com a versão atual do usuário
export async function startSession(userId) {
  const [u] = await sql()`SELECT session_version FROM users WHERE id = ${userId}`;
  cookies().set(SESSION_COOKIE, await signSession(userId, u?.session_version ?? 0), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_HOURS * 3600,
  });
}

// derruba todas as sessões abertas do usuário (todos os dispositivos)
export async function revokeSessions(userId) {
  await sql()`UPDATE users SET session_version = session_version + 1 WHERE id = ${userId}`;
}

// devolve { ok } ou { ok: false, error }
export async function login(email, password) {
  await ensureSchema();
  const db = sql();
  const loginKey = String(email).trim().toLowerCase().slice(0, 200);
  const ip = clientIp();

  const wait = await lockMinutes(db, loginKey, ip);
  if (wait > 0) {
    return {
      ok: false,
      error: `Muitas tentativas sem sucesso. Aguarde ${wait} minuto${wait > 1 ? "s" : ""} e tente de novo.`,
    };
  }

  const [user] = await db`SELECT id, password_hash, active FROM users WHERE lower(email) = ${loginKey}`;
  // compara mesmo sem usuário, pra não revelar quais e-mails existem pelo tempo de resposta
  const match = await bcrypt.compare(password, user?.password_hash || DUMMY_HASH);
  const ok = !!user && match && user.active;
  await db`INSERT INTO login_attempts (login, ip, ok) VALUES (${loginKey}, ${ip}, ${ok})`;

  if (!ok) {
    const fails = await lockMinutes(db, loginKey, ip);
    if (fails > 0) await audit(user?.id ?? null, "admin", "login_bloqueado", { login: loginKey, ip });
    return { ok: false, error: "Usuário ou senha inválidos." };
  }

  await db`UPDATE users SET last_login_at = now() WHERE id = ${user.id}`;
  // senha antiga com custo menor: regrava com o custo atual
  if (bcrypt.getRounds(user.password_hash) < 12) {
    await db`UPDATE users SET password_hash = ${await hashPassword(password)} WHERE id = ${user.id}`;
  }
  // limpeza de tentativas antigas (barato, acontece só em login com sucesso)
  await db`DELETE FROM login_attempts WHERE created_at < now() - interval '90 days'`;
  await startSession(user.id);
  return { ok: true };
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
