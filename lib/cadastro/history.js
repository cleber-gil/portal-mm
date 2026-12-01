// Histórico de classificações por referência (rastreio de quem mudou o quê, de → para)
import { sql, ensureSchema } from "../core/db";

export const SOURCES = {
  manual: "Tela de cadastro",
  importacao: "Importação de famílias",
  desfazer: "Desfazer",
};

// rows: [{ referenceId, referenceCode, collectionCode, typeCode, from:{code,name}|null, fromMixed, to:{code,name}, ok, error, undoOf }]
// nunca derruba a operação principal
export async function recordChanges(user, source, rows) {
  if (!rows?.length) return [];
  try {
    await ensureSchema();
    const db = sql();
    const ids = [];
    for (const r of rows) {
      const [row] = await db`INSERT INTO classification_changes
        (user_id, user_name, source, reference_id, reference_code, collection_code, type_code,
         from_code, from_name, from_mixed, to_code, to_name, ok, error, undo_of)
        VALUES (${user.id}, ${user.name}, ${source}, ${r.referenceId}, ${r.referenceCode}, ${r.collectionCode || null},
          ${r.typeCode}, ${r.from?.code ?? null}, ${r.from?.name ?? null}, ${!!r.fromMixed},
          ${r.to?.code ?? null}, ${r.to?.name ?? null}, ${r.ok !== false}, ${r.error || null}, ${r.undoOf || null})
        RETURNING id`;
      ids.push(row.id);
    }
    return ids;
  } catch (e) {
    console.error("histórico de classificação:", e);
    return [];
  }
}

export async function listChanges({ ref, userId, typeCode, from, to, onlyChanges = true, limit = 300 } = {}) {
  await ensureSchema();
  const refQ = ref ? `%${String(ref).replace(/\s+/g, "").toUpperCase()}%` : null;
  const uid = userId ? Number(userId) : null;
  const tc = typeCode ? Number(typeCode) : null;
  const d1 = from || null;
  const d2 = to || null;
  return sql()`SELECT c.*, u.name AS undone_user
    FROM classification_changes c
    LEFT JOIN classification_changes un ON un.id = c.undone_by
    LEFT JOIN users u ON u.id = un.user_id
    WHERE (${refQ}::text IS NULL OR replace(upper(c.reference_code), ' ', '') LIKE ${refQ})
      AND (${uid}::int IS NULL OR c.user_id = ${uid})
      AND (${tc}::int IS NULL OR c.type_code = ${tc})
      AND (${d1}::date IS NULL OR c.created_at >= (${d1}::date::timestamp AT TIME ZONE 'America/Sao_Paulo'))
      AND (${d2}::date IS NULL OR c.created_at < ((${d2}::date + 1)::timestamp AT TIME ZONE 'America/Sao_Paulo'))
      AND (${!onlyChanges}::boolean OR c.ok = FALSE OR c.from_code IS DISTINCT FROM c.to_code)
    ORDER BY c.created_at DESC, c.id DESC
    LIMIT ${limit}`;
}

export async function getChange(id) {
  await ensureSchema();
  const [row] = await sql()`SELECT * FROM classification_changes WHERE id = ${Number(id)}`;
  return row || null;
}

export async function markUndone(id, undoId) {
  await sql()`UPDATE classification_changes SET undone_by = ${undoId} WHERE id = ${id}`;
}

export async function historyUsers() {
  await ensureSchema();
  return sql()`SELECT DISTINCT c.user_id AS id, coalesce(u.name, c.user_name) AS name
    FROM classification_changes c LEFT JOIN users u ON u.id = c.user_id
    WHERE c.user_id IS NOT NULL ORDER BY 2`;
}

// por que esta alteração não pode ser desfeita (null = pode)
export function undoBlocker(c) {
  if (!c.ok) return "A gravação falhou, não há o que desfazer.";
  if (c.undone_by) return "Já foi desfeita.";
  if (c.source === "desfazer") return "É um desfazer; para reverter, altere pela tela de cadastro.";
  if (c.from_mixed) return "Antes os SKUs tinham valores diferentes; corrija pela tela de cadastro.";
  if (!c.from_code) return "Antes estava vazio; o TOTVS não permite remover pela integração.";
  if (c.from_code === c.to_code) return "Não houve mudança.";
  if (!c.collection_code) return "Coleção da referência não registrada.";
  return null;
}

// filtros da URL (?ref, usuario, tipo, de, ate) → parâmetros de listChanges
export function parseFilters(get) {
  const f = {
    ref: get("ref") || "",
    usuario: get("usuario") || "",
    tipo: get("tipo") || "",
    de: get("de") || "",
    ate: get("ate") || "",
  };
  const dateOk = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d);
  return {
    form: f,
    query: { ref: f.ref, userId: f.usuario, typeCode: f.tipo, from: dateOk(f.de) ? f.de : null, to: dateOk(f.ate) ? f.ate : null },
  };
}

const dayKey = (d) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(d));

// relatório gerencial do histórico: por usuário, por classificação, por origem e por dia
export function summarize(rows, typeName = {}) {
  const changes = rows.filter((r) => r.source !== "desfazer");
  const bump = (map, key, init) => {
    if (!map.has(key)) map.set(key, init());
    return map.get(key);
  };
  const byUser = new Map();
  const byType = new Map();
  const bySource = new Map();
  const byDay = new Map();
  for (const r of rows) {
    const u = bump(byUser, r.user_name || "—", () => ({ name: r.user_name || "—", changes: 0, refs: new Set(), undone: 0, undos: 0, failed: 0, last: null }));
    if (r.source === "desfazer") u.undos += 1;
    else {
      u.changes += 1;
      u.refs.add(r.reference_code);
      if (r.undone_by) u.undone += 1;
      if (!r.ok) u.failed += 1;
    }
    if (!u.last || new Date(r.created_at) > new Date(u.last)) u.last = r.created_at;
  }
  for (const r of changes) {
    const t = bump(byType, r.type_code, () => ({ name: typeName[r.type_code] || String(r.type_code), changes: 0, refs: new Set(), filled: 0, swapped: 0, undone: 0 }));
    t.changes += 1;
    t.refs.add(r.reference_code);
    if (!r.from_code) t.filled += 1;
    else t.swapped += 1;
    if (r.undone_by) t.undone += 1;
    bump(bySource, SOURCES[r.source] || r.source, () => ({ name: SOURCES[r.source] || r.source, changes: 0 })).changes += 1;
    bump(byDay, dayKey(r.created_at), () => ({ day: dayKey(r.created_at), changes: 0 })).changes += 1;
  }
  const fin = (m) => [...m.values()].map((x) => ({ ...x, refs: x.refs ? x.refs.size : undefined }));
  return {
    total: changes.length,
    refs: new Set(changes.map((r) => r.reference_code)).size,
    undone: changes.filter((r) => r.undone_by).length,
    failed: changes.filter((r) => !r.ok).length,
    users: fin(byUser).sort((a, b) => b.changes - a.changes),
    types: fin(byType).sort((a, b) => b.changes - a.changes),
    sources: fin(bySource).sort((a, b) => b.changes - a.changes),
    days: fin(byDay).sort((a, b) => b.day.localeCompare(a.day)),
  };
}
