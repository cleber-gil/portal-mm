import Shell from "../../_components/Shell";
import { requireAdmin } from "@/lib/core/auth";
import { defaultDates } from "@/lib/sales/report";
import { diagnoseSales } from "@/lib/sales/diagnostics";
import { BRANCHES } from "@/lib/config/branches";
import VendasTabs from "../VendasTabs";
import "../vendas.css";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const metadata = { title: "Diagnóstico de vendas" };

const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const INT = new Intl.NumberFormat("pt-BR");
const money = (v) => BRL.format(Number(v) || 0);
const num = (v) => INT.format(Number(v) || 0);

const MODEL_LABEL = { Sales: "Venda", SaleReturns: "Devolução de venda" };

export default async function DiagnosticoPage({ searchParams }) {
  const user = await requireAdmin();
  const defaults = defaultDates();
  const start = searchParams?.start || defaults.start;
  const end = searchParams?.end || defaults.end;
  const branch = searchParams?.branch || "";

  let data = null;
  let errorMsg = "";
  try {
    data = await diagnoseSales({ start, end, branch });
  } catch (e) {
    errorMsg = e.message || String(e);
  }
  const a = data?.analytics;
  const f = data?.fiscal;

  return (
    <Shell user={user} active="vendas">
      <div className="vendas">
        <header className="head">
          <div>
            <div className="eyebrow">Painel de Vendas · somente administrador</div>
            <h1>Diagnóstico por operação / CFOP</h1>
            <p>Tudo o que o TOTVS devolve no período, separado pelo que o painel conta hoje e pelo que fica de fora.</p>
          </div>
        </header>

        <VendasTabs user={user} active="diagnostico" query={new URLSearchParams({ start, end }).toString()} />

        <form className="filters" method="get" aria-label="Filtros">
          <div className="field">
            <label htmlFor="start">Data inicial</label>
            <input type="date" id="start" name="start" defaultValue={start} />
          </div>
          <div className="field">
            <label htmlFor="end">Data final</label>
            <input type="date" id="end" name="end" defaultValue={end} />
          </div>
          <div className="field">
            <label htmlFor="branch">Filial</label>
            <select id="branch" name="branch" defaultValue={branch}>
              <option value="">Todas as filiais</option>
              {BRANCHES.map((b) => (
                <option key={b.code} value={b.code}>
                  {b.code} · {b.name}
                </option>
              ))}
            </select>
          </div>
          <button className="btn" type="submit">Consultar</button>
        </form>

        {errorMsg ? (
          <div className="alert error" role="alert">{errorMsg}</div>
        ) : (
          <>
            <section style={{ marginBottom: 32 }}>
              <div className="section-title">
                <h2>1. Movimento fiscal (Analytics — mesma base do painel)</h2>
                {a?.lines != null ? <span className="small muted">{num(a.lines)} linhas</span> : null}
              </div>
              {a?.error ? (
                <div className="alert error">{a.error}</div>
              ) : (
                <>
                  <p>
                    Painel hoje: <b>{money(a.panel.clients)}</b> (sem vendas do grupo, padrão) ·{" "}
                    <b>{money(a.panel.all)}</b> (com o grupo)
                  </p>
                  <div className="table-wrap" style={{ maxHeight: 520 }}>
                    <table>
                      <thead>
                        <tr>
                          <th>Conta no painel?</th>
                          <th>Modelo</th>
                          <th>Operação</th>
                          <th>CFOP</th>
                          <th className="num">Linhas</th>
                          <th className="num">Peças</th>
                          <th className="num">Bruto</th>
                          <th className="num">Desconto</th>
                          <th className="num">Líquido</th>
                          <th className="num">Líquido do grupo</th>
                          <th>Filiais</th>
                        </tr>
                      </thead>
                      <tbody>
                        {a.rows.map((r, i) => (
                          <tr key={i} className={r.counted ? undefined : "muted-row"}>
                            <td>{r.counted ? (r.model === "SaleReturns" ? "Sim (subtrai)" : "Sim (soma)") : "NÃO"}</td>
                            <td>{MODEL_LABEL[r.model] || r.model}</td>
                            <td>{[r.operationCode, r.operationName].filter(Boolean).join(" · ") || "—"}</td>
                            <td>{r.cfop || "—"}</td>
                            <td className="num">{num(r.lines)}</td>
                            <td className="num">{num(r.quantity)}</td>
                            <td className="num">{money(r.gross)}</td>
                            <td className="num">{money(r.discount)}</td>
                            <td className="num">{money(r.net)}</td>
                            <td className="num">{money(r.groupNet)}</td>
                            <td className="small">{r.branches.join(", ")}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <details style={{ marginTop: 8 }}>
                    <summary className="small">Campos que a API devolve</summary>
                    <code className="small">{a.fields.join(", ")}</code>
                  </details>
                </>
              )}
            </section>

            <section>
              <div className="section-title">
                <h2>2. Notas fiscais (operação + CFOP dos itens)</h2>
                {f?.invoices != null ? <span className="small muted">{num(f.invoices)} notas</span> : null}
              </div>
              {f?.error ? (
                <div className="alert error">{f.error}</div>
              ) : (
                <>
                  {f.truncated.length ? (
                    <div className="alert warn">Limite de páginas atingido em: {f.truncated.join(", ")}. Reduza o período.</div>
                  ) : null}
                  <div className="table-wrap" style={{ maxHeight: 520 }}>
                    <table>
                      <thead>
                        <tr>
                          <th>Operação</th>
                          <th>Tipo</th>
                          <th>CFOP</th>
                          <th>Situação</th>
                          <th className="num">Notas</th>
                          <th className="num">Peças</th>
                          <th className="num">Valor dos itens</th>
                          <th>Filiais</th>
                        </tr>
                      </thead>
                      <tbody>
                        {f.rows.map((r, i) => (
                          <tr key={i}>
                            <td>{[r.operationCode, r.operationName].filter(Boolean).join(" · ") || "—"}</td>
                            <td>{r.movement || "—"}</td>
                            <td>{r.cfop}</td>
                            <td>{r.status}</td>
                            <td className="num">{num(r.invoices)}</td>
                            <td className="num">{num(r.quantity)}</td>
                            <td className="num">{money(r.net)}</td>
                            <td className="small">{r.branches.join(", ")}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <details style={{ marginTop: 8 }}>
                    <summary className="small">Campos que a API devolve</summary>
                    <p className="small"><b>Nota:</b> <code>{f.fields.join(", ")}</code></p>
                    <p className="small"><b>Item:</b> <code>{f.itemFields.join(", ")}</code></p>
                  </details>
                </>
              )}
            </section>
          </>
        )}
      </div>
    </Shell>
  );
}
