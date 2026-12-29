import Shell from "../../_components/Shell";
import { Icon } from "../../_components/icons";
import { requireSeller, canAccess } from "@/lib/core/auth";
import { getSellerReport } from "@/lib/sales/sellerReport";
import "../vendas.css";
import "./minhas.css";

export const dynamic = "force-dynamic";
export const maxDuration = 300;
export const metadata = { title: "Minhas vendas" };

// Tela da vendedora (pensada para o celular): vendas da carteira + vendas que ela atendeu, e a meta dela.
// Sem exportação, sem ranking e sem vendas de outras carteiras.
const BRL0 = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const INT = new Intl.NumberFormat("pt-BR");
const PCT = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 0 });
const money = (v) => BRL0.format(Number(v) || 0);
const br = (iso) => (iso ? iso.split("-").reverse().join("/") : "");
const ISO = /^\d{4}-\d{2}-\d{2}$/;

function todayIso() {
  return new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);
}
function quickPeriods() {
  const t = todayIso();
  const [y, m] = t.split("-").map(Number);
  const first = (yy, mm) => `${yy}-${String(mm).padStart(2, "0")}-01`;
  const lastDay = (yy, mm) => new Date(Date.UTC(yy, mm, 0)).toISOString().slice(0, 10);
  const pm = m === 1 ? [y - 1, 12] : [y, m - 1];
  return [
    { id: "mes", label: "Este mês", start: first(y, m), end: t },
    { id: "passado", label: "Mês passado", start: first(pm[0], pm[1]), end: lastDay(pm[0], pm[1]) },
    { id: "3m", label: "3 meses", start: minStart(t), end: t },
  ];
}

// erro da TOTVS em linguagem simples (o detalhe técnico vai entre parênteses, curto)
function amigavel(msg) {
  if (/OutOfMemory|HTTP 5\d\d|HTTP 429|timeout/i.test(msg)) return "A TOTVS está sobrecarregada e não respondeu agora. Tente de novo em 1 minuto.";
  return msg.length > 160 ? msg.slice(0, 160) + "…" : msg;
}

// consulta limitada a 3 meses: do dia 1º de dois meses antes do mês final até o dia final
const MAX_MESES = 3;
function minStart(end) {
  const [y, m] = end.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - MAX_MESES, 1));
  return d.toISOString().slice(0, 10);
}

const ORIGEM = { atendida: "Atendida por mim", carteira: "Minha carteira", ambas: "Carteira · atendida por mim" };

