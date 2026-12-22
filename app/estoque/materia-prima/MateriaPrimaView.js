"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Icon } from "../../_components/icons";

const NUM = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const INT = new Intl.NumberFormat("pt-BR");
const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const DT = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
const ROW_LIMIT = 500;

const ORIGENS = [
  { id: "", name: "Todas" },
  { id: "PROPRIA", name: "Própria" },
  { id: "SEM TINGIR", name: "Sem tingir" },
  { id: "SEM NF", name: "Sem NF" },
];
const ORIGIN_CHIP = { PROPRIA: "", "SEM TINGIR": "warn", "SEM NF": "danger" };
const ORIGIN_HELP = {
  PROPRIA: "Nota de compra da própria referência",
  "SEM TINGIR": "Referência tinta: fornecedor da compra da referência sem tingir",
  "SEM NF": "Nenhuma nota de compra encontrada na TOTVS",
};
const COLS = [
  ["ref", "Grupo"],
  ["name", "Descrição"],
  ["unit", "Esp."],
  ["qty", "Físico", true],
  ["cost", "Custo últ. compra", true],
  ["value", "Valor total", true],
  ["supplier", "Fornecedor"],
  ["invoice", "NF última", true],
  ["invoiceDate", "Data NF"],
  ["origin", "Origem"],
];
const dateBr = (iso) => (iso ? iso.split("-").reverse().join("/") : "—");

