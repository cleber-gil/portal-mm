// Relatórios gerenciais do cadastro: completude por coleção e cruzamentos (família/linha/grupo/tipo × coleção)
import { CLASSIFICATION_TYPES, listClassificationValues, listReferencesByCollection, sortCollections } from "../totvs/products";

export const DIMENSIONS = CLASSIFICATION_TYPES.filter((t) => t.code !== 103); // tudo menos coleção
export const METRICS = [
  { id: "refs", name: "Referências" },
  { id: "skus", name: "SKUs" },
];
export const DEFAULT_COLLECTIONS = 4;
export const MAX_COLLECTIONS = 12;
const EMPTY = "__vazio__";

// coleções pedidas (?c=W27&c=S27) ou as mais recentes
export async function loadReportData(requested) {
  const values = await listClassificationValues();
  const all = sortCollections(values[103] || []);
  const valid = new Set(all.map((c) => c.code));
  let codes = (requested || []).filter((c) => valid.has(c)).slice(0, MAX_COLLECTIONS);
  if (!codes.length) codes = all.slice(0, DEFAULT_COLLECTIONS).map((c) => c.code);
  const order = new Map(all.map((c, i) => [c.code, i]));
  codes.sort((a, b) => order.get(a) - order.get(b));

  const refsByCol = {};
  const CONCURRENCY = 3;
  for (let i = 0; i < codes.length; i += CONCURRENCY) {
    const batch = codes.slice(i, i + CONCURRENCY);
    const lists = await Promise.all(batch.map((c) => listReferencesByCollection(c)));
    batch.forEach((c, j) => (refsByCol[c] = lists[j]));
  }
  return { values, allCollections: all, collections: codes.map((c) => all.find((x) => x.code === c)), refsByCol };
}

// por coleção: referências, SKUs, % preenchido por classificação, mistos
export function completeness({ collections, refsByCol }) {
  const rows = collections.map((c) => {
    const refs = refsByCol[c.code] || [];
    const by = {};
    for (const t of DIMENSIONS) {
      const filled = refs.filter((r) => r.classifications[t.code]).length;
      by[t.code] = { filled, missing: refs.length - filled, pct: refs.length ? filled / refs.length : 0 };
    }
    return {
      code: c.code,
      name: c.name,
      refs: refs.length,
      skus: refs.reduce((n, r) => n + r.skus, 0),
      mixed: refs.filter((r) => r.mixed.length).length,
      by,
    };
  });
  const total = {
    code: "Total",
    name: "",
    refs: rows.reduce((n, r) => n + r.refs, 0),
    skus: rows.reduce((n, r) => n + r.skus, 0),
    mixed: rows.reduce((n, r) => n + r.mixed, 0),
    by: Object.fromEntries(
      DIMENSIONS.map((t) => {
        const filled = rows.reduce((n, r) => n + r.by[t.code].filled, 0);
        const refs = rows.reduce((n, r) => n + r.refs, 0);
        return [t.code, { filled, missing: refs - filled, pct: refs ? filled / refs : 0 }];
      })
    ),
  };
  return { rows, total };
}

// cruzamento: linhas = valores da dimensão (+ "Sem ..."), colunas = coleções
export function pivot({ collections, refsByCol, values }, typeCode, metric = "refs") {
  const type = DIMENSIONS.find((t) => t.code === typeCode) || DIMENSIONS.find((t) => t.code === 104);
  const nameOf = new Map((values[type.code] || []).map((v) => [v.code, v.name]));
  const cells = new Map(); // valueCode -> { colCode: n }
  for (const c of collections) {
    for (const r of refsByCol[c.code] || []) {
      const v = r.classifications[type.code]?.code || EMPTY;
      if (!cells.has(v)) cells.set(v, {});
      const row = cells.get(v);
      row[c.code] = (row[c.code] || 0) + (metric === "skus" ? r.skus : 1);
    }
  }
  const rows = [...cells.entries()].map(([code, byCol]) => ({
    code: code === EMPTY ? "" : code,
    name: code === EMPTY ? `Sem ${type.name.toLowerCase()}` : nameOf.get(code) || code,
    empty: code === EMPTY,
    byCol,
    total: Object.values(byCol).reduce((a, b) => a + b, 0),
  }));
  rows.sort((a, b) => (a.empty !== b.empty ? (a.empty ? 1 : -1) : b.total - a.total || a.name.localeCompare(b.name, "pt-BR")));
  const colTotals = Object.fromEntries(collections.map((c) => [c.code, rows.reduce((n, r) => n + (r.byCol[c.code] || 0), 0)]));
  const grand = Object.values(colTotals).reduce((a, b) => a + b, 0);
  return { type, metric, rows, colTotals, grand };
}

// lista plana para Excel (cada linha = uma referência)
export function detailRows({ collections, refsByCol }) {
  const out = [];
  for (const c of collections) {
    for (const r of refsByCol[c.code] || []) {
      const cl = (t) => r.classifications[t]?.name || r.classifications[t]?.code || "";
      out.push({
        collection: c.code,
        code: r.code,
        name: r.name,
        line: cl(100),
        group: cl(101),
        type: cl(102),
        family: cl(104),
        mixed: r.mixed.length ? r.mixed.map((t) => CLASSIFICATION_TYPES.find((x) => x.code === t)?.name).join(", ") : "",
        colors: r.colors.length,
        skus: r.skus,
      });
    }
  }
  return out;
}
