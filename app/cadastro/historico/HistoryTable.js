"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "../../_components/icons";

const fmt = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
  year: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

export default function HistoryTable({ items, canEdit, limited }) {
  const router = useRouter();
  const [busy, setBusy] = useState(null);
  const [msg, setMsg] = useState(null);

  async function undo(it) {
    if (!confirm(`Voltar ${it.ref} · ${it.type} de "${it.to}" para "${it.from}" no TOTVS?`)) return;
    setBusy(it.id);
    setMsg(null);
    try {
      const res = await fetch("/api/cadastro/historico/desfazer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: it.id }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `Erro ${res.status}`);
      setMsg({ type: "success", text: `${it.ref} voltou para "${it.from}".` });
      router.refresh();
    } catch (e) {
      setMsg({ type: "error", text: e.message });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="stack">
      {msg ? (
        <div className={`alert ${msg.type}`} role="status">
          <Icon name={msg.type === "error" ? "erro" : "ok"} size={16} />
          {msg.text}
        </div>
      ) : null}
      {limited ? <span className="small muted">Mostrando as 300 mais recentes. Use os filtros para refinar.</span> : null}
      <div className="table-wrap m-cards-wrap" style={{ maxHeight: "none" }}>
        <table className="m-cards">
          <thead>
            <tr>
              <th>Quando</th>
              <th>Usuário</th>
              <th>Referência</th>
              <th>Classificação</th>
              <th>Antes</th>
              <th>Depois</th>
              <th>Origem</th>
              {canEdit ? <th /> : null}
            </tr>
          </thead>
          <tbody>
            {items.map((it) => (
              <tr key={it.id} style={it.undone ? { opacity: 0.55 } : undefined}>
                <td className="mono small" data-label="Quando">{fmt.format(new Date(it.at))}</td>
                <td data-label="Usuário">{it.user}</td>
                <td className="m-head">
                  <a className="mono" translate="no" style={{ fontWeight: 500 }} href={`/cadastro/historico?ref=${encodeURIComponent(it.ref)}`}>
                    {it.ref}
                  </a>
                  {it.collection ? <span className="muted small"> · {it.collection}</span> : null}
                </td>
                <td className="text-2 m-full" data-label="Classificação">{it.type}</td>
                <td data-label="Antes">{it.from ? <span className="chip">{it.from}</span> : <span className="chip missing">vazio</span>}</td>
                <td data-label="Depois">
                  <span className="chip accent">{it.to}</span>
                  {!it.ok ? (
                    <span className="chip missing" style={{ marginLeft: 6 }} title={it.error || ""}>
                      falhou
                    </span>
                  ) : null}
                </td>
                <td className="small text-2 m-full" data-label="Origem">
                  {it.source}
                  {it.undone ? <div className="muted">desfeita por {it.undone}</div> : null}
                </td>
                {canEdit ? (
                  <td className="m-end" style={{ textAlign: "right" }}>
                    {it.ok && !it.isUndo && !it.undone ? (
                      <button
                        className="btn ghost"
                        onClick={() => undo(it)}
                        disabled={!!it.blocker || busy === it.id}
                        title={it.blocker || "Voltar ao valor anterior no TOTVS"}
                      >
                        <Icon name="desfazer" size={16} />
                        {busy === it.id ? "Desfazendo…" : "Desfazer"}
                      </button>
                    ) : null}
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
        {items.length === 0 ? (
          <div className="empty">
            <Icon name="historico" size={28} />
            <b>Nenhuma alteração encontrada.</b>
            <span>As alterações feitas pelo portal passam a aparecer aqui.</span>
          </div>
        ) : null}
      </div>
    </div>
  );
}
