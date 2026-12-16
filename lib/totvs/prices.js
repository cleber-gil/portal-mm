// Preço de venda (tipo "VENDA" na TOTVS) guardado numa tabela do Portal.
// O endpoint de preços da TOTVS é lento (~0,2 s por referência) e estoura memória com lotes grandes,
// então a tabela é preenchida em segundo plano, em lotes pequenos, e a tela só lê dela.
import { waitUntil } from "@vercel/functions";
import { totvsSearchAll } from "./client";
import { sql, ensureSchema } from "../core/db";
import { fetchBalances } from "./stock";

export const PRICE_CODE = Number(process.env.TOTVS_PRICE_CODE || 1);
// o preço é o mesmo em todas as lojas; pedir uma filial só deixa a TOTVS bem mais rápida
const PRICE_BRANCH = Number(process.env.TOTVS_PRICE_BRANCH || 5);
const BATCH = 5; // referências por chamada (10 já estourou memória na TOTVS)
const REFRESH_H = 12; // cada referência é relida a cada 12 h
const RUN_MS = 45_000; // tempo de cada rodada em segundo plano
const n = (v) => (v == null || v === "" ? null : Number(v));

let ready = null;
function ensureTables() {
  ready ??= (async () => {
    await ensureSchema();
    const db = sql();
    await db`CREATE TABLE IF NOT EXISTS product_prices (
      reference TEXT NOT NULL, color TEXT NOT NULL, size TEXT NOT NULL,
      price NUMERIC(12,2), promo NUMERIC(12,2), price_name TEXT,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (reference, color, size))`;
    // quando cada referência foi consultada (mesmo sem preço), para não pedir de novo à toa
    await db`CREATE TABLE IF NOT EXISTS product_price_refs (
      reference TEXT PRIMARY KEY, synced_at TIMESTAMPTZ NOT NULL DEFAULT now(), error TEXT)`;
    await db`CREATE TABLE IF NOT EXISTS product_price_lock (id INT PRIMARY KEY, locked_at TIMESTAMPTZ)`;
    await db`INSERT INTO product_price_lock (id, locked_at) VALUES (1, NULL) ON CONFLICT DO NOTHING`;
  })().catch((e) => { ready = null; throw e; });
  return ready;
}

async function totvsPrices(refs) {
  const items = await totvsSearchAll(
    "/api/totvsmoda/product/v2/prices/search",
    { referenceCodeList: refs },
    {
      extra: { option: { prices: [{ branchCode: PRICE_BRANCH, priceCodeList: [PRICE_CODE], isPromotionalPrice: true }] } },
      errorPrefix: "Falha ao consultar preços TOTVS",
    }
  );
  const rows = [];
  for (const it of items) {
    const p = (it.prices ?? []).find((x) => Number(x.priceCode) === PRICE_CODE && Number(x.branchCode) === PRICE_BRANCH);
    const price = n(p?.price);
    if (!(price > 0)) continue;
    const promo = n(p.promotionalPrice);
    rows.push({
      reference: String(it.referenceCode ?? ""), color: String(it.colorName ?? ""), size: String(it.sizeName ?? ""),
      price, promo: promo > 0 && promo < price ? promo : null, name: p.priceName || null,
    });
  }
  return rows;
}

async function save(db, refs, rows, error = null) {
  if (rows.length) {
    await db`INSERT INTO product_prices (reference, color, size, price, promo, price_name, updated_at)
      SELECT * , now() FROM unnest(${rows.map((r) => r.reference)}::text[], ${rows.map((r) => r.color)}::text[], ${rows.map((r) => r.size)}::text[],
        ${rows.map((r) => r.price)}::numeric[], ${rows.map((r) => r.promo)}::numeric[], ${rows.map((r) => r.name)}::text[])
      ON CONFLICT (reference, color, size) DO UPDATE SET price = EXCLUDED.price, promo = EXCLUDED.promo,
        price_name = EXCLUDED.price_name, updated_at = now()`;
  }
  await db`INSERT INTO product_price_refs (reference, synced_at, error)
    SELECT r, now(), ${error} FROM unnest(${refs}::text[]) AS r
    ON CONFLICT (reference) DO UPDATE SET synced_at = now(), error = EXCLUDED.error`;
}

// referências com saldo (lojas + matriz) que ainda não têm preço ou estão velhas
async function pendingRefs(db) {
  const [stores, matrix] = await Promise.all([fetchBalances("stores"), fetchBalances("matrix")]);
  const all = [...new Set([...stores.products, ...matrix.products].map((p) => p.reference).filter(Boolean))];
  const done = await db`SELECT reference FROM product_price_refs
    WHERE synced_at > now() - ${`${REFRESH_H} hours`}::interval`;
  const ok = new Set(done.map((r) => r.reference));
  const seen = new Set((await db`SELECT reference FROM product_price_refs`).map((r) => r.reference));
  // nunca consultadas primeiro, depois as mais antigas
  const pend = all.filter((r) => !ok.has(r));
  return { all, pending: [...pend.filter((r) => !seen.has(r)), ...pend.filter((r) => seen.has(r))] };
}

// uma rodada em segundo plano; só uma por vez (trava no banco)
export async function syncPrices() {
  await ensureTables();
  const db = sql();
  const got = await db`UPDATE product_price_lock SET locked_at = now()
    WHERE id = 1 AND (locked_at IS NULL OR locked_at < now() - interval '90 seconds') RETURNING id`;
  if (!got.length) return { skipped: true };
  const start = Date.now();
  let processed = 0;
  try {
    const { pending } = await pendingRefs(db);
    for (let i = 0; i < pending.length && Date.now() - start < RUN_MS; i += BATCH) {
      const batch = pending.slice(i, i + BATCH);
      try {
        await save(db, batch, await totvsPrices(batch));
      } catch {
        // lote recusado pela TOTVS: tenta uma referência por vez
        for (const r of batch) {
          try { await save(db, [r], await totvsPrices([r])); } catch (e) { await save(db, [r], [], String(e.message).slice(0, 200)); }
        }
      }
      processed += batch.length;
    }
  } finally {
    await db`UPDATE product_price_lock SET locked_at = NULL WHERE id = 1`;
  }
  return { processed };
}

// preços para a tela + andamento; dispara uma rodada em segundo plano se faltar algo
export async function stockPrices() {
  await ensureTables();
  const db = sql();
  const rows = await db`SELECT reference, color, size, price::float AS price, promo::float AS promo, price_name FROM product_prices`;
  const prices = {};
  let priceName = null;
  for (const r of rows) {
    prices[`${r.reference}|${r.color}|${r.size}`] = { price: r.price, promo: r.promo };
    priceName ||= r.price_name;
  }
  const { all, pending } = await pendingRefs(db);
  if (pending.length) waitUntil(syncPrices().catch(() => {}));
  return { priceName, prices, refsTotal: all.length, refsPending: pending.length };
}
