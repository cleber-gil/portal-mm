import Shell from "../../_components/Shell";
import { Icon } from "../../_components/icons";
import VendasTabs from "../VendasTabs";
import MobileCollapse from "../../_components/MobileCollapse";
import { requireModule } from "@/lib/core/auth";
import { visibleBranches } from "@/lib/core/access";
import { getInvoiceReport } from "@/lib/sales/invoiceReport";
import "../vendas.css";

export const dynamic = "force-dynamic";
export const maxDuration = 300;
export const metadata = { title: "Vendas por notas fiscais" };

const BRL0 = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const INT = new Intl.NumberFormat("pt-BR");
const PCT = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });
const money0 = (v) => BRL0.format(Number(v) || 0);
const num = (v) => INT.format(Math.round(Number(v) || 0));
const br = (iso) => (iso ? iso.split("-").reverse().join("/") : "");

// datas no fuso de Brasília
function todayIso() {
  return new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);
}
function quickPeriods() {
  const t = todayIso();
  const [y, m] = t.split("-").map(Number);
  const first = (yy, mm) => `${yy}-${String(mm).padStart(2, "0")}-01`;
  const lastDay = (yy, mm) => new Date(Date.UTC(yy, mm, 0)).toISOString().slice(0, 10);
  const pm = m === 1 ? [y - 1, 12] : [y, m - 1];
  const m3 = new Date(Date.UTC(y, m - 3, 1)).toISOString().slice(0, 10);
  return [
    { id: "mes", label: "Este mês", start: first(y, m), end: t },
    { id: "passado", label: "Mês passado", start: first(pm[0], pm[1]), end: lastDay(pm[0], pm[1]) },
    { id: "3m", label: "3 meses", start: m3, end: t },
    { id: "ano", label: "Ano", start: `${y}-01-01`, end: t },
  ];
}

