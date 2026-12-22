"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Icon } from "../_components/icons";
import MobileCollapse from "../_components/MobileCollapse";

const INT = new Intl.NumberFormat("pt-BR");
const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const DT = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
const qty = (v) => INT.format(Number(v) || 0);
const money = (v) => BRL.format(Number(v) || 0);
const REFRESH_MS = 10 * 60 * 1000;
const ROW_LIMIT = 500;

const VIEWS = [
  { id: "stores", name: "Lojas", note: "Saldo 1 físico · lojas, sem Matriz e sem consignação" },
  { id: "matrix", name: "Matriz", note: "Saldo 1 físico · somente Matriz" },
  { id: "consignment", name: "Consignação", note: "Saldo pelas notas: remessa 5917 − devolução 1918 − retorno simbólico 1919, desde 01/01/2025" },
  { id: "conditional", name: "Condicional", note: "Saldo pelas notas: remessa 5912 − retorno 1913, últimos 3 meses" },
];
const FISCAL = new Set(["consignment", "conditional"]);
const TYPE_LABEL = { consignment: "Cons.", conditional: "Cond." };
const TYPE_NAME = { consignment: "Consignação", conditional: "Condicional" };
const DAY = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" });
const norm = (v) => String(v ?? "").trim().toUpperCase();
// chave da peça na loja: referência+cor+tamanho; sem referência, cai para a descrição
const skuKey = (ref, color, size, branchCode) => `${norm(ref)}|${norm(color)}|${norm(size)}@${branchCode}`;
const nameKey = (name, branchCode) => `#${norm(name)}@${branchCode}`;
const outQty = (r) => (r.out ? r.out.consignment + r.out.conditional : 0);

function download(name, type, content) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([content], { type }));
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}

// ordem dos tamanhos: números em ordem; letras PP < P < M < G < GG < XG; resto alfabético
const SIZE_ORDER = ["PP", "P", "M", "G", "GG", "XG", "XGG", "U", "UN", "UNICO", "ÚNICO"];
function sizeCmp(a, b) {
  const na = Number(a), nb = Number(b);
  if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
  const ia = SIZE_ORDER.indexOf(norm(a)), ib = SIZE_ORDER.indexOf(norm(b));
  if (ia >= 0 && ib >= 0) return ia - ib;
  return String(a).localeCompare(String(b), "pt-BR", { numeric: true });
}
// nome da peça sem o tamanho no fim (a TOTVS grava "VESTIDO X OFF WHITE 42")
const baseName = (name, size) => {
  const n = String(name || "").trim();
  const sz = String(size || "").trim();
  return sz && n.toUpperCase().endsWith(" " + sz.toUpperCase()) ? n.slice(0, -sz.length - 1) : n;
};
const CARD_LIMIT = 60;
// nome curto da loja para a tabela do celular
const LOJA_CURTA = { 1: "Matriz", 2: "E.Santo", 5: "Melo", 6: "Iguat.", 7: "Tang.", 9: "Goiân.", 10: "Noiva", 11: "Curit.", 12: "Flamb." };
const lojaCurta = (code, nome) => LOJA_CURTA[code] || (String(nome || code).length > 7 ? String(nome).slice(0, 5) + "." : String(nome || code));