export default function MateriaPrimaView() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [origem, setOrigem] = useState("");
  const [draft, setDraft] = useState("");
  const [busca, setBusca] = useState("");
  const [sort, setSort] = useState({ key: "ref", dir: 1 });

  const load = useCallback(() => {
    setLoading(true);
    setError("");
    fetch("/api/estoque/materia-prima")
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || `Erro ${r.status}`);
        setData(j);
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);
  useEffect(load, [load]);

  const term = busca.trim().toUpperCase();
  const rows = useMemo(() => {
    if (!data) return [];
    const list = data.rows.filter(
      (r) =>
        (!origem || r.origin === origem) &&
        (!term || [r.ref, r.name, r.supplier, r.supplierDoc, String(r.invoice ?? "")].some((v) => String(v || "").toUpperCase().includes(term)))
    );
    const { key, dir } = sort;
    return list.sort((a, b) => {
      const x = a[key] ?? "", y = b[key] ?? "";
      return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "pt-BR", { numeric: true })) * dir;
    });
  }, [data, origem, term, sort]);

  const totals = useMemo(() => {
    const t = { value: 0, PROPRIA: 0, "SEM TINGIR": 0, "SEM NF": 0 };
    for (const r of rows) {
      t.value += r.value;
      t[r.origin] += 1;
    }
    return t;
  }, [rows]);

  const excelHref = `/api/estoque/materia-prima/excel?${new URLSearchParams({ ...(origem ? { origem } : {}), ...(term ? { busca: term } : {}) })}`;

  function Th({ k, label, num }) {
    const on = sort.key === k;
    return (
      <th
        className={`sortable${num ? " num" : ""}`}
        aria-sort={on ? (sort.dir > 0 ? "ascending" : "descending") : "none"}
      >
        <button type="button" className="th-sort" onClick={() => setSort((s) => ({ key: k, dir: s.key === k ? -s.dir : num ? -1 : 1 }))}>
          {label}
          {on ? (sort.dir > 0 ? " ▲" : " ▼") : ""}
        </button>
      </th>
    );
  }

  return (
    <div className="estoque mp">
      <header className="head">
        <div>
          <div className="eyebrow">
            <Link href="/estoque">Estoque</Link> · <Link href="/estoque/credito-cbs">Crédito CBS</Link> · TOTVS Moda · atualiza a cada 30 min
          </div>
          <h1>Matéria-prima · última compra</h1>
          <p>
            Saldo físico da Matriz (grupos 01 e 02) a custo de última compra, com o fornecedor e a nota da última compra.
          </p>
        </div>
        <div className="row no-print head-actions" style={{ gap: 8 }}>
          <button className="btn secondary" onClick={load} disabled={loading}>
            {loading ? "Atualizando…" : "Atualizar"}
          </button>
          <a className={`btn secondary${!data ? " disabled" : ""}`} href={data ? excelHref : undefined} aria-disabled={!data}>
            <Icon name="excel" size={16} /> Excel
          </a>
        </div>
      </header>

      <div className="toolbar">
        <div className="tabs" role="group" aria-label="Origem do fornecedor">
          {ORIGENS.map((o) => (
            <button key={o.id || "todas"} type="button" aria-pressed={origem === o.id} onClick={() => setOrigem(o.id)} title={ORIGIN_HELP[o.id] || ""}>
              {o.name}
            </button>
          ))}
        </div>
        <span className="status" aria-live="polite">
          {error ? null : loading ? "Consultando a TOTVS…" : data ? `Dados de ${DT.format(new Date(data.updatedAt))} · notas de compra desde ${dateBr(data.invoicesFrom)}` : ""}
        </span>
      </div>

      <form
        className="filters no-print mp-filters"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          setBusca(draft);
        }}
      >
        <div className="field">
          <label htmlFor="mp-busca">Buscar</label>
          <input id="mp-busca" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Grupo, descrição, fornecedor, CNPJ ou nº da nota" />
        </div>
        <div className="row m-fill" style={{ gap: 8 }}>
          <button className="btn" type="submit">Filtrar</button>
          {busca ? (
            <button className="btn secondary" type="button" onClick={() => { setDraft(""); setBusca(""); }}>
              Limpar
            </button>
          ) : null}
        </div>
      </form>

      {error ? (
        <div className="alert error" role="alert">
          {error} <button className="btn secondary" onClick={load}>Tentar de novo</button>
        </div>
      ) : loading && !data ? (
        <div>
          <div className="skeleton" style={{ height: 320 }} />
          <p className="small text-2">Lendo saldos, custos e notas de compra na TOTVS… na primeira vez pode levar até 2 minutos.</p>
        </div>
      ) : data ? (
        <>
          <section className="metrics" aria-label="Resumo">
            <div className="metric primary">
              <div className="value">{BRL.format(totals.value)}</div>
              <div className="label">Valor em estoque · {INT.format(rows.length)} grupos</div>
            </div>
            <div className="metric">
              <div className="value">{INT.format(totals.PROPRIA)}</div>
              <div className="label">Nota própria</div>
            </div>
            <div className="metric">
              <div className="value">{INT.format(totals["SEM TINGIR"])}</div>
              <div className="label">Pela compra sem tingir</div>
            </div>
            <div className="metric">
              <div className="value">{INT.format(totals["SEM NF"])}</div>
              <div className="label">Sem nota de compra</div>
            </div>
          </section>

          <div className="table-wrap m-cards-wrap" style={{ maxHeight: 640 }}>
            <table className="m-cards">
              <thead>
                <tr>
                  {COLS.map(([k, label, num]) => (
                    <Th key={k} k={k} label={label} num={num} />
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, ROW_LIMIT).map((r) => (
                  <tr key={r.ref}>
                    <td className="mono m-hide" translate="no">{r.ref}</td>
                    <td className="m-hide">{r.name}</td>
                    <td className="m-hide">{r.unit}</td>
                    <td className="m-head m-only-cell">
                      <span className="mono" translate="no">{r.ref}</span> <span>{r.name}</span>
                    </td>
                    <td className="num" data-label={`Físico${r.unit ? ` (${r.unit})` : ""}`}>{NUM.format(r.qty)}</td>
                    <td className="num" data-label="Custo últ. compra">{NUM.format(r.cost)}</td>
                    <td className="num" data-label="Valor total">{NUM.format(r.value)}</td>
                    <td className="m-full" data-label="Fornecedor" title={r.supplierDoc || ""}>{r.supplier || "—"}</td>
                    <td className="num" data-label="NF última">{r.invoice ?? "—"}</td>
                    <td data-label="Data NF">{dateBr(r.invoiceDate)}</td>
                    <td data-label="Origem">
                      <span className={`chip ${ORIGIN_CHIP[r.origin]}`} title={ORIGIN_HELP[r.origin]}>
                        {r.origin}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length > ROW_LIMIT ? (
              <div className="limit">
                Exibindo os primeiros {INT.format(ROW_LIMIT)} de {INT.format(rows.length)} grupos. Use a busca para refinar; o Excel traz todos.
              </div>
            ) : null}
          </div>
        </>
      ) : null}
    </div>
  );
}
