// Linha (100), coleção (103) e família (104) de cada produto vendido, pelo cadastro de classificações do TOTVS.
// Aceita código de referência ou de produto (o item da nota pode vir com qualquer um dos dois).
import { totvsSearchAll } from "./client";
import { collectionOf } from "../sales/report";

const TTL = 60 * 60 * 1000;
const cache = new Map(); // código -> { linha, familia, colecao, expires }
const name = (cls, t) => (cls || []).find((c) => Number(c.typeCode) === t)?.name?.trim() || "";

async function search(filter) {
  return totvsSearchAll("/api/totvsmoda/product/v2/products/search", filter, {
    pageSize: 1000,
    extra: { option: { branchInfoCode: 1 }, expand: "classifications" },
    errorPrefix: "Erro ao consultar classificações dos produtos",
  });
}

export async function classifyCodes(codes) {
  const now = Date.now();
  const out = new Map();
  const missing = [];
  for (const c of new Set(codes.filter(Boolean).map(String))) {
    const hit = cache.get(c);
    if (hit && hit.expires > now) out.set(c, hit);
    else missing.push(c);
  }
  let error = "";
  const numeric = missing.filter((c) => /^\d+$/.test(c));
  const refs = missing.filter((c) => !/^\d+$/.test(c));
  const jobs = [];
  for (let i = 0; i < refs.length; i += 50) jobs.push({ referenceCodeList: refs.slice(i, i + 50) });
  for (let i = 0; i < numeric.length; i += 200) jobs.push({ productCodeList: numeric.slice(i, i + 200).map(Number) });
  const CONC = 4;
  for (let i = 0; i < jobs.length; i += CONC) {
    const settled = await Promise.allSettled(jobs.slice(i, i + CONC).map(search));
    for (const s of settled) {
      if (s.status === "rejected") { error = s.reason?.message || String(s.reason); continue; }
      for (const p of s.value) {
        const ref = String(p.referenceCode ?? p.ReferenceCode ?? "");
        const prev = cache.get(ref);
        const e = {
          linha: name(p.classifications, 100) || prev?.linha || "",
          familia: name(p.classifications, 104) || prev?.familia || "",
          colecao: name(p.classifications, 103) || prev?.colecao || "",
          expires: now + TTL,
        };
        if (ref) cache.set(ref, e);
        if (p.productCode != null) cache.set(String(p.productCode), e);
      }
    }
  }
  for (const c of missing) {
    const e = cache.get(c);
    if (e) out.set(c, e);
  }
  // sem cadastro: coleção pelo prefixo da referência
  for (const c of new Set(codes.filter(Boolean).map(String))) {
    const e = out.get(c) || { linha: "", familia: "", colecao: "" };
    out.set(c, {
      linha: e.linha || "Sem linha",
      familia: e.familia || "Sem família",
      colecao: e.colecao || (collectionOf(c) !== "—" ? collectionOf(c) : "Sem coleção"),
    });
  }
  return { map: out, error };
}
