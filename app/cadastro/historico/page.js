import Link from "next/link";
import Shell from "../../_components/Shell";
import { Icon } from "../../_components/icons";
import HistoryTable from "./HistoryTable";
import MobileCollapse from "../../_components/MobileCollapse";
import { requireModule, canAccess } from "@/lib/core/auth";
import { CLASSIFICATION_TYPES } from "@/lib/totvs/products";
import {
  listChanges,
  historyUsers,
  undoBlocker,
  parseFilters,
  summarize,
  SOURCES,
} from "@/lib/cadastro/history";

export const dynamic = "force-dynamic";
export const metadata = { title: "Histórico de alterações" };

const TABLE_LIMIT = 300;
const fmt = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
  year: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});
const fmtDay = (d) => d.split("-").reverse().join("/");

export default async function HistoricoPage({ searchParams }) {
  const user = await requireModule("cadastro", "view");
  const canEdit = canAccess(user, "cadastro", "delete"); // desfazer = Deleção
  const sp = new URLSearchParams(
    Object.entries(searchParams || {}).filter(([, v]) => typeof v === "string"),
  );
  const { form: f, query } = parseFilters((k) => sp.get(k));
  const view = sp.get("ver") === "relatorio" ? "relatorio" : "lista";

  let rows = [];
  let users = [];
  let error = "";
  try {
    [rows, users] = await Promise.all([
      listChanges({ ...query, limit: 5000 }),
      historyUsers(),
    ]);
  } catch (e) {
    error = e.message || String(e);
  }
  const typeName = Object.fromEntries(
    CLASSIFICATION_TYPES.map((t) => [t.code, t.name]),
  );

  const qs = (extra) => {
    const n = new URLSearchParams(sp);
    for (const [k, v] of Object.entries(extra)) v ? n.set(k, v) : n.delete(k);
    const s = n.toString();
    return s ? `?${s}` : "";
  };
  const exportQs = qs({ ver: "" });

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
          <h1 style={{ marginTop: 8 }}>Histórico de alterações</h1>
          <p className="text-2" style={{ marginTop: 6 }}>
            Quem mudou cada classificação, quando, e o valor antes e depois.
            Registros a partir de 01/12/2026.
          </p>
        </div>

        <MobileCollapse
          summary={
            [f.ref, f.de && f.ate ? `${fmtDay(f.de)} a ${fmtDay(f.ate)}` : ""]
              .filter(Boolean)
              .join(" · ") || "todas"
          }
        >
          <form className="row m-fill" method="get">
            {view === "relatorio" ? (
              <input type="hidden" name="ver" value="relatorio" />
            ) : null}
            <label className="field" style={{ flex: "1 1 200px" }}>
              <span>Referência</span>
              <input
                type="search"
                name="ref"
                defaultValue={f.ref}
                placeholder="Ex.: W27 001"
                autoComplete="off"
                spellCheck={false}
              />
            </label>
            <label className="field">
              <span>Usuário</span>
              <select name="usuario" defaultValue={f.usuario}>
                <option value="">(todos)</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Classificação</span>
              <select name="tipo" defaultValue={f.tipo}>
                <option value="">(todas)</option>
                {CLASSIFICATION_TYPES.map((t) => (
                  <option key={t.code} value={t.code}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>De</span>
              <input type="date" name="de" defaultValue={f.de} />
            </label>
            <label className="field">
              <span>Até</span>
              <input type="date" name="ate" defaultValue={f.ate} />
            </label>
            <button className="btn secondary" type="submit">
              <Icon name="filtro" size={16} /> Filtrar
            </button>
            <a
              className="btn secondary"
              href={`/api/cadastro/historico/excel${exportQs}`}
            >
              <Icon name="excel" size={16} /> Excel
            </a>
          </form>
        </MobileCollapse>

        <nav className="nav" aria-label="Visão">
          <Link
            href={`/cadastro/historico${qs({ ver: "" })}`}
            className={view === "lista" ? "active" : ""}
            aria-current={view === "lista" ? "page" : undefined}
          >
            Alterações
          </Link>
          <Link
            href={`/cadastro/historico${qs({ ver: "relatorio" })}`}
            className={view === "relatorio" ? "active" : ""}
            aria-current={view === "relatorio" ? "page" : undefined}
          >
            Relatório
          </Link>
        </nav>

        {error ? (
          <div className="alert error" role="alert">
            <Icon name="erro" size={16} />
            {error}
          </div>
        ) : view === "relatorio" ? (
          <Report s={summarize(rows, typeName)} />
        ) : (
          <HistoryTable
            canEdit={canEdit}
            limited={rows.length > TABLE_LIMIT}
            items={rows.slice(0, TABLE_LIMIT).map((r) => ({
              id: r.id,
              at: r.created_at,
              user: r.user_name,
              source: SOURCES[r.source] || r.source,
              isUndo: r.source === "desfazer",
              ref: r.reference_code,
              collection: r.collection_code,
              type: typeName[r.type_code] || r.type_code,
              from: r.from_mixed ? "(misto)" : r.from_name || r.from_code || "",
              to: r.to_name || r.to_code || "",
              ok: r.ok,
              error: r.error,
              undone: r.undone_by ? r.undone_user || "sim" : null,
              blocker: undoBlocker(r),
            }))}
          />
        )}
      </div>
    </Shell>
  );
}

function Table({ head, rows }) {
  return (
    <div className="table-wrap" style={{ maxHeight: "none" }}>
      <table>
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={h} style={i ? { textAlign: "right" } : undefined}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, j) => (
            <tr key={j}>
              {r.map((c, i) => (
                <td
                  key={i}
                  className={i ? "mono" : undefined}
                  style={i ? { textAlign: "right" } : undefined}
                >
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 ? (
        <div className="empty">
          <span>Sem dados no período.</span>
        </div>
      ) : null}
    </div>
  );
}

function Report({ s }) {
  return (
    <div className="stack">
      <div className="metrics">
        <div className="metric">
          <div className="value">{s.total}</div>
          <div className="label">alterações</div>
        </div>
        <div className="metric">
          <div className="value">{s.refs}</div>
          <div className="label">referências alteradas</div>
        </div>
        <div className="metric">
          <div
            className="value"
            style={{ color: s.undone ? "var(--warn)" : undefined }}
          >
            {s.undone}
          </div>
          <div className="label">
            desfeitas
            {s.total ? ` (${Math.round((s.undone / s.total) * 100)}%)` : ""}
          </div>
        </div>
        <div className="metric">
          <div
            className="value"
            style={{ color: s.failed ? "var(--warn)" : undefined }}
          >
            {s.failed}
          </div>
          <div className="label">falharam no TOTVS</div>
        </div>
      </div>

      <h2>Por usuário</h2>
      <Table
        head={[
          "Usuário",
          "Alterações",
          "Referências",
          "Desfeitas",
          "Falhas",
          "Desfazeres feitos",
          "Última",
        ]}
        rows={s.users.map((u) => [
          u.name,
          u.changes,
          u.refs,
          u.undone,
          u.failed,
          u.undos,
          u.last ? fmt.format(new Date(u.last)) : "",
        ])}
      />

      <h2>Por classificação</h2>
      <Table
        head={[
          "Classificação",
          "Alterações",
          "Referências",
          "Preencheu vazio",
          "Trocou valor",
          "Desfeitas",
        ]}
        rows={s.types.map((t) => [
          t.name,
          t.changes,
          t.refs,
          t.filled,
          t.swapped,
          t.undone,
        ])}
      />

      <h2>Por origem</h2>
      <Table
        head={["Origem", "Alterações"]}
        rows={s.sources.map((x) => [x.name, x.changes])}
      />

      <h2>Por dia</h2>
      <Table
        head={["Dia", "Alterações"]}
        rows={s.days.map((d) => [fmtDay(d.day), d.changes])}
      />
    </div>
  );
}