export default async function MinhasVendasPage({ searchParams }) {
  const user = await requireSeller();
  const temCrm = canAccess(user, "crm");
  const periods = quickPeriods();
  const end = ISO.test(searchParams?.end || "") ? searchParams.end : periods[0].end;
  let start = ISO.test(searchParams?.start || "") ? searchParams.start : periods[0].start;
  const limite = minStart(end);
  const cortado = start < limite;
  if (cortado) start = limite;

  let r = null;
  let errorMsg = "";
  if (start > end) errorMsg = "Período inválido: a data inicial é depois da final.";
  else {
    try {
      r = await getSellerReport(user, { start, end });
    } catch (e) {
      errorMsg = amigavel(e.message || String(e));
    }
  }
  const t = r?.total;
  const metaCor = r?.meta ? (r.meta.pct >= 1 ? "ok" : r.meta.pct >= 0.7 ? "mid" : "low") : "";

  return (
    <Shell user={user} active="vendas">
      <div className="vendas minhas">
        <header className="mv-head">
          <h1>Minhas vendas</h1>
          <p className="muted small">{br(start)} a {br(end)}</p>
        </header>

        <nav className="seg mv-periods" aria-label="Período">
          {periods.map((p) => (
            <a key={p.id} href={`/vendas/minhas?start=${p.start}&end=${p.end}`} aria-current={p.start === start && p.end === end ? "page" : undefined}>
              {p.label}
            </a>
          ))}
        </nav>
        <form className="mv-dates" method="get" aria-label="Escolher período">
          <input type="date" name="start" defaultValue={start} min={limite} aria-label="Data inicial" />
          <input type="date" name="end" defaultValue={end} aria-label="Data final" />
          <button className="btn secondary" type="submit">Ver</button>
        </form>

        {cortado ? (
          <div className="alert info" role="status">A consulta vai até 3 meses: o período começa em {br(start)}.</div>
        ) : null}
        {errorMsg ? (
          <div className="alert error" role="alert"><Icon name="erro" size={16} /> {errorMsg}</div>
        ) : null}
        {r?.pendentes?.length ? (
          <div className="alert warn" role="status">
            Ainda carregando {r.pendentes.length === 1 ? "o mês" : "os meses"} {r.pendentes.map((m) => m.split("-").reverse().join("/")).join(", ")} da TOTVS.
            Os totais abaixo ainda não incluem {r.pendentes.length === 1 ? "esse mês" : "esses meses"}: <a href="">atualize a página</a> em 1 minuto.
            {r.erroTotvs ? ` (${amigavel(r.erroTotvs)})` : ""}
          </div>
        ) : null}
        {r?.carteiraError ? (
          <div className="alert warn" role="status">
            Não consegui ler sua carteira no CRM agora; aparecem só as vendas que você atendeu. ({r.carteiraError})
          </div>
        ) : null}

        {r ? (
          <>
            {r.meta ? (
              <section className={`mv-meta ${metaCor}`} aria-label="Minha meta">
                <div className="mv-meta-top">
                  <span>Minha meta</span>
                  <b>{PCT.format(r.meta.pct)}</b>
                </div>
                <div className="mv-meta-bar" aria-hidden="true"><i style={{ width: `${Math.min(100, r.meta.pct * 100)}%` }} /></div>
                <div className="mv-meta-kv small">
                  <span>{money(r.meta.real)} de {money(r.meta.valor)}</span>
                  <span>{r.meta.falta ? `faltam ${money(r.meta.falta)}` : "meta batida 🎉"}</span>
                </div>
                {r.meta.projPct != null ? <p className="small muted">Projeção do mês: {PCT.format(r.meta.projPct)}</p> : null}
              </section>
            ) : (
              <p className="small muted mv-sem-meta">Sem meta cadastrada para este período.</p>
            )}

            <section className="mv-kpis" aria-label="Resumo">
              <div className="mv-kpi big">
                <span>Total (carteira + atendidas)</span>
                <b>{money(t.liq)}</b>
              </div>
              <div className="mv-kpi">
                <span>Atendidas por mim</span>
                <b>{money(t.atendidas)}</b>
              </div>
              <div className="mv-kpi">
                <span>Carteira, com outras</span>
                <b>{money(t.carteiraOutras)}</b>
              </div>
              <div className="mv-kpi">
                <span>Vendas</span>
                <b>{INT.format(t.vendas)}</b>
              </div>
              <div className="mv-kpi">
                <span>Ticket médio</span>
                <b>{t.vendas ? money(t.ticket) : "–"}</b>
              </div>
            </section>

            <section aria-label="Vendas do período">
              <h2 className="mv-h2">Vendas ({INT.format(r.notas.length)})</h2>
              {r.notas.length === 0 ? (
                <div className="empty"><Icon name="vazio" size={24} /><span>Nenhuma venda neste período.</span></div>
              ) : (
                <ul className="mv-list">
                  {r.notas.slice(0, 300).map((n) => (
                    <li key={`${n.loja}-${n.nota}-${n.devolucao ? "d" : "v"}`} className={n.devolucao ? "dev" : ""}>
                      <div className="mv-l1">
                        {temCrm && n.codigo ? (
                          <a className="mv-cli mv-link" href={`/crm?cliente=${n.codigo}`} title="Abrir a ficha da cliente">{n.cliente || "Ver ficha"}</a>
                        ) : (
                          <b className="mv-cli">{n.cliente}</b>
                        )}
                        <b className="mv-val">{money(n.valor)}</b>
                      </div>
                      <div className="mv-l2 small muted">
                        <span>{br(n.emissao)} · {n.loja}{n.devolucao ? " · devolução" : ""}</span>
                        <span className={`mv-tag ${n.origem}`}>{ORIGEM[n.origem]}</span>
                      </div>
                      {n.outraVendedora ? <div className="small muted">Atendida por {n.outraVendedora}</div> : null}
                    </li>
                  ))}
                </ul>
              )}
              {r.notas.length > 300 ? <p className="small muted">Mostrando as 300 mais recentes. Escolha um período menor para ver as demais.</p> : null}
            </section>
          </>
        ) : null}
      </div>
    </Shell>
  );
}
