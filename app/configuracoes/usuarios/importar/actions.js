"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin, hashPassword, temporaryPassword } from "@/lib/core/auth";
import { sql, ensureSchema, audit } from "@/lib/core/db";
import { sanitizeGrant, cpfDigits } from "@/lib/core/access";
import { getVendedoras } from "@/lib/crm/painel";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const norm = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").trim();
const words = (s) => norm(s).split(/\s+/).filter(Boolean);
const titulo = (s) => words(s).map((w) => (w.length > 2 || /^[a-z]$/.test(w) ? w[0].toUpperCase() + w.slice(1) : w)).join(" ");

// e-mails da lista colada: pega o primeiro texto com @ de cada linha (ignora o resto, ex.: senha)
function emailsDe(texto) {
  const out = [];
  for (const linha of String(texto || "").split(/\r?\n/)) {
    const e = linha.split(/[\s;,]+/).find((x) => x.includes("@"));
    if (e && EMAIL_RE.test(e.toLowerCase()) && !out.includes(e.toLowerCase())) out.push(e.toLowerCase());
  }
  return out;
}

// casa cada e-mail com uma vendedora do CRM: e-mail igual; senão primeiro + último nome do e-mail (bruna.corcione)
function casar(email, vendedoras) {
  const porEmail = vendedoras.filter((v) => v.email && v.email.toLowerCase() === email);
  if (porEmail.length === 1) return { cpf: porEmail[0].cpf, como: "e-mail" };
  const partes = email.split("@")[0].split(/[._-]+/).map(norm).filter((p) => p.length > 1);
  if (!partes.length) return { cpf: "", como: "" };
  const cands = vendedoras.filter((v) => {
    const w = words(v.nome);
    return partes.every((p) => w.includes(p));
  });
  const ativas = cands.filter((v) => !v.inativa);
  const lista = ativas.length ? ativas : cands;
  if (lista.length === 1) return { cpf: lista[0].cpf, como: "nome" };
  return { cpf: "", como: lista.length > 1 ? `${lista.length} parecidas` : "", sugestoes: lista.map((v) => v.cpf) };
}

export async function previewImportAction(_prev, formData) {
  const actor = await requireAdmin();
  await ensureSchema();
  const emails = emailsDe(formData.get("lista"));
  if (!emails.length) return { error: "Nenhum e-mail encontrado na lista." };
  if (emails.length > 100) return { error: "Importe no máximo 100 por vez." };
  let vendedoras;
  try {
    vendedoras = (await getVendedoras(actor)).map((v) => ({ ...v, cpf: cpfDigits(v.cpf) })).filter((v) => v.cpf);
  } catch (e) {
    return { error: `Não consegui ler as vendedoras no CRM: ${e.message || e}` };
  }
  const existentes = new Set((await sql()`SELECT lower(email) AS e FROM users WHERE lower(email) = ANY(${emails})`).map((r) => r.e));
  const usados = new Set((await sql()`SELECT crm_cpf FROM users WHERE crm_cpf IS NOT NULL`).map((r) => cpfDigits(r.crm_cpf)));
  const linhas = emails.map((email) => ({ email, existe: existentes.has(email), ...casar(email, vendedoras) }));
  return {
    linhas: linhas.map((l) => ({ ...l, cpfEmUso: !!l.cpf && usados.has(l.cpf) })),
    vendedoras: vendedoras.map((v) => ({ cpf: v.cpf, nome: v.nome || `CPF ${v.cpf}`, inativa: !!v.inativa })),
  };
}

// cria as vendedoras escolhidas: CRM + Vendas + Estoque (Leitura), todas as filiais, senha provisória aleatória
export async function createImportAction(_prev, formData) {
  const actor = await requireAdmin();
  await ensureSchema();
  let itens;
  try {
    itens = JSON.parse(String(formData.get("itens") || "[]"));
  } catch {
    return { error: "Lista inválida." };
  }
  const vendedoras = (await getVendedoras(actor).catch(() => [])).map((v) => ({ ...v, cpf: cpfDigits(v.cpf) }));
  const nomePorCpf = Object.fromEntries(vendedoras.map((v) => [v.cpf, v.nome]));
  const read = { read: true, create: false, edit: false, delete: false };
  const grant = sanitizeGrant(actor, {
    role: "usuario",
    allBranches: true,
    branches: [],
    modules: { crm: read, vendas: read, estoque: read },
  });
  const db = sql();
  const criados = [];
  const erros = [];
  for (const it of Array.isArray(itens) ? itens.slice(0, 100) : []) {
    const email = String(it.email || "").trim().toLowerCase();
    const cpf = cpfDigits(it.cpf);
    if (!EMAIL_RE.test(email)) { erros.push(`${email || "(vazio)"}: e-mail inválido`); continue; }
    if (cpf.length !== 11) { erros.push(`${email}: escolha a vendedora (CPF)`); continue; }
    const [ja] = await db`SELECT id FROM users WHERE lower(email) = ${email}`;
    if (ja) { erros.push(`${email}: já existe`); continue; }
    const name = titulo(nomePorCpf[cpf] || email.split("@")[0].replace(/[._-]+/g, " ")) || email;
    const temp = temporaryPassword();
    const [u] = await db`INSERT INTO users (name, email, password_hash, must_change_password)
      VALUES (${name}, ${email}, ${await hashPassword(temp)}, TRUE) RETURNING id`;
    await db`UPDATE users SET crm_cpf = ${cpf}, role = 'usuario', all_branches = ${grant.allBranches}, manager_id = NULL WHERE id = ${u.id}`;
    for (const [id, p] of Object.entries(grant.modules)) {
      await db`INSERT INTO user_modules (user_id, module_id, level, can_read, can_create, can_edit, can_delete)
        VALUES (${u.id}, ${id}, 'view', ${p.read}, ${p.create}, ${p.edit}, ${p.delete})`;
    }
    await audit(actor.id, "admin", "importar_vendedora", { userId: u.id, email, crmCpf: cpf });
    criados.push({ email, name, temp });
  }
  revalidatePath("/configuracoes/usuarios");
  return { criados, erros };
}
