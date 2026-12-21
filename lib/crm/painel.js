// Widgets do CRM na tela inicial: o servidor do Portal pede ao CRM (/api/painel) com uma assinatura curta
// (HMAC de "painel." + corpo com CRM_SSO_SECRET). O navegador nunca fala direto com o CRM.
import { cache } from "react";
import { createHmac } from "node:crypto";
import { sql } from "@/lib/core/db";

const PERFIL = { admin: "admin", gestor: "gestor", usuario: "vendedora" };
const crmUrl = () => (process.env.CRM_URL || "https://cleber-gil-crm-vendas.vercel.app").replace(/\/$/, "");

async function assinatura(user) {
  const secret = process.env.CRM_SSO_SECRET || "";
  if (secret.length < 32) throw new Error("CRM_SSO_SECRET não configurado no portal.");
  const perfil = PERFIL[user.role] || "vendedora";
  let cpf = null;
  if (perfil === "vendedora") {
    const [r] = await sql()`SELECT crm_cpf FROM users WHERE id = ${user.id}`;
    cpf = r?.crm_cpf || null;
    if (!cpf) return { semCpf: true };
  }
  const payload = {
    e: user.email.toLowerCase(),
    n: user.name,
    p: perfil,
    c: cpf,
    l: user.role === "admin" || user.all_branches ? null : user.branches,
    exp: Date.now() + 60_000,
  };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return { header: `${body}.${createHmac("sha256", secret).update("painel." + body).digest("base64url")}` };
}

async function chamar(user, init = {}, query = "") {
  const a = await assinatura(user);
  if (a.semCpf) return { semCpf: true };
  const r = await fetch(`${crmUrl()}/api/painel${query}`, {
    ...init,
    headers: { "X-Portal": a.header, ...(init.body ? { "Content-Type": "application/json" } : {}) },
    cache: "no-store",
    signal: AbortSignal.timeout(9000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.erro || `CRM respondeu ${r.status}`);
  return j;
}

// uma chamada por request, mesmo com vários widgets pedindo
export const getCrmPainel = cache((user) => chamar(user).catch((e) => ({ error: e.message || String(e) })));

export function marcarParabens(user, codigo) {
  return chamar(user, { method: "POST", body: JSON.stringify({ acao: "parabens", codigo }) });
}

// carteira da vendedora no CRM (códigos de cliente TOTVS), já com as trocas manuais de vendedora
export async function getCarteira(user) {
  const j = await chamar(user, {}, "?carteira=1");
  if (j.semCpf) throw new Error("Usuário sem CPF de vendedora.");
  if (!Array.isArray(j.clientes)) throw new Error("O CRM ainda não responde a carteira (atualize o CRM).");
  return j.clientes.map(Number);
}

// vendedoras cadastradas no CRM (vindas da TOTVS): CPF, nome, e-mail e se está inativa. Só admin/gestor.
export async function getVendedoras(user) {
  const j = await chamar(user, {}, "?vendedoras=1");
  if (!Array.isArray(j.vendedoras)) throw new Error("O CRM ainda não responde a lista de vendedoras (atualize o CRM).");
  return j.vendedoras;
}
