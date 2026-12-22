// Crédito presumido de CBS sobre o estoque (LC 214/2025, art. 381) — matéria-prima da Matriz.
// Foto do estoque numa data (oficial: 31/12/2026) e cobertura de cada grupo pelas notas de compra:
// - notas da mais recente para a mais antiga até cobrir a quantidade em estoque
// - grupo tinto ("...T"): primeiro as notas do próprio grupo; o que faltar, a sobra das notas do grupo
//   sem tingir (a mesma quantidade nunca é usada duas vezes)
// - crédito de 9,25% só sobre o valor das notas de PJ nacional; PF (CPF) e importados (3101) ficam
//   separados e sem crédito; o que não tiver nota fica "sem NF"
// Regras de base (ICMS/IPI), PF e tintos ainda dependem do contador — ver premissas no Excel.
import { sql, ensureSchema } from "../core/db";
import { collectRawMaterial, groupStock, round } from "../totvs/rawMaterial";

export const CBS_RATE = 0.0925;
export const OFFICIAL_DATE = "2026-12-31";
const IMPORT_OP = 3101;

export function computeCoverage({ products, invoices, info }) {
  const groups = groupStock(products, info);

  // linhas de compra por referência (uma por nota + referência)
  const lines = new Map();
  for (const n of invoices) {
    const doc = String(n.person?.personCpfCnpj ?? "");
    const agg = new Map();
    for (const it of n.items ?? [])
      for (const p of it.products ?? []) {
        const ref = info.get(Number(p.productCode))?.ref;
        if (!ref) continue;
        const a = agg.get(ref) ?? { q: 0, v: 0 };
        a.q += Number(p.quantity) || 0;
        a.v += Number(p.netValue) || 0;
        agg.set(ref, a);
      }
    for (const [ref, a] of agg) {
      if (a.q <= 0) continue;
      const list = lines.get(ref) ?? [];
      list.push({
        refNota: ref,
        date: n.invoiceDate ?? n.issueDate ?? "",
        seq: Number(n.invoiceSequence) || 0,
        nf: n.invoiceCode ?? null,
        serie: n.serialCode ?? "",
        supplier: n.personName ?? n.person?.personName ?? "",
        doc,
        kind: Number(n.operationCode) === IMPORT_OP ? "Importado" : doc.length === 11 ? "PF" : "PJ",
        op: n.operationCode ?? null,
        branch: n.branchCode ?? null,
        key: n.eletronic?.accessKey ?? "",
        q: a.q,
        v: a.v,
        left: a.q,
      });
      lines.set(ref, list);
    }
  }
  for (const list of lines.values()) list.sort((a, b) => (a.date === b.date ? b.seq - a.seq : a.date < b.date ? 1 : -1));

  const alloc = new Map();
  function take(ref, src, need) {
    for (const l of lines.get(src) ?? []) {
      if (need <= 1e-9) break;
      if (l.left <= 1e-9) continue;
      const used = Math.min(need, l.left);
      l.left -= used;
      need -= used;
      const list = alloc.get(ref) ?? [];
      list.push({ ...l, used, unit: l.v / l.q, origin: src === ref ? "PROPRIA" : "SEM TINGIR" });
      alloc.set(ref, list);
    }
    return need;
  }
  const remaining = new Map();
  for (const [ref, g] of groups) remaining.set(ref, g.qty > 0 ? take(ref, ref, g.qty) : 0);
  for (const [ref] of groups) {
    if (remaining.get(ref) > 1e-9 && ref.endsWith("T")) remaining.set(ref, take(ref, ref.slice(0, -1), remaining.get(ref)));
  }

  const summary = [];
  const detail = [];
  for (const ref of [...groups.keys()].sort()) {
    const g = groups.get(ref);
    const cost = g.qty ? g.value / g.qty : 0;
    const b = { PJ: { q: 0, v: 0 }, PF: { q: 0, v: 0 }, Importado: { q: 0, v: 0 } };
    for (const a of alloc.get(ref) ?? []) {
      const value = a.used * a.unit;
      b[a.kind].q += a.used;
      b[a.kind].v += value;
      detail.push({
        ref, name: g.name, origin: a.origin, refNota: a.refNota, nf: a.nf, serie: a.serie, date: a.date,
        supplier: a.supplier, doc: a.doc, kind: a.kind, op: a.op, branch: a.branch, key: a.key,
        qtyNote: round3(a.q), qtyUsed: round3(a.used), unit: Math.round(a.unit * 10000) / 10000, value: round(value),
        eligible: a.kind === "PJ", credit: a.kind === "PJ" ? round(value * CBS_RATE) : 0,
      });
    }
    const noNf = g.qty > 0 ? Math.max(remaining.get(ref), 0) : g.qty;
    summary.push({
      ref, name: g.name, unit: g.unit, qty: round3(g.qty), cost: Math.round(cost * 10000) / 10000, value: round(g.value),
      pjQty: round3(b.PJ.q), pjValue: round(b.PJ.v), pfQty: round3(b.PF.q), pfValue: round(b.PF.v),
      impQty: round3(b.Importado.q), impValue: round(b.Importado.v),
      noNfQty: round3(noNf), noNfValue: round(noNf * cost),
      credit: round(b.PJ.v * CBS_RATE), installment: round((b.PJ.v * CBS_RATE) / 12),
    });
  }
  const sum = (k) => round(summary.reduce((s, r) => s + r[k], 0));
  return {
    totals: {
      groups: summary.length, value: sum("value"), pjValue: sum("pjValue"), pfValue: sum("pfValue"),
      impValue: sum("impValue"), noNfValue: sum("noNfValue"), credit: sum("credit"), installment: sum("installment"),
    },
    summary,
    detail,
    invoicesRead: invoices.length,
  };
}
const round3 = (v) => Math.round((Number(v) || 0) * 1000) / 1000;

