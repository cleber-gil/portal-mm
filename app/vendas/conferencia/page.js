import Shell from "../../_components/Shell";
import { requireAdmin } from "@/lib/core/auth";
import { defaultDates } from "@/lib/sales/report";
import { getReconciliation, REASONS } from "@/lib/sales/reconcile";
import VendasTabs from "../VendasTabs";
import ConferenciaLista from "./ConferenciaLista";
import "../vendas.css";
import "./conferencia.css";

export const dynamic = "force-dynamic";
export const maxDuration = 300;
export const metadata = { title: "Conferência TOTVS" };

const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const money = (v) => BRL.format(Number(v) || 0);
const signed = (v) => (v > 0 ? "+ " : v < 0 ? "− " : "") + BRL.format(Math.abs(Number(v) || 0));

export default async function ConferenciaPage({ searchParams }) {
  const user = await requireAdmin();
  const d = defaultDates();
  const start = searchParams?.start || d.start;
  const end = searchParams?.end || d.end;

  let r = null;
  let errorMsg = "";
  try {
    r = await getReconciliation({ start, end });
  } catch (e) {
    errorMsg = e.message || String(e);
  }
  const q = new URLSearchParams({ start, end }).toString();
  const b = r?.bridge;
  const resto = r ? r.totalPortal - r.totalTotvs - (b.fora.reduce((s, x) => s + x.valor, 0) + b.semMov + b.semNota + b.valor) : 0;

  return (
    <Shell user={user} active="vendas">
      <div className="vendas conf">
        <header className="head">
          <div>
            <div className="eyebrow">Painel de Vendas · somente administrador</div>
            <h1>Conferência TOTVS</h1>
            <p>Por que o Por notas não bate com o movimento da TOTVS (mesma base do Analítico e do relatório COMR011).</p>
          </div>
        </header>

        <VendasTabs user={user} active="conferencia" query={q} />

        <form className="filters" method="get" aria-label="Período">
          <div className="field">
            <label htmlFor="start">Data inicial</label>
            <input type="date" id="start" name="start" defaultValue={start} />
          </div>
          <div className="field">
            <label htmlFor="end">Data final</label>
            <input type="date" id="end" name="end" defaultValue={end} />
          </div>
          <button className="btn" type="submit">Conferir</button>
        </form>

        {errorMsg ? (
          <div className="alert error" role="alert">Não consegui carregar a conferência: {errorMsg}</div>
        ) : (
          <>
            <section className="conf-sec">
              <h2>1. Do movimento TOTVS ao Por notas</h2>
              <div className="ponte">
                <div className="ponte-row total"><span>Movimento TOTVS (Analítico)</span><b>{money(r.totalTotvs)}</b></div>
                {b.fora.map((x) => (
                  <div className="ponte-row" key={x.op} title={REASONS.fora.hint}>
                    <span>Operação fora do Analítico · {x.nome ? `${x.op} · ${x.nome.replace(/^\d+\s*-\s*/, "")}` : x.op}</span><b>{signed(x.valor)}</b>
                  </div>
                ))}
                {[["semMov", b.semMov], ["semNota", b.semNota], ["valor", b.valor]].map(([k, v]) =>
                  Math.abs(v) >= 0.5 ? (
                    <div className="ponte-row" key={k} title={REASONS[k].hint}><span>{REASONS[k].label}</span><b>{signed(v)}</b></div>
                  ) : null
                )}
                {Math.abs(resto) >= 0.5 ? <div className="ponte-row"><span>Arredondamentos</span><b>{signed(resto)}</b></div> : null}
                <div className="ponte-row total"><span>Por notas</span><b>{money(r.totalPortal)}</b></div>
              </div>
              <p className="small muted">Vendas entre matriz e filiais ficam fora dos dois lados. Passe o mouse em cada linha para ver o que significa.</p>
            </section>

            <section className="conf-sec">
              <h2>2. Por vendedora</h2>
              <div className="table-wrap" style={{ maxHeight: 520 }}>
                <table>
                  <thead>
                    <tr>
                      <th>Vendedora</th>
                      <th className="num">Por notas</th>
                      <th className="num">Movimento TOTVS</th>
                      <th className="num">Diferença</th>
                      <th>Motivo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.sellers.map((s) => (
                      <tr key={s.k} className={Math.abs(s.diff) < 1 ? "ok-row" : undefined}>
                        <td>{s.name}</td>
                        <td className="num">{money(s.portal)}</td>
                        <td className="num">{money(s.totvs)}</td>
                        <td className={`num ${Math.abs(s.diff) < 1 ? "ok" : "bad"}`}>{Math.abs(s.diff) < 1 ? "bate" : signed(s.diff)}</td>
                        <td className="small">
                          {Object.entries(s.motivos)
                            .filter(([, v]) => Math.abs(v) >= 1)
                            .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
                            .map(([k, v]) => `${REASONS[k].label} ${signed(v)}`)
                            .join(" · ")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="conf-sec">
              <h2>3. Notas com diferença</h2>
              <ConferenciaLista items={r.items} reasons={REASONS} exportHref={`/api/vendas/conferencia?${q}`} />
            </section>
          </>
        )}
      </div>
    </Shell>
  );
}
