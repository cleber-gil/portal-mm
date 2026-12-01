import Link from "next/link";
import Shell from "../../_components/Shell";
import { Icon } from "../../_components/icons";
import { requireModule } from "@/lib/core/auth";
import MobileCollapse from "../../_components/MobileCollapse";
import {
  DIMENSIONS,
  METRICS,
  MAX_COLLECTIONS,
  loadReportData,
  completeness,
  pivot,
} from "@/lib/cadastro/reports";

export const dynamic = "force-dynamic";
export const metadata = { title: "Relatórios do cadastro" };
export const maxDuration = 60;

const n = (v) => (v ? v.toLocaleString("pt-BR") : "");
const pct = (p) => `${Math.round(p * 100)}%`;
const toArr = (v) => (Array.isArray(v) ? v : v ? [v] : []);

export default async function RelatoriosPage({ searchParams }) {
  const user = await requireModule("cadastro", "view");
  const requested = toArr(searchParams?.c);
  const typeCode = Number(searchParams?.por) || 104;
  const metric = searchParams?.medida === "skus" ? "skus" : "refs";

  let data = null;
  let error = "";
  try {
    data = await loadReportData(requested);
  } catch (e) {
    error = e.message || String(e);
  }

  const qs = new URLSearchParams();
  (data?.collections || []).forEach((c) => qs.append("c", c.code));
  qs.set("por", String(typeCode));
  qs.set("medida", metric);

  const comp = data ? completeness(data) : null;
  const pv = data ? pivot(data, typeCode, metric) : null;
  const selected = new Set((data?.collections || []).map((c) => c.code));

  // célula → tabela do cadastro já filtrada
  const cellHref = (col, row) => {
    if (row.empty)
      return `/cadastro?colecao=${encodeURIComponent(col)}&sem=${pv.type.code}`;
    if (pv.type.code === 104)
      return `/cadastro?colecao=${encodeURIComponent(col)}&familia=${encodeURIComponent(row.code)}`;
    return null;
  };

  return (
    <Shell user={user} active="cadastro">
      <div className="stack">
        <div>
          <Link
            href="/cadastro"
            className="btn ghost"
            style={{ paddingLeft: 0 }}
          >
            <Icon name="voltar" size={16} /> Cadastro de Produtos
          </Link>
          <h1 style={{ marginTop: 8 }}>Relatórios do cadastro</h1>
          <p className="text-2" style={{ marginTop: 6 }}>
            Referências e SKUs por família, linha, grupo e tipo em cada coleção,
            direto do TOTVS. Só SKUs ativos.
          </p>
        </div>

        <MobileCollapse
          label="Coleções e cruzamento"
          summary={[...selected].join(", ")}
        >
          <form method="get" className="panel stack">
            <details>
              <summary className="small text-2" style={{ cursor: "pointer" }}>
                Coleções ({selected.size} selecionadas, até {MAX_COLLECTIONS})
              </summary>
              <div className="row" style={{ marginTop: 10, gap: "6px 14px" }}>
                {(data?.allCollections || []).map((c) => (
                  <label
                    key={c.code}
                    className="small"
                    style={{
                      display: "inline-flex",
                      gap: 6,
                      alignItems: "center",
                    }}
                  >
                    <input
                      type="checkbox"
                      name="c"
                      value={c.code}
                      defaultChecked={selected.has(c.code)}
                    />
                    <span className="mono">{c.code}</span>
                  </label>
                ))}
              </div>
            </details>
            <div className="row m-fill">
              <label className="field">
                <span>Cruzar por</span>
                <select name="por" defaultValue={String(typeCode)}>
                  {DIMENSIONS.map((t) => (
                    <option key={t.code} value={t.code}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Medida</span>
                <select name="medida" defaultValue={metric}>
                  {METRICS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </label>
              <button className="btn secondary" type="submit">
                <Icon name="filtro" size={16} /> Atualizar
              </button>
              <a
                className="btn secondary"
                href={`/api/cadastro/relatorios/excel?${qs}`}
              >
                <Icon name="excel" size={16} /> Excel
              </a>
            </div>
          </form>
        </MobileCollapse>

        {error ? (
          <div className="alert error" role="alert">
            <Icon name="erro" size={16} />
            {error}
          </div>
        ) : null}

        {comp ? (
          <>
            <h2>Completude por coleção</h2>
            <div className="table-wrap" style={{ maxHeight: "none" }}>
              <table>
                <thead>
                  <tr>
                    <th>Coleção</th>
                    <th style={{ textAlign: "right" }}>Referências</th>
                    <th style={{ textAlign: "right" }}>SKUs</th>
                    {DIMENSIONS.map((t) => (
                      <th key={t.code} style={{ textAlign: "right" }}>
                        com {t.name}
                      </th>
                    ))}
                    <th style={{ textAlign: "right" }}>Mistos</th>
                  </tr>
                </thead>
                <tbody>
                  {[...comp.rows, comp.total].map((r) => (
                    <tr
                      key={r.code}
                      style={
                        r.code === "Total" ? { fontWeight: 600 } : undefined
                      }
                    >
                      <td>
                        {r.code === "Total" ? (
                          "Total"
                        ) : (
                          <Link
                            href={`/cadastro?colecao=${encodeURIComponent(r.code)}`}
                            className="mono"
                          >
                            {r.code}
                          </Link>
                        )}
                        {r.name ? (
                          <span className="muted small"> · {r.name}</span>
                        ) : null}
                      </td>
                      <td className="mono" style={{ textAlign: "right" }}>
                        {n(r.refs) || "0"}
                      </td>
                      <td className="mono" style={{ textAlign: "right" }}>
                        {n(r.skus) || "0"}
                      </td>
                      {DIMENSIONS.map((t) => {
                        const b = r.by[t.code];
                        const warn = r.refs && b.pct < 1;
                        return (
                          <td
                            key={t.code}
                            className="mono"
                            style={{ textAlign: "right" }}
                            title={`${b.missing} sem ${t.name.toLowerCase()}`}
                          >
                            <span
                              style={{
                                color: !r.refs
                                  ? undefined
                                  : warn
                                    ? "var(--warn)"
                                    : "var(--ok)",
                              }}
                            >
                              {r.refs ? pct(b.pct) : "–"}
                            </span>
                            {warn ? (
                              <span className="muted small">
                                {" "}
                                ({b.missing} sem)
                              </span>
                            ) : null}
                          </td>
                        );
                      })}
                      <td
                        className="mono"
                        style={{ textAlign: "right" }}
                        title="Referências com valores diferentes entre os SKUs"
                      >
                        {r.mixed ? (
                          <span style={{ color: "var(--warn)" }}>
                            {r.mixed}
                          </span>
                        ) : (
                          "0"
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <h2>
              {pv.type.name} × coleção ·{" "}
              {METRICS.find((m) => m.id === metric).name.toLowerCase()}
            </h2>
            <div className="table-wrap" style={{ maxHeight: "none" }}>
              <table>
                <thead>
                  <tr>
                    <th>{pv.type.name}</th>
                    {data.collections.map((c) => (
                      <th
                        key={c.code}
                        className="mono"
                        style={{ textAlign: "right" }}
                      >
                        {c.code}
                      </th>
                    ))}
                    <th style={{ textAlign: "right" }}>Total</th>
                    <th style={{ textAlign: "right" }}>% do total</th>
                  </tr>
                </thead>
                <tbody>
                  {pv.rows.map((r) => (
                    <tr key={r.code || "vazio"}>
                      <td>
                        {r.empty ? (
                          <span className="chip missing">{r.name}</span>
                        ) : (
                          r.name
                        )}
                      </td>
                      {data.collections.map((c) => {
                        const v = r.byCol[c.code];
                        const href = v ? cellHref(c.code, r) : null;
                        return (
                          <td
                            key={c.code}
                            className="mono"
                            style={{ textAlign: "right" }}
                          >
                            {href ? <Link href={href}>{n(v)}</Link> : n(v)}
                          </td>
                        );
                      })}
                      <td
                        className="mono"
                        style={{ textAlign: "right", fontWeight: 600 }}
                      >
                        {n(r.total)}
                      </td>
                      <td className="mono muted" style={{ textAlign: "right" }}>
                        {pv.grand ? pct(r.total / pv.grand) : ""}
                      </td>
                    </tr>
                  ))}
                  <tr style={{ fontWeight: 600 }}>
                    <td>Total</td>
                    {data.collections.map((c) => (
                      <td
                        key={c.code}
                        className="mono"
                        style={{ textAlign: "right" }}
                      >
                        {n(pv.colTotals[c.code]) || "0"}
                      </td>
                    ))}
                    <td className="mono" style={{ textAlign: "right" }}>
                      {n(pv.grand) || "0"}
                    </td>
                    <td />
                  </tr>
                </tbody>
              </table>
            </div>
            <span className="small muted">
              {pv.type.code === 104
                ? "Clique num número para abrir as referências no cadastro."
                : `Clique em "Sem ${pv.type.name.toLowerCase()}" para abrir as referências que faltam classificar.`}
            </span>
          </>
        ) : null}
      </div>
    </Shell>
  );
}