// ---------- fotos guardadas no banco ----------
let tableReady = null;
function ensureTable() {
  tableReady ||= (async () => {
    await ensureSchema();
    await sql()`CREATE TABLE IF NOT EXISTS cbs_stock_snapshot (
      id SERIAL PRIMARY KEY,
      taken_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      base_date DATE NOT NULL,
      official BOOLEAN NOT NULL DEFAULT FALSE,
      source TEXT NOT NULL,
      taken_by INTEGER,
      totals JSONB NOT NULL,
      payload JSONB NOT NULL
    )`;
  })().catch((e) => {
    tableReady = null;
    throw e;
  });
  return tableReady;
}

const todaySp = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

// tira a foto agora; "official" quando a data de hoje (SP) é 31/12/2026 ou 01/01/2027 antes das 6h
export async function takeSnapshot({ source, userId = null }) {
  await ensureTable();
  const data = computeCoverage(await collectRawMaterial());
  const now = new Date();
  const day = todaySp();
  const hourSp = Number(now.toLocaleString("en-US", { timeZone: "America/Sao_Paulo", hour: "2-digit", hour12: false }));
  const official = day === OFFICIAL_DATE || (day === "2027-01-01" && hourSp < 6);
  const baseDate = official ? OFFICIAL_DATE : day;
  const [row] = await sql()`INSERT INTO cbs_stock_snapshot (base_date, official, source, taken_by, totals, payload)
    VALUES (${baseDate}, ${official}, ${source}, ${userId}, ${JSON.stringify(data.totals)}, ${JSON.stringify(data)})
    RETURNING id, taken_at, base_date, official, source, totals`;
  return row;
}

export async function listSnapshots() {
  await ensureTable();
  return sql()`SELECT s.id, s.taken_at, s.base_date, s.official, s.source, s.totals, u.name AS taken_by_name
    FROM cbs_stock_snapshot s LEFT JOIN users u ON u.id = s.taken_by
    ORDER BY s.taken_at DESC LIMIT 50`;
}

export async function getSnapshot(id) {
  await ensureTable();
  const [row] = await sql()`SELECT id, taken_at, base_date, official, source, totals, payload FROM cbs_stock_snapshot WHERE id = ${Number(id)}`;
  return row || null;
}
