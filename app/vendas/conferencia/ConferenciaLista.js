"use client";
import { useMemo, useState } from "react";

const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const money = (v) => (v == null ? "—" : BRL.format(Number(v) || 0));
const br = (iso) => (iso ? iso.split("-").reverse().join("/") : "");

export default function ConferenciaLista({ items, reasons, exportHref }) {
  const [motivo, setMotivo] = useState("");
  const [loja, setLoja] = useState("");
  const [busca, setBusca] = useState("");
  const counts = useMemo(() => {
    const c = {};
    for (const i of items) c[i.motivo] = (c[i.motivo] || 0) + 1;
    return c;
  }, [items]);
  const lojas = useMemo(() => [...new Map(items.map((i) => [i.loja, i.lojaNome])).entries()].sort((a, b) => a[0] - b[0]), [items]);
  const t = busca.trim().toLowerCase();
  const rows = items.filter(
    (i) =>
      (!motivo || i.motivo === motivo) &&
      (!loja || String(i.loja) === loja) &&
      (!t || `${i.nota} ${i.cliente} ${i.vendPortal} ${i.vendTotvs}`.toLowerCase().includes(t))
  );
  const soma = rows.reduce((s, i) => s + (i.valorPortal || 0), 0);

  return (
    <>
      <div className="chips" role="group" aria-label="Motivo">
        <button type="button" className={!motivo ? "chip on" : "chip"} onClick={() => setMotivo("")}>Todos ({items.length})</button>
        {Object.keys(reasons).filter((k) => counts[k]).map((k) => (
          <button type="button" key={k} title={reasons[k].hint} className={motivo === k ? "chip on" : "chip"} onClick={() => setMotivo(k)}>
            {reasons[k].label} ({counts[k]})
          </button>
        ))}
      </div>
      <div className="filters">
        <div className="field">
          <label htmlFor="cLoja">Loja</label>
          <select id="cLoja" value={loja} onChange={(e) => setLoja(e.target.value)}>
            <option value="">Todas</option>
            {lojas.map(([c, n]) => <option key={c} value={c}>{c} · {n}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="cBusca">Nota, cliente ou vendedora</label>
          <input id="cBusca" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar…" />
        </div>
        <a className="btn export-btn" href={exportHref}>Exportar Excel</a>
      </div>
      {motivo ? <p className="small muted">{reasons[motivo].hint}</p> : null}
      <p className="small muted">{rows.length} linhas · {money(soma)} no Por notas</p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Motivo</th><th>Loja</th><th>Nota</th><th>Emissão</th><th>Op.</th><th>Cliente</th>
              <th className="num">Por notas</th><th className="num">TOTVS</th><th>Vendedora na nota</th><th>Vendedor TOTVS</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 1500).map((i, n) => (
              <tr key={n}>
                <td className="small">{reasons[i.motivo].label}{i.ambiguo ? <span className="tag" title="Mais de um vendedor no mesmo cliente/dia/operação"> ambíguo</span> : null}</td>
                <td>{i.lojaNome}</td>
                <td>{i.nota || "—"}{i.tipo === "Devolução" ? <span className="tag"> dev.</span> : null}</td>
                <td>{br(i.data)}</td>
                <td>{i.op}</td>
                <td>{i.cliente}</td>
                <td className="num">{money(i.valorPortal)}</td>
                <td className="num">{money(i.valorTotvs)}</td>
                <td className="small">{i.vendPortal || "—"}</td>
                <td className="small">{i.vendTotvs || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > 1500 ? <p className="small muted">Mostrando 1.500 de {rows.length}. Use os filtros ou exporte.</p> : null}
    </>
  );
}