// celular: uma ficha por referência + cor, com a grade loja × tamanho (mostra onde tem o tamanho que a cliente quer)
function RefCards({ rows, nameOf, colorOf, priceOf, term, money, qty }) {
  const groups = [];
  const byKey = new Map();
  for (const r of rows) {
    const k = `${r.reference}|${r.color}`;
    let g = byKey.get(k);
    if (!g) {
      g = { key: k, ref: r.reference, name: baseName(r.name, r.size), color: r.color, sizes: new Set(), lojas: new Map(), total: 0, inStore: 0, outs: [], price: null };
      byKey.set(k, g);
      groups.push(g);
    }
    g.sizes.add(r.size);
    const l = g.lojas.get(r.branchCode) || {};
    l[r.size] = { stock: (l[r.size]?.stock || 0) + r.branchStock, out: (l[r.size]?.out || 0) + outQty(r) };
    g.lojas.set(r.branchCode, l);
    g.inStore += r.branchStock;
    g.total += r.branchStock + outQty(r);
    if (r.out) for (const e of r.out.list) g.outs.push({ ...e, size: r.size });
    const pr = priceOf(r);
    if (pr && (!g.price || (pr.promo ?? pr.price) < (g.price.promo ?? g.price.price))) g.price = pr;
  }
  groups.sort((a, b) => b.inStore - a.inStore || b.total - a.total);
  const lojasTot = new Set(rows.filter((r) => r.branchStock > 0).map((r) => r.branchCode)).size;
  const refsTot = new Set(groups.map((g) => g.ref)).size;
  return (
    <div className="m-cards">
      {term ? (
        <div className="m-resumo" role="status">
          {groups.length === 0 ? (
            <>Nada encontrado para <b>“{term}”</b>. Confira a referência ou tente parte da descrição.</>
          ) : (
            <>
              <b>“{term}”</b>: {qty(refsTot)} {refsTot === 1 ? "referência" : "referências"} · {qty(groups.length)} {groups.length === 1 ? "cor" : "cores"} ·{" "}
              <b>{qty(groups.reduce((s, g) => s + g.inStore, 0))} peças</b> em {qty(lojasTot)} {lojasTot === 1 ? "loja" : "lojas"}
            </>
          )}
        </div>
      ) : (
        <p className="small muted m-dica">Digite a referência ou parte da descrição para ver em quais lojas e tamanhos a peça está.</p>
      )}
      {groups.slice(0, CARD_LIMIT).map((g) => {
        const sizes = [...g.sizes].sort(sizeCmp);
        const lojas = [...g.lojas.entries()].sort((a, b) => String(nameOf[a[0]] || "").localeCompare(String(nameOf[b[0]] || "")));
        return (
          <article className="m-card" key={g.key}>
            <header>
              <span className="mono m-ref" translate="no">{g.ref}</span>
              <span className="m-total">{qty(g.inStore)} {g.inStore === 1 ? "peça" : "peças"}</span>
            </header>
            <h3>{g.name}</h3>
            <p className="m-sub">
              <span>{g.color || "—"}</span>
              {g.price ? (
                g.price.promo ? (
                  <span><s>{money(g.price.price)}</s> <b>{money(g.price.promo)}</b></span>
                ) : (
                  <b>{money(g.price.price)}</b>
                )
              ) : null}
            </p>
            <div className="m-grade" style={{ "--cols": sizes.length }}>
              <span className="m-h">Loja</span>
              {sizes.map((z) => <span className="m-h m-num" key={z}>{z}</span>)}
              {lojas.map(([code, l]) => (
                <Fragment key={code}>
                  <span className="m-loja"><span className="store-dot" style={{ background: colorOf[code] || "#8a8a8a" }} aria-hidden="true" />{nameOf[code] || code}</span>
                  {sizes.map((z) => {
                    const c = l[z];
                    return (
                      <span key={z} className={`m-num${!c?.stock ? " m-zero" : ""}`}>
                        {c?.stock ? qty(c.stock) : "–"}
                        {c?.out ? <sup title="fora (condicional/consignação)">+{qty(c.out)}</sup> : null}
                      </span>
                    );
                  })}
                </Fragment>
              ))}
            </div>
            {g.outs.length ? (
              <details className="m-fora">
                <summary>{qty(g.outs.reduce((s, e) => s + (Number(e.quantity) || 0), 0))} fora da loja (condicional/consignação)</summary>
                <ul>
                  {g.outs.map((e, i) => (
                    <li key={i}>
                      <span className={`chip out-${e.type}`}>{TYPE_LABEL[e.type]}</span> <b>{e.personName || "—"}</b> · tam. {e.size} · {nameOf[e.branchCode] || e.branchCode} · {qty(e.days)} dias
                      {e.sellerNames?.length ? <span className="muted"> · {e.sellerNames.join(", ")}</span> : null}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </article>
        );
      })}
      {groups.length > CARD_LIMIT ? (
        <p className="small muted m-dica">Mostrando {CARD_LIMIT} de {qty(groups.length)}. Digite mais da referência para afinar.</p>
      ) : null}
    </div>
  );
}

// caixa de filtro com pesquisa e itens para marcar (como o segmentador do Power BI)
function CheckList({ title, options, value, onChange }) {
  const [q, setQ] = useState("");
  const t = q.trim().toUpperCase();
  const list = (t ? options.filter((o) => String(o).toUpperCase().includes(t)) : options).slice(0, 200);
  const toggle = (o) => onChange(value.includes(o) ? value.filter((x) => x !== o) : [...value, o]);
  return (
    <div className="pbi-box">
      <div className="pbi-box-h">
        <b>{title}</b>
        {value.length ? <button type="button" onClick={() => onChange([])} aria-label={`Limpar ${title}`}>limpar ({value.length})</button> : null}
      </div>
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Pesquisar" aria-label={`Pesquisar ${title}`} autoComplete="off" spellCheck={false} />
      <ul>
        {list.map((o) => (
          <li key={o}>
            <label>
              <input type="checkbox" checked={value.includes(o)} onChange={() => toggle(o)} />
              <span>{o}</span>
            </label>
          </li>
        ))}
        {!list.length ? <li className="muted">nada</li> : null}
      </ul>
    </div>
  );
}

// uma cor fixa por loja (pela ordem do cadastro), a mesma nas barras e na tabela
const STORE_COLORS = ["#c9a35b", "#e39a6f", "#7fae8f", "#d4848f", "#9a8cc4", "#d8b84a", "#6fa7a3", "#b07a5a", "#8a8a8a"];

function Bars({ title, rows }) {
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <section aria-label={title}>
      <div className="section-title">
        <h2>{title}</h2>
      </div>
      {rows.length === 0 ? (
        <p className="small muted">Sem saldo nos filtros atuais.</p>
      ) : (
        <div className="bars">
          {rows.map((r) => (
            <div className="bar" key={r.code} title={`${r.name}: ${qty(r.value)}`}>
              <span className="name">{r.name}</span>
              <span className="track" aria-hidden="true">
                <span className="fill" style={{ "--w": r.value / max, background: r.color }} />
              </span>
              <span className="val">{qty(r.value)}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export default function EstoqueView({ branches, restricted, canMatrix, canRawMaterial = false, initialView = "stores", initialBranch = "", initialSearch = "" }) {
  const views = VIEWS.filter((v) => v.id !== "matrix" || canMatrix);
  const nameOf = useMemo(() => Object.fromEntries(branches.map((b) => [b.code, b.name])), [branches]);
  const colorOf = useMemo(() => Object.fromEntries(branches.map((b, i) => [b.code, STORE_COLORS[i % STORE_COLORS.length]])), [branches]);
  const [view, setView] = useState(VIEWS.some((v) => v.id === initialView) && (initialView !== "matrix" || canMatrix) ? initialView : "stores");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [branch, setBranch] = useState(branches.some((b) => String(b.code) === String(initialBranch)) ? String(initialBranch) : "");
  const [search, setSearch] = useState(initialSearch);
  // celular: o texto digitado só filtra ao tocar em Buscar (ou Enter)
  const [draft, setDraft] = useState(initialSearch);
  useEffect(() => setDraft(search), [search]);
  const [color, setColor] = useState("");
  const [size, setSize] = useState("");
  const [open, setOpen] = useState(null);
  const [onlyOut, setOnlyOut] = useState(false);
  // filtros de marcar (celular, estilo Power BI): referência, cor e tamanho, vários de cada
  const [refSel, setRefSel] = useState([]);
  const [colorSel, setColorSel] = useState([]);
  const [sizeSel, setSizeSel] = useState([]);
  const [outside, setOutside] = useState(null);
  const [outsideError, setOutsideError] = useState("");
  const fiscal = FISCAL.has(view);
  // preço de venda: lido da tabela do Portal (preenchida em segundo plano); enquanto falta, relê a cada 30 s
  const [priceData, setPriceData] = useState(null);
  useEffect(() => {
    if (fiscal || view === "consignment") return;
    let off = false, timer;
    const go = () =>
      fetch("/api/estoque/precos")
        .then((r) => r.json())
        .catch(() => ({ error: "falha" }))
        .then((b) => {
          if (off) return;
          setPriceData(b);
          if (!b.error && b.refsPending > 0) timer = setTimeout(go, 30000);
        });
    go();
    return () => { off = true; clearTimeout(timer); };
  }, [view, fiscal]);
  const prices = priceData?.prices || {};
  const priceOf = (r) => prices[`${r.reference}|${r.color}|${r.size}`] || null;

  // celular: uma tela só (sem abas), com a Matriz entrando como mais uma loja nas linhas
  const [mobile, setMobile] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 760px)");
    const upd = () => setMobile(mq.matches);
    upd();
    mq.addEventListener?.("change", upd);
    return () => mq.removeEventListener?.("change", upd);
  }, []);
  useEffect(() => {
    if (mobile && view !== "stores") switchView("stores");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mobile]);
  const [matrixData, setMatrixData] = useState(null);
  useEffect(() => {
    if (!mobile || !canMatrix || view !== "stores") return undefined;
    let off = false;
    const go = () =>
      fetch("/api/estoque/saldo?scope=matrix")
        .then((r) => (r.ok ? r.json() : null))
        .then((b) => { if (!off && b?.products) setMatrixData(b); })
        .catch(() => {});
    go();
    const t = window.setInterval(go, REFRESH_MS);
    return () => { off = true; window.clearInterval(t); };
  }, [mobile, canMatrix, view]);

  const load = useCallback(() => {
    setLoading(true);
    setError("");
    const url = fiscal ? `/api/estoque/fiscal?type=${view}` : `/api/estoque/saldo?scope=${view}`;
    fetch(url)
      .then(async (r) => ({ ok: r.ok, body: await r.json() }))
      .then(({ ok, body }) => {
        if (!ok) throw new Error(body.error || "Falha ao consultar o estoque");
        setData(body);
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [view, fiscal]);

  useEffect(() => {
    setData(null);
    load();
    const t = window.setInterval(load, REFRESH_MS);
    return () => window.clearInterval(t);
  }, [load]);

  // peças em condicional/consignado (aba Lojas/Matriz): carrega à parte, a leitura das notas é lenta
  const loadOutside = useCallback(() => {
    setOutsideError("");
    fetch("/api/estoque/fora")
      .then(async (r) => ({ ok: r.ok, body: await r.json() }))
      .then(({ ok, body }) => {
        if (!ok) throw new Error(body.error || "Falha ao consultar consignação/condicional");
        setOutside(body);
      })
      .catch((e) => setOutsideError(e.message));
  }, []);

  useEffect(() => {
    if (fiscal) return undefined;
    loadOutside();
    const t = window.setInterval(loadOutside, REFRESH_MS);
    return () => window.clearInterval(t);
  }, [fiscal, loadOutside]);

  function switchView(id) {
    setView(id);
    setBranch("");
    setColor("");
    setSize("");
    setOpen(null);
    setRefSel([]);
    setColorSel([]);
    setSizeSel([]);
  }

  const branchChoices = branches.filter((b) => (view === "matrix" ? b.code === 1 : view === "stores" ? b.code !== 1 : true));

  // ---------- saldo (lojas/matriz) ----------
  const products = useMemo(
    () => (fiscal ? [] : [...(data?.products ?? []), ...(mobile && view === "stores" && matrixData?.products ? matrixData.products : [])]),
    [fiscal, data, mobile, view, matrixData]
  );
  const outEntries = useMemo(() => (!fiscal ? outside?.entries ?? [] : []), [fiscal, outside]);
  const colorOptions = useMemo(
    () => [...new Set([...products, ...outEntries].map((p) => p.color).filter(Boolean))].sort(),
    [products, outEntries]
  );
  const sizeOptions = useMemo(
    () => [...new Set([...products, ...outEntries].map((p) => p.size).filter(Boolean))].sort(),
    [products, outEntries]
  );

  // peça+loja -> quantidade fora por tipo e com quem está
  const outIndex = useMemo(() => {
    const map = new Map();
    for (const e of outEntries) {
      const key = e.reference ? skuKey(e.reference, e.color, e.size, e.branchCode) : nameKey(e.name || e.description, e.branchCode);
      const cur = map.get(key) ?? { consignment: 0, conditional: 0, list: [], sample: e };
      cur[e.type] += Number(e.quantity) || 0;
      cur.list.push(e);
      map.set(key, cur);
    }
    for (const v of map.values()) v.list.sort((a, b) => b.days - a.days);
    return map;
  }, [outEntries]);

  const stockRows = useMemo(() => {
    const term = search.trim().toUpperCase().replace(/\s+/g, "");
    const passes = (ref, name, c, s, b) =>
      (!term || (String(ref) + String(name)).toUpperCase().replace(/\s+/g, "").includes(term)) &&
      (!color || c === color) &&
      (!size || s === size) &&
      (!branch || b === Number(branch)) &&
      (!refSel.length || refSel.includes(ref)) &&
      (!colorSel.length || colorSel.includes(c)) &&
      (!sizeSel.length || sizeSel.includes(s));
    const known = new Set();
    const rows = [];
    for (const p of products) {
      for (const b of p.branches) {
        const k1 = skuKey(p.reference, p.color, p.size, b.code);
        const k2 = nameKey(p.name, b.code);
        known.add(k1);
        known.add(k2);
        if (!passes(p.reference, p.name, p.color, p.size, b.code)) continue;
        const out = outIndex.get(k1) ?? outIndex.get(k2) ?? null;
        rows.push({ ...p, branchCode: b.code, branchStock: b.stock, out });
      }
    }
    // peça que saiu inteira da loja: entra com saldo 0
    const allowedCodes = new Set(branchChoices.map((b) => b.code));
    if (mobile && view === "stores" && canMatrix) allowedCodes.add(1);
    for (const [key, out] of outIndex) {
      if (known.has(key)) continue;
      const e = out.sample;
      const code = Number(e.branchCode);
      const name = e.name || e.description;
      if (!allowedCodes.has(code) || !passes(e.reference, name, e.color, e.size, code)) continue;
      rows.push({ reference: e.reference, name, color: e.color, size: e.size, branchCode: code, branchStock: 0, out });
    }
    return (onlyOut ? rows.filter((r) => r.out) : rows).sort((a, b) =>
      onlyOut ? outQty(b) - outQty(a) || b.branchStock - a.branchStock : b.branchStock - a.branchStock || outQty(b) - outQty(a)
    );
  }, [products, outIndex, search, color, size, branch, onlyOut, branchChoices, refSel, colorSel, sizeSel, mobile, view, canMatrix]);
  // caixas Cor/Tam. do celular: só o que existe na referência pesquisada
  const [pbiColors, pbiSizes] = useMemo(() => {
    const term = search.trim().toUpperCase().replace(/\s+/g, "");
    const src = term ? products.filter((p) => (String(p.reference) + String(p.name)).toUpperCase().replace(/\s+/g, "").includes(term)) : products;
    return [
      [...new Set(src.map((p) => p.color).filter(Boolean))].sort(),
      [...new Set(src.map((p) => p.size).filter(Boolean))].sort(sizeCmp),
    ];
  }, [products, search]);
  const refOptions = useMemo(() => [...new Set(products.map((p) => p.reference).filter(Boolean))].sort(), [products]);


  // ---------- condicional/consignado ----------
  const clients = fiscal ? data?.clients ?? [] : [];
  const clientRows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return clients.filter(
      (c) =>
        (!branch || c.branchCode === Number(branch)) &&
        (!term ||
          c.personName.toLowerCase().includes(term) ||
          (c.sellerNames || []).some((s) => s.toLowerCase().includes(term)) ||
          c.products.some((p) => p.description.toLowerCase().includes(term) || String(p.sku || p.code || "").includes(term)))
    );
  }, [clients, branch, search]);

  // ---------- ordenação pelos títulos das colunas ----------
  const [sort, setSort] = useState({ key: null, dir: 1 });
  useEffect(() => setSort({ key: null, dir: 1 }), [view]);
  const cmp = (a, b) =>
    typeof a === "number" && typeof b === "number" ? a - b : String(a ?? "").localeCompare(String(b ?? ""), "pt-BR", { numeric: true, sensitivity: "base" });
  const sortBy = (rows, get) => {
    if (!sort.key || !get[sort.key]) return rows;
    const g = get[sort.key];
    return [...rows].sort((a, b) => {
      const va = g(a), vb = g(b);
      if (va == null && vb != null) return 1; // vazio sempre no fim
      if (vb == null && va != null) return -1;
      return cmp(va, vb) * sort.dir;
    });
  };
  const viewRows = sortBy(stockRows, {
    ref: (r) => r.reference, desc: (r) => r.name, cor: (r) => r.color, loja: (r) => nameOf[r.branchCode] || "", tam: (r) => r.size,
    saldo: (r) => r.branchStock, preco: (r) => { const p = priceOf(r); return p ? p.promo ?? p.price : null; },
    fora: (r) => (r.out ? (r.out.consignment || 0) + (r.out.conditional || 0) : 0),
    total: (r) => r.branchStock + outQty(r),
  });
  const viewClients = sortBy(clientRows, {
    cliente: (c) => c.personName, vend: (c) => (c.sellerNames || []).join(", "), loja: (c) => nameOf[c.branchCode] || "",
    tel: (c) => c.phone || null, dias: (c) => c.days, pecas: (c) => c.quantity, valor: (c) => c.value,
  });
  const Th = ({ k, num, children, ...rest }) => {
    const on = sort.key === k;
    return (
      <th className={`sortable${num ? " num" : ""}`} aria-sort={on ? (sort.dir > 0 ? "ascending" : "descending") : "none"} {...rest}>
        <button type="button" className="th-sort" onClick={() => setSort((s) => (s.key === k ? { key: k, dir: -s.dir } : { key: k, dir: num ? -1 : 1 }))}>
          {children}
          <span aria-hidden="true" className="th-arrow">{on ? (sort.dir > 0 ? "▲" : "▼") : "↕"}</span>
        </button>
      </th>
    );
  };

  const perBranch = useMemo(() => {
    const totals = {};
    if (fiscal) for (const c of clientRows) totals[c.branchCode] = (totals[c.branchCode] || 0) + c.quantity;
    else for (const r of stockRows) if (r.branchStock > 0) totals[r.branchCode] = (totals[r.branchCode] || 0) + r.branchStock;
    return Object.entries(totals)
      .map(([code, value]) => ({ code: Number(code), name: nameOf[code] || `Loja ${code}`, value, color: colorOf[code] || "#8a8a8a" }))
      .sort((a, b) => b.value - a.value);
  }, [fiscal, clientRows, stockRows, nameOf, colorOf]);

  // ---------- métricas ----------
  const metrics = fiscal
    ? [
        { label: "Peças em aberto", value: qty(clientRows.reduce((s, c) => s + c.quantity, 0)), primary: true },
        { label: "Valor em aberto", value: money(clientRows.reduce((s, c) => s + c.value, 0)) },
        { label: "Clientes", value: qty(clientRows.length) },
        { label: "Mais antiga (dias)", value: qty(clientRows.reduce((m, c) => Math.max(m, c.days), 0)) },
      ]
    : [
        { label: "Peças no total", value: qty(stockRows.reduce((s, r) => s + r.branchStock + outQty(r), 0)), primary: true },
        { label: "Na loja", value: qty(stockRows.reduce((s, r) => s + r.branchStock, 0)) },
        { label: "Fora (cond. + cons.)", value: qty(stockRows.reduce((s, r) => s + outQty(r), 0)) },
        { label: "SKUs (cor/tam.)", value: qty(new Set(stockRows.filter((r) => r.branchStock > 0).map((r) => `${r.reference}|${r.color}|${r.size}`)).size) },
        { label: "Referências", value: qty(new Set(stockRows.filter((r) => r.branchStock > 0).map((r) => r.reference)).size) },
      ];

  // ---------- exportação ----------
  function exportXls() {
    const lines = fiscal
      ? [
          ["Loja", "Cliente", "Vendedora", "Telefone", "Cidade", "Dias", "Produto (SKU)", "Descrição", "Qtde", "Valor"],
          ...clientRows.flatMap((c) =>
            c.products.map((p) => [nameOf[c.branchCode] || c.branchCode, c.personName, (p.sellerNames || c.sellerNames || []).join(", "), c.phone, c.city, p.days, p.sku || p.code || "", p.description, p.quantity, p.value.toFixed(2).replace(".", ",")])
          ),
        ]
      : [
          ["Referência", "Descrição", "Cor", "Loja", "Tamanho", "Na loja", "Preço de venda", "Preço promocional", "Consignação", "Condicional", "Total"],
          ...viewRows.map((r) => [r.reference, r.name, r.color, nameOf[r.branchCode] || r.branchCode, r.size, r.branchStock, ...((pr) => [pr?.price ? pr.price.toFixed(2).replace(".", ",") : "", pr?.promo ? pr.promo.toFixed(2).replace(".", ",") : ""])(priceOf(r)), r.out?.consignment || 0, r.out?.conditional || 0, r.branchStock + outQty(r)]),
        ];
    download(`estoque-${view}.xls`, "application/vnd.ms-excel", lines.map((l) => l.join("\t")).join("\n"));
  }
  function exportDoc() {
    const esc = (v) => String(v ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
    const head = ["Referência", "Descrição", "Cor", "Loja", "Tamanho", "Na loja", "Preço", "Consignação", "Condicional", "Total"];
    const html = `<table border="1"><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr>${viewRows
      .map((r) => `<tr>${[r.reference, r.name, r.color, nameOf[r.branchCode], r.size, r.branchStock, ((pr) => (pr?.promo ? `${money(pr.promo)} (de ${money(pr.price)})` : pr?.price ? money(pr.price) : ""))(priceOf(r)), r.out?.consignment || 0, r.out?.conditional || 0, r.branchStock + outQty(r)].map((v) => `<td>${esc(v)}</td>`).join("")}</tr>`)
      .join("")}</table>`;
    download(`estoque-${view}.doc`, "application/msword", html);
  }

  const daysChip = (d) => (d > 15 ? "chip danger" : d > 7 ? "chip warn" : "chip");
  const current = views.find((v) => v.id === view);

  return (
    <div className="estoque">
      <header className="head">
        <div>
          <div className="eyebrow" style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <span className="live-dot" aria-hidden="true" /> TOTVS Moda · atualiza a cada 10 min
          </div>
          <h1>Estoque</h1>
          <p>
            {current?.note}
            {restricted ? " · só as filiais liberadas para você" : ""}
          </p>
        </div>
        <div className="row no-print" style={{ gap: 8 }}>
          {canRawMaterial ? (
            <Link className="btn secondary" href="/estoque/materia-prima">
              Matéria-prima
            </Link>
          ) : null}
          <button className="btn secondary" onClick={load} disabled={loading}>
            {loading ? "Atualizando…" : "Atualizar"}
          </button>
          <button className="btn secondary" onClick={() => window.print()}>
            <Icon name="pdf" size={16} /> PDF
          </button>
          <button className="btn secondary" onClick={exportXls} disabled={loading || !data}>
            <Icon name="excel" size={16} /> Excel
          </button>
          {!fiscal ? (
            <button className="btn secondary" onClick={exportDoc} disabled={loading || !data}>
              <Icon name="word" size={16} /> Word
            </button>
          ) : null}
        </div>
      </header>

      <div className="toolbar">
        <div className="tabs" role="group" aria-label="Tipo de saldo">
          {views.map((v) => (
            <button key={v.id} type="button" aria-pressed={view === v.id} onClick={() => switchView(v.id)}>
              {v.name}
            </button>
          ))}
        </div>
        <span className="status" aria-live="polite">
          {error ? null : loading ? "Consultando a TOTVS…" : data ? `Dados de ${DT.format(new Date(data.updatedAt))}${data.refreshing ? " · atualizando em segundo plano…" : ""}` : ""}
        </span>
      </div>

      <form
        className="m-search no-print"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          setSearch(draft);
          e.currentTarget.querySelector("input")?.blur();
        }}
      >
        <Icon name="busca" size={18} />
        <input
          type="search"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={fiscal ? "Buscar cliente ou produto…" : "Buscar referência…"}
          aria-label={fiscal ? "Buscar cliente ou produto" : "Buscar referência"}
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="search"
        />
        {draft ? (
          <button type="button" className="m-limpar" aria-label="Limpar busca" onClick={() => { setDraft(""); setSearch(""); }}>
            <Icon name="fechar" size={16} />
          </button>
        ) : null}
        <button type="submit" className="m-buscar">Buscar</button>
      </form>

      <MobileCollapse summary={[branch && (nameOf[branch] || branch), color, size && `tam. ${size}`, onlyOut && "só fora"].filter(Boolean).join(" · ")}>
      <form className="filters" onSubmit={(e) => e.preventDefault()} aria-label="Filtros">
        <label className="field">
          <span>Loja</span>
          <select value={branch} onChange={(e) => setBranch(e.target.value)} name="loja">
            <option value="">{restricted ? "Todas as minhas lojas" : "Todas as lojas"}</option>
            {branchChoices.map((b) => (
              <option key={b.code} value={b.code}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field busca-field">
          <span>{fiscal ? "Cliente ou produto" : "Referência ou descrição"}</span>
          <input
            type="search"
            name="busca"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={fiscal ? "Ex.: MARIA ou VESTIDO…" : "Ex.: W27 VC 001…"}
            autoComplete="off"
            spellCheck={false}
          />
        </label>
        {!fiscal ? (
          <>
            <label className="field m-off">
              <span>Cor</span>
              <select value={color} onChange={(e) => setColor(e.target.value)} name="cor">
                <option value="">Todas</option>
                {colorOptions.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label className="field m-off">
              <span>Tamanho</span>
              <select value={size} onChange={(e) => setSize(e.target.value)} name="tamanho">
                <option value="">Todos</option>
                {sizeOptions.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label className="field check-out">
              <span>Consignação / condicional</span>
              <span className="check-line">
                <input type="checkbox" name="fora" checked={onlyOut} onChange={(e) => setOnlyOut(e.target.checked)} />
                Só peças fora
              </span>
            </label>
          </>
        ) : (
          <>
            <span />
            <span />
            <span />
          </>
        )}
        <button
          type="button"
          className="btn ghost"
          onClick={() => {
            setBranch("");
            setSearch("");
            setColor("");
            setSize("");
            setOnlyOut(false);
            setRefSel([]);
            setColorSel([]);
            setSizeSel([]);
          }}
        >
          <Icon name="fechar" size={16} /> Limpar
        </button>
      </form>
      </MobileCollapse>

      {error ? (
        <div className="alert error" role="alert" style={{ marginBottom: 20 }}>
          <Icon name="erro" size={16} />
          <span>
            Não foi possível consultar a TOTVS: {error}. Tente atualizar em alguns minutos.
            {fiscal ? " Essa consulta lê muitas notas e pode demorar até 1 minuto." : ""}
          </span>
        </div>
      ) : null}

      {loading && !data ? (
        <div className="stack" aria-busy="true">
          <div className="metrics">
            {[0, 1, 2, 3].map((i) => (
              <div className="metric" key={i}>
                <div className="skeleton" style={{ width: i ? 90 : 160, height: 30 }} />
                <div className="skeleton" style={{ width: 110, height: 12, marginTop: 8 }} />
              </div>
            ))}
          </div>
          <div className="skeleton" style={{ height: 320 }} />
          <p className="small text-2">{fiscal ? "Lendo notas fiscais na TOTVS… pode levar até 1 minuto." : "Consultando saldos na TOTVS…"}</p>
        </div>
      ) : data ? (
        <>
          <section className={`metrics stockbar${fiscal ? " fiscalbar" : ""}`} aria-label="Resumo">
            {metrics.map((m, i) => (
              <div className={`metric${m.primary ? " primary" : ""}`} key={m.label}>
                <div className="value">{m.value}</div>
                <div className="label">{m.label}</div>
              </div>
            ))}
            <div className="metric stores">
              <Bars
                title={`${fiscal ? "Peças em aberto por loja" : "Saldo por loja"} · ${qty(perBranch.length)} ${perBranch.length === 1 ? "loja" : "lojas"}`}
                rows={perBranch}
              />
            </div>
          </section>

          <div className="layout">
            <section aria-label="Detalhamento">
              <div className="section-title">
                <h2>{fiscal ? "Clientes com saldo em aberto" : "Produtos com saldo"}</h2>
                {!fiscal && priceData?.refsPending > 0 ? (
                  <span className="small muted">
                    Carregando preços da TOTVS: {qty(priceData.refsTotal - priceData.refsPending)} de {qty(priceData.refsTotal)} referências
                  </span>
                ) : null}
                {!fiscal ? (
                  <span className="small muted">
                    {outsideError
                      ? `Consignação/condicional indisponível: ${outsideError}`
                      : !outside
                        ? "Lendo consignação e condicional… (pode levar até 1 min)"
                        : "Clique numa peça com selo para ver com quem está"}
                  </span>
                ) : null}
                <span className="small muted mono">
                  {qty(fiscal ? clientRows.length : stockRows.length)} {fiscal ? "clientes" : "registros"}
                </span>
              </div>
              {!fiscal ? (
                <div className="pbi">
                  <div className="pbi-filtros">
                    <CheckList title="Cor" options={pbiColors} value={colorSel} onChange={setColorSel} />
                    <CheckList title="Tam." options={pbiSizes} value={sizeSel} onChange={setSizeSel} />
                  </div>
                  {search.trim() || refSel.length || colorSel.length || sizeSel.length ? (
                    <div className="m-resumo" role="status">
                      {stockRows.length === 0 ? (
                        <>Nada encontrado. Confira a busca ou desmarque filtros.</>
                      ) : (
                        <>
                          {search.trim() ? <><b>“{search.trim()}”</b>: </> : null}
                          {qty(new Set(stockRows.map((r) => r.reference)).size)} ref. ·{" "}
                          <b>{qty(stockRows.reduce((t, r) => t + r.branchStock, 0))} peças</b> em {qty(new Set(stockRows.filter((r) => r.branchStock > 0).map((r) => r.branchCode)).size)} lojas
                          {stockRows.some((r) => r.out) ? ` · ${qty(stockRows.reduce((t, r) => t + outQty(r), 0))} fora` : ""}
                        </>
                      )}
                    </div>
                  ) : null}
                  <div className="pbi-tabela">
                    <table>
                      <thead>
                        <tr>
                          <Th k="ref" title="Referência">REF.</Th>
                          <Th k="desc" title="Descrição">DESC.</Th>
                          <Th k="cor" title="Cor">COR</Th>
                          <Th k="loja" title="Loja">LJ</Th>
                          <Th k="tam" title="Tamanho">TM</Th>
                          <Th k="saldo" num title="Saldo na loja">SLDO</Th>
                        </tr>
                      </thead>
                      <tbody>
                        {viewRows.slice(0, ROW_LIMIT).map((r, i) => {
                          const k = `${r.reference}|${r.color}|${r.size}|${r.branchCode}|${i}`;
                          const aberto = r.out && open === k;
                          return (
                          <Fragment key={k}>
                          <tr className={r.out ? "has-out" : undefined} onClick={r.out ? () => setOpen(aberto ? null : k) : undefined}>
                            <td className="mono" translate="no">{r.reference}</td>
                            <td className="pbi-mini">
                              {baseName(r.name, r.size)}
                              {(() => {
                                const pr = priceOf(r);
                                if (pr?.promo) return <span className="pbi-preco"><s>{money(pr.price)}</s> {money(pr.promo)}</span>;
                                if (pr?.price) return <span className="pbi-preco">{money(pr.price)}</span>;
                                return null;
                              })()}
                            </td>
                            <td className="pbi-mini">{r.color}</td>
                            <td title={nameOf[r.branchCode] || ""}>{lojaCurta(r.branchCode, nameOf[r.branchCode])}</td>
                            <td className="mono">{r.size}</td>
                            <td className="num">
                              {qty(r.branchStock)}
                              {outQty(r) ? <sup title="fora (condicional/consignação): toque para ver com quem está">+{qty(outQty(r))}</sup> : null}
                            </td>
                          </tr>
                          {aberto
                            ? r.out.list.map((e, j) => (
                                <tr className="pbi-sub" key={`${k}-o${j}`}>
                                  <td colSpan={6}>
                                    <span className={`chip out-${e.type}`}>{TYPE_NAME[e.type]}</span>{" "}
                                    <b>{e.personName || "—"}</b> · {qty(e.quantity)} pç · {qty(e.days)} dias
                                    {e.sellerNames?.length ? <> · {e.sellerNames.join(", ")}</> : null}
                                    {e.phone ? <> · <a href={`tel:${String(e.phone).replace(/\D/g, "")}`}>{e.phone}</a></> : null}
                                  </td>
                                </tr>
                              ))
                            : null}
                          </Fragment>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr>
                          <td colSpan={5}>Total{stockRows.length > ROW_LIMIT ? ` (mostrando ${qty(ROW_LIMIT)} de ${qty(stockRows.length)} linhas)` : ""}</td>
                          <td className="num">{qty(stockRows.reduce((t, r) => t + r.branchStock, 0))}</td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                  <div className="pbi-lojas">
                    <Bars title="Saldo por loja" rows={perBranch} />
                  </div>
                </div>
              ) : null}
              <div className={`table-wrap${fiscal ? "" : " m-hide"}`} style={{ maxHeight: 640 }}>
                {fiscal ? (
                  <table>
                    <thead>
                      <tr>
                        <th className="expand" aria-label="Expandir"></th>
                        <Th k="cliente">Cliente</Th>
                        <Th k="vend">Vendedora</Th>
                        <Th k="loja">Loja</Th>
                        <Th k="tel">Telefone</Th>
                        <Th k="dias" num>Dias</Th>
                        <Th k="pecas" num>Peças</Th>
                        <Th k="valor" num>Valor</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {viewClients.map((c) => {
                        const key = `${c.branchCode}-${c.personCode ?? c.personName}`;
                        const expanded = open === key;
                        return (
                          <Fragment key={key}>
                            <tr>
                              <td className="expand">
                                <button
                                  type="button"
                                  className="btn ghost"
                                  style={{ padding: 4 }}
                                  aria-expanded={expanded}
                                  aria-label={`${expanded ? "Ocultar" : "Ver"} produtos de ${c.personName}`}
                                  onClick={() => setOpen(expanded ? null : key)}
                                >
                                  {expanded ? "−" : "+"}
                                </button>
                              </td>
                              <td>
                                <span className="truncate" title={c.personName} style={{ maxWidth: 240 }}>
                                  <b style={{ fontWeight: 500 }}>{c.personName || "—"}</b>
                                </span>
                                {c.city ? <div className="muted small">{c.city}</div> : null}
                              </td>
                              <td className="text-2">{c.sellerNames?.length ? c.sellerNames.join(", ") : <span className="muted">—</span>}</td>
                              <td className="text-2"><span className="store-dot" style={{ background: colorOf[c.branchCode] || "#8a8a8a" }} aria-hidden="true" />{nameOf[c.branchCode] || c.branchCode}</td>
                              <td className="mono small">{c.phone || "—"}</td>
                              <td>
                                <span className={daysChip(c.days)}>{qty(c.days)} dias</span>
                              </td>
                              <td className="num">{qty(c.quantity)}</td>
                              <td className="num">{money(c.value)}</td>
                            </tr>
                            {expanded
                              ? c.products.map((p, i) => (
                                  <tr className="sub" key={`${key}-${i}`}>
                                    <td></td>
                                    <td colSpan={4}>
                                      <span className="mono muted" translate="no">
                                        {p.sku || p.code || ""}
                                      </span>{" "}
                                      {p.description}
                                      {p.sellerNames?.length && p.sellerNames.join(", ") !== (c.sellerNames || []).join(", ") ? (
                                        <span className="muted small"> · {p.sellerNames.join(", ")}</span>
                                      ) : null}
                                    </td>
                                    <td>
                                      <span className={daysChip(p.days)}>{qty(p.days)} dias</span>
                                    </td>
                                    <td className="num">{qty(p.quantity)}</td>
                                    <td className="num">{money(p.value)}</td>
                                  </tr>
                                ))
                              : null}
                          </Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                ) : (
                  <table>
                    <thead>
                      <tr>
                        <Th k="ref">Referência</Th>
                        <Th k="desc">Descrição</Th>
                        <Th k="cor">Cor</Th>
                        <Th k="loja">Loja</Th>
                        <Th k="tam">Tam.</Th>
                        <Th k="saldo" num title="Saldo físico na loja (sem as peças em condicional/consignação)">Na loja</Th>
                        <Th k="preco" num title={priceData?.priceName ? `Tipo de preço na TOTVS: ${priceData.priceName}` : priceData?.error ? `Preço indisponível: ${priceData.error}` : "Preço de venda"}>Preço</Th>
                        <Th k="fora">Fora</Th>
                        <Th k="total" num title="Na loja + fora (condicional e consignação)">Total</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {viewRows.slice(0, ROW_LIMIT).map((r, i) => {
                        const key = `${r.reference}|${r.color}|${r.size}|${r.name}|${r.branchCode}`;
                        const expanded = r.out && open === key;
                        const toggle = r.out ? () => setOpen(expanded ? null : key) : undefined;
                        return (
                        <Fragment key={`${key}-${i}`}>
                        <tr className={r.out ? "has-out" : undefined} onClick={toggle}>
                          <td className="mono" translate="no" style={{ fontWeight: 500 }}>
                            {r.reference}
                          </td>
                          <td>
                            <span className="truncate" title={r.name} style={{ maxWidth: 260 }}>
                              {r.name}
                            </span>
                          </td>
                          <td className="text-2">{r.color}</td>
                          <td className="text-2"><span className="store-dot" style={{ background: colorOf[r.branchCode] || "#8a8a8a" }} aria-hidden="true" />{nameOf[r.branchCode] || r.branchCode}</td>
                          <td className="mono">{r.size}</td>
                          <td className="num">
                            {r.branchStock <= 2 ? <span className="chip warn">{qty(r.branchStock)}</span> : qty(r.branchStock)}
                          </td>
                          <td className="num" style={{ whiteSpace: "nowrap" }}>
                            {(() => {
                              const pr = priceOf(r);
                              if (pr?.promo) return (<><s className="text-2 small" style={{ marginRight: 6 }}>{money(pr.price)}</s><b>{money(pr.promo)}</b></>);
                              if (pr?.price) return money(pr.price);
                              return <span className="text-2" title={priceData?.refsPending ? "Preço ainda sendo carregado" : "Sem preço de venda na TOTVS"}>—</span>;
                            })()}
                          </td>
                          <td className="out-cell">
                            {r.out ? (
                              <button
                                type="button"
                                className="out-btn"
                                aria-expanded={!!expanded}
                                aria-label={`${expanded ? "Ocultar" : "Ver"} com quem está ${r.name}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggle();
                                }}
                              >
                                {["consignment", "conditional"].map((t) =>
                                  r.out[t] ? (
                                    <span key={t} className={`chip out-${t}`}>
                                      {TYPE_LABEL[t]} {qty(r.out[t])}
                                    </span>
                                  ) : null
                                )}
                              </button>
                            ) : null}
                          </td>
                          <td className="num" style={{ fontWeight: 600 }}>{qty(r.branchStock + outQty(r))}</td>
                        </tr>
                        {expanded
                          ? r.out.list.map((e, j) => (
                              <tr className="sub" key={`${key}-o${j}`}>
                                <td>
                                  <span className={`chip out-${e.type}`}>{TYPE_NAME[e.type]}</span>
                                </td>
                                <td colSpan={2}>
                                  <b style={{ fontWeight: 500 }}>{e.personName || "—"}</b>
                                  {e.city ? <span className="muted"> · {e.city}</span> : null}
                                  {e.sellerNames?.length ? <div className="muted small">Vendedora: {e.sellerNames.join(", ")}</div> : null}
                                </td>
                                <td className="mono">{e.phone || "—"}</td>
                                <td>{e.since ? `desde ${DAY.format(new Date(e.since))}` : ""}</td>
                                <td className="num">{qty(e.quantity)}</td>
                                <td></td>
                                <td colSpan={2}>
                                  <span className={daysChip(e.days)}>{qty(e.days)} dias</span>{" "}
                                  <button
                                    type="button"
                                    className="btn ghost"
                                    style={{ padding: "2px 8px", fontSize: 12 }}
                                    onClick={() => {
                                      switchView(e.type);
                                      setSearch(e.personName || "");
                                    }}
                                  >
                                    Ver cliente
                                  </button>
                                </td>
                              </tr>
                            ))
                          : null}
                        </Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                )}
                {(fiscal ? clientRows.length : stockRows.length) === 0 ? (
                  <div className="empty">
                    <Icon name="busca" size={24} />
                    <b>{fiscal ? "Nada em aberto nesses filtros." : onlyOut ? "Nenhuma peça fora nesses filtros." : "Nenhum produto com saldo nesses filtros."}</b>
                    <span>Confira a busca ou limpe os filtros.</span>
                  </div>
                ) : null}
                {!fiscal && stockRows.length > ROW_LIMIT ? (
                  <div className="limit">
                    Exibindo os primeiros {qty(ROW_LIMIT)} de {qty(stockRows.length)} registros. Use os filtros para refinar; a exportação
                    traz todos.
                  </div>
                ) : null}
              </div>
            </section>
          </div>
        </>
      ) : null}
    </div>
  );
}
