import Shell from "../../_components/Shell";
import VendasTabs from "../VendasTabs";
import GoalsForm from "./GoalsForm";
import { copyPreviousGoalsAction } from "./actions";
import { requireModule, canAccess } from "@/lib/core/auth";
import { visibleBranches } from "@/lib/core/access";
import { sellersForGoals, prevMonth } from "@/lib/sales/invoiceReport";
import "../vendas.css";

export const dynamic = "force-dynamic";
export const maxDuration = 300;
export const metadata = { title: "Metas de vendas" };

const thisMonth = () => new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 7);
const br = (m) => m.split("-").reverse().join("/");

export default async function MetasPage({ searchParams }) {
  const user = await requireModule("vendas", "read");
  const canEdit = canAccess(user, "vendas", "edit");
  const month = /^\d{4}-\d{2}$/.test(searchParams?.mes || "") ? searchParams.mes : thisMonth();
  const data = await sellersForGoals(month, visibleBranches(user));

  return (
    <Shell user={user} active="vendas">
      <div className="vendas">
        <header className="head">
          <div>
            <div className="eyebrow">Painel de Vendas</div>
            <h1>Metas por vendedora</h1>
            <p>Meta mensal de venda líquida. O painel mostra % atingido, quanto falta e a projeção do mês.</p>
          </div>
        </header>
        <VendasTabs user={user} active="metas" />

        <form method="get" className="filters" aria-label="Mês">
          <div className="field">
            <label htmlFor="mes">Mês</label>
            <input type="month" id="mes" name="mes" defaultValue={month} />
          </div>
          <button className="btn secondary" type="submit">Abrir</button>
        </form>

        {searchParams?.copiado ? (
          <div className="alert success" role="status" style={{ marginBottom: 16 }}>
            Metas de {br(prevMonth(month))} copiadas para {br(month)}.
          </div>
        ) : null}
        {data.error ? (
          <div className="alert warn" style={{ marginBottom: 16 }}>
            Não foi possível listar as vendas do mês ({data.error}). Aparecem só as vendedoras que já têm meta.
          </div>
        ) : null}
        {canEdit && data.hasPrevious ? (
          <form action={copyPreviousGoalsAction} style={{ marginBottom: 16 }}>
            <input type="hidden" name="mes" value={month} />
            <button className="btn ghost" type="submit">
              Copiar metas de {br(prevMonth(month))} (substitui as deste mês)
            </button>
          </form>
        ) : null}

        <div className="panel">
          {data.list.length ? (
            <GoalsForm key={month} month={month} list={data.list} canEdit={canEdit} />
          ) : (
            <p className="muted">Nenhuma vendedora com venda ou meta em {br(month)}.</p>
          )}
          <p className="small muted" style={{ marginTop: 12 }}>
            Lista com as vendedoras que venderam no mês e as que já têm meta nele. Deixe em branco para sem meta.
          </p>
        </div>
      </div>
    </Shell>
  );
}
