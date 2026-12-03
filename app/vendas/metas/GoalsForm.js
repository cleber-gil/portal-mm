"use client";

import { useState } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { saveGoalsAction } from "./actions";

const BRL0 = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button className="btn" type="submit" disabled={pending}>
      {pending ? "Salvando…" : "Salvar metas"}
    </button>
  );
}

export default function GoalsForm({ month, list, canEdit }) {
  const [state, action] = useFormState(saveGoalsAction, null);
  const [values, setValues] = useState(() => Object.fromEntries(list.map((s) => [s.doc, s.meta ?? ""])));
  const total = Object.values(values).reduce((a, b) => a + (Number(b) || 0), 0);
  return (
    <form action={action} className="stack">
      <input type="hidden" name="mes" value={month} />
      {state?.error ? <div className="alert error" role="alert">{state.error}</div> : null}
      {state?.ok ? <div className="alert success" role="status">{state.ok}</div> : null}
      <div className="table-wrap" style={{ maxHeight: "none" }}>
        <table>
          <thead>
            <tr>
              <th>Vendedora</th>
              <th>Loja</th>
              <th className="num">Vendido no mês</th>
              <th className="num">Meta (R$)</th>
              <th className="num">% atingido</th>
            </tr>
          </thead>
          <tbody>
            {list.map((s) => {
              const meta = Number(values[s.doc]) || 0;
              return (
                <tr key={s.doc}>
                  <td>{s.name}</td>
                  <td>{s.branch}</td>
                  <td className="num">{BRL0.format(s.liq)}</td>
                  <td className="num">
                    <input
                      type="number"
                      min="0"
                      step="100"
                      name={`meta_${s.doc}`}
                      value={values[s.doc]}
                      disabled={!canEdit}
                      onChange={(e) => setValues((v) => ({ ...v, [s.doc]: e.target.value }))}
                      style={{ width: 130, textAlign: "right" }}
                      aria-label={`Meta de ${s.name}`}
                    />
                  </td>
                  <td className="num">{meta ? `${Math.round((s.liq / meta) * 100)}%` : "–"}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <th colSpan={3}>Total das metas</th>
              <th className="num">{BRL0.format(total)}</th>
              <th />
            </tr>
          </tfoot>
        </table>
      </div>
      {canEdit ? (
        <div>
          <Submit />
        </div>
      ) : (
        <p className="small muted">Só quem tem Edição no Painel de Vendas altera as metas.</p>
      )}
    </form>
  );
}
