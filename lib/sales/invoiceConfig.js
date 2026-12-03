// Configuração do relatório por notas fiscais: operações de venda e de devolução, e metas.
// Fica no banco (tabela sales_config); os padrões são os mesmos do app antigo relatorio-vendas.
import { sql, ensureSchema } from "../core/db";

export const DEFAULT_CONFIG = {
  opsVenda: [5101, 5923, 5103, 5113],
  opsDevolucao: [1201, 1923, 1924],
  metas: {}, // { "2026-11": { "<documento da vendedora>": 50000 } }
};

let ready = null;
function ensureTable() {
  if (!ready) {
    ready = (async () => {
      await ensureSchema();
      await sql()`CREATE TABLE IF NOT EXISTS sales_config (
        key TEXT PRIMARY KEY,
        value JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL
      )`;
    })().catch((e) => {
      ready = null;
      throw e;
    });
  }
  return ready;
}

export const opCodes = (v) =>
  [...new Set((Array.isArray(v) ? v : String(v || "").split(/[\s,;]+/)).map(Number).filter((n) => Number.isInteger(n) && n > 0))];

export async function getSalesConfig() {
  await ensureTable();
  const [row] = await sql()`SELECT value FROM sales_config WHERE key = 'relatorio'`;
  const v = row?.value || {};
  return {
    opsVenda: v.opsVenda?.length ? opCodes(v.opsVenda) : DEFAULT_CONFIG.opsVenda,
    opsDevolucao: Array.isArray(v.opsDevolucao) ? opCodes(v.opsDevolucao) : DEFAULT_CONFIG.opsDevolucao,
    metas: v.metas && typeof v.metas === "object" ? v.metas : {},
  };
}

// metas de um mês: { documento: valor > 0 }
export function cleanGoals(m) {
  const out = {};
  for (const [doc, v] of Object.entries(m || {})) {
    const n = Math.round(Number(String(v).replace(/\./g, "").replace(",", ".")) * 100) / 100;
    if (doc && Number.isFinite(n) && n > 0) out[String(doc)] = n;
  }
  return out;
}

export async function saveSalesConfig(patch, userId) {
  const current = await getSalesConfig();
  const next = { ...current, ...patch };
  if (patch.metas) next.metas = { ...current.metas, ...patch.metas };
  next.opsVenda = opCodes(next.opsVenda);
  next.opsDevolucao = opCodes(next.opsDevolucao);
  if (!next.opsVenda.length) throw new Error("Informe ao menos uma operação de venda.");
  await sql()`INSERT INTO sales_config (key, value, updated_at, updated_by)
    VALUES ('relatorio', ${JSON.stringify(next)}, now(), ${userId ?? null})
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now(), updated_by = EXCLUDED.updated_by`;
  return next;
}
