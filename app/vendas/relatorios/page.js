import Shell from "../../_components/Shell";
import { Icon } from "../../_components/icons";
import VendasTabs from "../VendasTabs";
import { requireModule } from "@/lib/core/auth";
import { visibleBranches } from "@/lib/core/access";
import { getInvoiceReport } from "@/lib/sales/invoiceReport";
import { BLOCKS } from "@/lib/sales/notasExport";
import "../vendas.css";

export const dynamic = "force-dynamic";
export const maxDuration = 300;
export const metadata = { title: "Relatórios de vendas" };

const br = (iso) => (iso ? iso.split("-").reverse().join("/") : "");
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
    { id: "3m", label: "3 meses", start: new Date(Date.UTC(y, m - 3, 1)).toISOString().slice(0, 10), end: t },
    { id: "ano", label: "Ano", start: `${y}-01-01`, end: t },
  ];
}

export default async function RelatoriosPage({ searchParams }) {
  const user = await requireModule("vendas", "read");
  const allowedBranches = visibleBranches(user);
  const periods = quickPeriods();
  const start = searchParams?.start || periods[0].start;
  const end = searchParams?.end || periods[0].end;
  const loja = searchParams?.loja || "";
  const vend = searchParams?.vend || "";

  // só para preencher as listas de loja e vendedora (usa o mesmo cache do painel)
  let r = null;
  try {
    if (start <= end) r = await getInvoiceReport({ start, end, allowedBranches });
  } catch {}

  const q = (extra) => new URLSearchParams(Object.fromEntries(Object.entries({ start, end, loja, vend, ...extra }).filter(([, v]) => v))).toString();

  return (
    <Shell user={user} active="vendas">
      <div className="vendas notas relatorios">
        <header className="head">
          <div>
            <div className="eyebrow">
              <span translate="no">Martha Medeiros</span> · TOTVS Moda
            </div>
            <h1>Relatórios de vendas</h1>
            <p>Escolha o período, os filtros e o que entra no relatório. Sai em PDF, Excel ou Word.</p>
          </div>
        </header>

        <div className="seg-row">
          <VendasTabs user={user} active="relatorios" query={new URLSearchParams({ start, end }).toString()} />
          <nav className="seg" aria-label="Períodos rápidos">
            {periods.map((p) => (
              <a key={p.id} href={`/vendas/relatorios?${q({ start: p.start, end: p.end })}`} aria-current={p.start === start && p.end === end ? "page" : undefined}>
                {p.label}
              </a>
            ))}
          </nav>
        </div>

        <form className="filters notas-filters" method="get" action="/api/vendas/relatorio/pdf" aria-label="Montar relatório">
          <div className="field">
            <label htmlFor="start">De</label>
            <input type="date" id="start" name="start" defaultValue={start} required />
          </div>
          <div className="field">
            <label htmlFor="end">Até</label>
            <input type="date" id="end" name="end" defaultValue={end} required />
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
              {(r?.sellerOptions || []).filter((s) => !s.company).map((s) => (
                <option key={s.code} value={s.code}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="cli">Cliente</label>
            <input id="cli" name="cli" placeholder="nome ou CPF/CNPJ" autoComplete="off" />
          </div>
          <div className="field">
            <label htmlFor="prod">Produto</label>
            <input id="prod" name="prod" placeholder="referência ou nome" autoComplete="off" />
          </div>

          <fieldset className="blocks">
            <legend>O que entra no relatório (o resumo da venda sempre vai no topo)</legend>
            {BLOCKS.map((b) => (
              <label key={b.id} className="check">
                <input type="checkbox" name="b" value={b.id} defaultChecked />
                {b.label}
              </label>
            ))}
          </fieldset>

          <div className="filter-actions">
            <span className="small muted" style={{ marginRight: "auto" }}>
              Período: {br(start)} a {br(end)} · linha, coleção e família vêm do cadastro de classificações da TOTVS
            </span>
            <button className="btn secondary" type="submit" formAction="/api/vendas/relatorio/xlsx">
              <Icon name="excel" /> Excel
            </button>
            <button className="btn secondary" type="submit" formAction="/api/vendas/relatorio/docx">
              <Icon name="word" /> Word
            </button>
            <button className="btn" type="submit" formAction="/api/vendas/relatorio/pdf">
              <Icon name="pdf" /> PDF
            </button>
          </div>
        </form>
      </div>
    </Shell>
  );
}