function Bars({ title, rows, labelKey = "name", emptyText }) {
  const max = rows.reduce((m, r) => Math.max(m, Math.abs(r.liq)), 0);
  return (
    <section>
      <div className="section-title">
        <h2>{title}</h2>
      </div>
      {rows.length === 0 ? (
        <div className="empty">
          <Icon name="vazio" size={24} />
          <span>{emptyText}</span>
        </div>
      ) : (
        <div className="bars">
          {rows.map((r, i) => (
            <div key={r.k} className="bar" title={`${r[labelKey]}: ${BRL.format(r.liq)} · ${num(r.vendas)} vendas`}>
              <span className="name">{r[labelKey]}</span>
              <span className="track" aria-hidden="true">
                <span className="fill" style={{ "--w": max > 0 ? Math.max(r.liq / max, 0) : 0, "--i": i, display: "block" }} />
              </span>
              <span className="val">{money0(r.liq)}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

// barra de % da meta: verde >= 100%, amarela >= 70%, vermelha abaixo
function GoalBar({ pct }) {
  const color = pct >= 1 ? "#12b76a" : pct >= 0.7 ? "#f79009" : "#f04438";
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, whiteSpace: "nowrap" }}>
      <span style={{ display: "inline-block", width: 48, height: 6, borderRadius: 3, background: "var(--line, #e4e7ec)", overflow: "hidden" }}>
        <span style={{ display: "block", height: "100%", width: `${Math.min(100, Math.max(0, pct * 100))}%`, background: color }} />
      </span>
      {PCT.format(pct)}
    </span>
  );
}

function SimpleTable({ title, note, cols, rows, href }) {
  return (
    <section>
      <div className="section-title">
        <h2>{title}</h2>
        {note ? <span className="small muted">{note}</span> : null}
      </div>
      <div className="table-wrap m-cards-wrap" style={{ maxHeight: 420 }}>
        <table className="m-cards">
          <thead>
            <tr>
              {cols.map(([label, , isNum]) => (
                <th key={label} className={isNum ? "num" : undefined}>
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((x, i) => {
              const link = href ? href(x) : null;
              return (
                <tr key={`${x.k}-${i}`}>
                  {cols.map(([label, fn, isNum], c) => (
                    <td
                      key={label}
                      className={[isNum ? "num" : "", c === 0 ? "m-head" : ""].filter(Boolean).join(" ") || undefined}
                      data-label={c === 0 ? undefined : label}
                    >
                      {c === 0 && link ? <a href={link}>{fn(x)}</a> : fn(x)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length === 0 ? (
          <div className="empty">
            <span>Nada no período.</span>
          </div>
        ) : null}
      </div>
    </section>
  );
}

export default async function NotasPage({ searchParams }) {
  const user = await requireModule("vendas", "read");
  const allowedBranches = visibleBranches(user);
  const periods = quickPeriods();
  const start = searchParams?.start || periods[0].start;
  const end = searchParams?.end || periods[0].end;
  const loja = searchParams?.loja || "";
  const vend = searchParams?.vend || "";
  const op = searchParams?.op || "";
  const pag = searchParams?.pag || "";
  const uf = searchParams?.uf || "";
  const cid = searchParams?.cid || "";
  const cli = (searchParams?.cli || "").trim();
  const prod = (searchParams?.prod || "").trim();
  const showCompany = searchParams?.empresa === "1";

  let r = null;
  let errorMsg = "";
  if (start > end) errorMsg = "Período inválido: a data inicial é depois da final.";
  else {
    try {
      r = await getInvoiceReport({ start, end, loja, vend, op, pag, uf, cid, cli, prod, showCompany, allowedBranches });
    } catch (e) {
      errorMsg = e.message || String(e);
    }
  }

  const keep = (extra) =>
    new URLSearchParams(
      Object.fromEntries(
        Object.entries({ start, end, loja, vend, op, pag, uf, cid, cli, prod, empresa: showCompany ? "1" : "", ...extra }).filter(([, v]) => v)
      )
    ).toString();
  const t = r?.total;
  const activeFilters = [loja, vend, op, pag, uf, cid, cli, prod].filter(Boolean).length;
  const lojaName = loja ? r?.branches?.find((b) => String(b.code) === String(loja))?.name || loja : "Todas as lojas";
  const filterSummary = `${br(start).slice(0, 5)}–${br(end).slice(0, 5)} · ${lojaName}${activeFilters > (loja ? 1 : 0) ? ` · +${activeFilters - (loja ? 1 : 0)} filtro(s)` : ""}`;

  return (
    <Shell user={user} active="vendas">
      <div className="vendas notas">
        <header className="head">
          <div>
            <div className="eyebrow">
              <span translate="no">Martha Medeiros</span> · TOTVS Moda · notas fiscais
            </div>
            <h1>Painel de Vendas</h1>
            <p>
              {br(start)} a {br(end)}
              {r ? ` · ${num(r.notesCount)} notas` : ""}
            </p>
          </div>
        </header>

        <div className="seg-row">
          <VendasTabs user={user} active="notas" query={new URLSearchParams({ start, end }).toString()} />
          <nav className="seg" aria-label="Períodos rápidos">
            {periods.map((p) => (
              <a
                key={p.id}
                href={`/vendas/notas?${keep({ start: p.start, end: p.end })}`}
                aria-current={p.start === start && p.end === end ? "page" : undefined}
              >
                {p.label}
              </a>
            ))}
          </nav>
        </div>

        <MobileCollapse summary={filterSummary}>
        <form className="filters notas-filters" method="get" aria-label="Filtros">
          <div className="field">
            <label htmlFor="start">De</label>
            <input type="date" id="start" name="start" defaultValue={start} />
          </div>
          <div className="field">
            <label htmlFor="end">Até</label>
            <input type="date" id="end" name="end" defaultValue={end} />
          </div>
          <div className="field">
            <label htmlFor="loja">Loja</label>
            <select id="loja" name="loja" defaultValue={loja}>
              <option value="">{allowedBranches === null ? "Todas as lojas" : "Todas as minhas lojas"}</option>
              {(r?.branches || []).map((b) => (
                <option key={b.code} value={b.code}>
                  {b.code} · {b.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="vend">Vendedora</label>
            <select id="vend" name="vend" defaultValue={vend}>
              <option value="">Todas</option>
              <option value="-">(sem vendedora)</option>
              {(r?.sellerOptions || []).map((s) => (
                <option key={s.code} value={s.code}>
                  {s.company ? "🏢 " : ""}
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="op">Operação</label>
            <select id="op" name="op" defaultValue={op}>
              <option value="">Todas</option>
              {(r?.opOptions || []).map((o) => (
                <option key={o.code} value={o.code}>
                  {o.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="pag">Pagamento</label>
            <select id="pag" name="pag" defaultValue={pag}>
              <option value="">Todos</option>
              {(r?.payOptions || []).map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="uf">UF</label>
            <select id="uf" name="uf" defaultValue={uf}>
              <option value="">Todas</option>
              {(r?.ufOptions || []).map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="cid">Cidade</label>
            <select id="cid" name="cid" defaultValue={cid}>
              <option value="">Todas</option>
              {(r?.cityOptions || []).map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="cli">Cliente</label>
            <input id="cli" name="cli" defaultValue={cli} placeholder="nome ou CPF/CNPJ" autoComplete="off" />
          </div>
          <div className="field">
            <label htmlFor="prod">Produto</label>
            <input id="prod" name="prod" defaultValue={prod} placeholder="referência ou nome" autoComplete="off" />
          </div>
          <div className="filter-actions">
            <label className="check">
              <input type="checkbox" name="empresa" value="1" defaultChecked={showCompany} /> Mostrar no ranking vendas sem vendedora / no CNPJ da empresa
            </label>
            <a className="btn ghost" href={`/vendas/notas?${new URLSearchParams({ start, end }).toString()}`}>
              Limpar filtros
            </a>
            <a className="btn secondary" href={`/api/vendas/notas/excel?${keep({})}`}>
              <Icon name="excel" /> Excel
            </a>
            <a className="btn secondary" href={`/api/vendas/notas/pdf?${keep({})}`}>
              <Icon name="pdf" /> PDF
            </a>
            <a className="btn secondary" href={`/api/vendas/notas/docx?${keep({})}`}>
              <Icon name="word" /> Word
            </a>
            <button className="btn" type="submit">
              <Icon name="filtro" /> Carregar
            </button>
          </div>
        </form>
        </MobileCollapse>

        {errorMsg ? (
          <div className="alert error" role="alert">
            <Icon name="erro" />
            <span>
              Não foi possível buscar as notas no TOTVS: {errorMsg}. Tente de novo ou reduza o período.
            </span>
          </div>
        ) : (
          <>
            {r.refreshing ? (
              <p className="small muted" style={{ marginTop: -8 }}>
                Mostrando os dados de {new Date(r.loadedAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}; atualizando em
                segundo plano.
              </p>
            ) : null}

            {r.grupo?.notas ? (
              <div className="alert info" role="status" style={{ marginBottom: 16 }}>
                <Icon name="grupo" />
                <span>
                  <b>{money0(r.grupo.liq)}</b> em {r.grupo.notas} notas entre matriz e filiais estão <b>fora</b> destes números.
                </span>
              </div>
            ) : null}
            <section className="metrics kpis" aria-label="Resumo do período">
              <div className="metric primary">
                <div className="value">{money0(t.liq)}</div>
                <div className="label">Venda líquida</div>
              </div>
              <div className="metric">
                <div className="value">{money0(t.bruto)}</div>
                <div className="label">Venda bruta</div>
              </div>
              <div className="metric">
                <div className="value" style={{ color: t.dev ? "var(--danger, #b42318)" : undefined }}>{t.dev ? money0(-t.dev) : "R$ 0"}</div>
                <div className="label">Devoluções</div>
              </div>
              <div className="metric">
                <div className="value">{num(t.vendas)}</div>
                <div className="label">Nº de vendas</div>
              </div>
              <div className="metric">
                <div className="value">{t.vendas ? BRL.format(t.ticket) : "–"}</div>
                <div className="label">Ticket médio</div>
              </div>
              <div className="metric">
                <div className="value">{num(t.clientes)}</div>
                <div className="label">Clientes</div>
              </div>
              <div className="metric">
                <div className="value">{num(t.pecas)}</div>
                <div className="label">Peças (líq.)</div>
              </div>
              {r.goal ? (
                <div className="metric">
                  <div className="value">{money0(r.goal.total)}</div>
                  <div className="label">
                    Meta · <GoalBar pct={r.goal.pct} />
                    {r.goal.projPct != null ? ` · projeção ${PCT.format(r.goal.projPct)}` : ""}
                  </div>
                </div>
              ) : null}
            </section>

            <div className="charts board">
              <Bars title="Por loja" rows={r.byBranch} emptyText="Nenhuma venda no período." />
              <Bars
                title="Evolução da venda líquida (por dia)"
                rows={r.byDay.map((d) => ({ ...d, name: br(d.k).slice(0, 5) }))}
                emptyText="Nenhuma venda no período."
              />
            </div>

            <div className="charts board wide-left">
            <section>
              <div className="section-title">
                <h2>Ranking de vendedoras</h2>
                <span className="small muted">{num(r.ranking.length)} vendedoras</span>
              </div>
              {r.sellerMatch ? (
                <p className="small muted" style={{ margin: "0 0 10px" }}>
                  Vendedor pelo pedido de venda em {num(r.sellerMatch.pedidosAchados || 0)} de {num(r.sellerMatch.comPedido || 0)} notas com pedido
                  ({num(r.sellerMatch.total || 0)} notas no total){r.sellerMatch.byIndex ? ` · ${num(r.sellerMatch.byIndex)} sem CPF identificadas pelo movimento` : ""}.
                  {r.sellerMatch.error ? ` Aviso: ${r.sellerMatch.error}` : ""}
                </p>
              ) : null}
              {r.namesError ? (
                <div className="alert warn" style={{ marginBottom: 12 }}>
                  Nomes das vendedoras indisponíveis agora ({r.namesError}). Aparece o documento no lugar.
                </div>
              ) : null}
              <div className="table-wrap m-cards-wrap" style={{ maxHeight: 520 }}>
                <table className="m-cards">
                  <thead>
                    <tr>
                      <th className="num">#</th>
                      <th>Vendedora</th>
                      <th>Loja</th>
                      <th className="num">Líquido</th>
                      {r.hasGoals ? (
                        <>
                          <th className="num">Meta</th>
                          <th className="num">% meta</th>
                          <th className="num">Falta</th>
                          {r.projectable ? <th className="num">Projeção</th> : null}
                        </>
                      ) : null}
                      <th className="num">% total</th>
                      <th className="num">Vendas</th>
                      <th className="num">Ticket</th>
                      <th className="num">Devol.</th>
                      <th className="num">Clientes</th>
                      <th className="num">Peças</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.ranking.map((s, i) => (
                      <tr key={s.k} className={s.k === "-" || s.company ? "muted-row" : undefined}>
                        <td className="num m-hide">{i + 1}</td>
                        <td className="m-head">
                          <span className="m-only muted">{i + 1}.</span>
                          <a href={`/vendas/notas?${keep({ vend: s.k === vend ? "" : s.k })}`}>
                            {s.company ? "🏢 " : ""}
                            {s.name}
                          </a>
                        </td>
                        <td data-label="Loja">{s.branch}</td>
                        <td className="num" data-label="Líquido">{money0(s.liq)}</td>
                        {r.hasGoals ? (
                          <>
                            <td className="num" data-label="Meta">{s.meta ? money0(s.meta) : "–"}</td>
                            <td className="num" data-label="% meta">{s.meta ? <GoalBar pct={s.pctMeta} /> : "–"}</td>
                            <td className="num" data-label="Falta">{s.meta ? (s.falta ? money0(s.falta) : "✓") : "–"}</td>
                            {r.projectable ? (
                              <td
                                className="num"
                                data-label="Projeção"
                                style={{ color: s.projPct == null ? undefined : s.projPct >= 1 ? "var(--ok, #067647)" : "var(--danger, #b42318)" }}
                              >
                                {s.projPct == null ? "–" : PCT.format(s.projPct)}
                              </td>
                            ) : null}
                          </>
                        ) : null}
                        <td className="num" data-label="% total">{r.rankingTotal ? PCT.format(s.liq / r.rankingTotal) : "–"}</td>
                        <td className="num" data-label="Vendas">{num(s.vendas)}</td>
                        <td className="num" data-label="Ticket">{money0(s.ticket)}</td>
                        <td className="num" data-label="Devol." style={{ color: s.dev ? "var(--danger, #b42318)" : undefined }}>{s.dev ? money0(-s.dev) : "–"}</td>
                        <td className="num" data-label="Clientes">{num(s.clientes)}</td>
                        <td className="num" data-label="Peças">{num(s.pecas)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {r.ranking.length === 0 ? (
                  <div className="empty">
                    <span>Nenhuma venda no período.</span>
                  </div>
                ) : null}
              </div>
            </section>

              <SimpleTable
                title="Formas de pagamento (vendas)"
                cols={[["Forma", (x) => x.name], ["Valor", (x) => money0(x.valor), 1], ["Vendas", (x) => num(x.notas), 1]]}
                rows={r.byPayment}
                href={(x) => `/vendas/notas?${keep({ pag: x.name === pag ? "" : x.name })}`}
              />
            </div>

            <div className="charts board">
              <SimpleTable
                title="Clientes"
                note={`${num(r.byClient.length)} clientes · mostrando até 100`}
                cols={[
                  ["Cliente", (x) => x.name],
                  ["Cidade", (x) => x.city],
                  ["Líquido", (x) => money0(x.liq), 1],
                  ["Compras", (x) => num(x.vendas), 1],
                  ["Devol.", (x) => (x.dev ? money0(-x.dev) : "–"), 1],
                  ["Vendedora", (x) => x.seller],
                ]}
                rows={r.byClient.slice(0, 100)}
                href={(x) => `/vendas/notas?${keep({ cli: x.doc || x.name })}`}
              />
              <SimpleTable
                title="Produtos"
                note="devolução abate"
                cols={[["Ref.", (x) => x.k], ["Produto", (x) => { const t = String(x.name || ""); return t.length > 48 ? `${t.slice(0, 47)}…` : t; }], ["Qtd", (x) => num(x.qtd), 1], ["Valor líq.", (x) => money0(x.liq), 1]]}
                rows={r.byProduct.slice(0, 150)}
                href={(x) => `/vendas/notas?${keep({ prod: x.k })}`}
              />
            </div>

            <div className="charts board">
              <SimpleTable
                title="Por cidade"
                cols={[["Cidade", (x) => x.name], ["Líquido", (x) => money0(x.liq), 1], ["Vendas", (x) => num(x.vendas), 1], ["Clientes", (x) => num(x.clientes), 1]]}
                rows={r.byCity}
                href={(x) => `/vendas/notas?${keep({ cid: x.name === cid ? "" : x.name })}`}
              />
              <SimpleTable
                title="Por UF"
                cols={[["UF", (x) => x.name], ["Líquido", (x) => money0(x.liq), 1], ["Vendas", (x) => num(x.vendas), 1], ["Clientes", (x) => num(x.clientes), 1]]}
                rows={r.byUf}
                href={(x) => (x.name !== "—" ? `/vendas/notas?${keep({ uf: x.name === uf ? "" : x.name })}` : null)}
              />
            </div>

            <section style={{ marginTop: 32 }}>
              <div className="section-title">
                <h2>Operações consideradas</h2>
                <span className="small muted">
                  venda: {r.config.opsVenda.join(", ")} · devolução: {r.config.opsDevolucao.join(", ") || "nenhuma"}
                </span>
              </div>
              <div className="table-wrap m-cards-wrap">
                <table className="m-cards">
                  <thead>
                    <tr>
                      <th>Tipo</th>
                      <th>Operação</th>
                      <th className="num">Notas</th>
                      <th className="num">Valor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.byOperation.map((o) => (
                      <tr key={o.k}>
                        <td data-label="Tipo">{o.type}</td>
                        <td className="m-head">
                          {o.code}
                          {o.name ? ` · ${o.name}` : ""}
                        </td>
                        <td className="num" data-label="Notas">{num(o.notas)}</td>
                        <td className="num" data-label="Valor" style={{ color: o.type === "Devolução" ? "var(--danger, #b42318)" : undefined }}>
                          {o.type === "Devolução" ? money0(-o.dev) : money0(o.bruto)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </div>
    </Shell>
  );
}
