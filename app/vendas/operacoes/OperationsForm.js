"use client";

import { useFormState, useFormStatus } from "react-dom";
import { saveOperationsAction } from "./actions";

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button className="btn" type="submit" disabled={pending}>
      {pending ? "Salvando…" : "Salvar operações"}
    </button>
  );
}

export default function OperationsForm({ opsVenda, opsDevolucao, defaults }) {
  const [state, action] = useFormState(saveOperationsAction, null);
  return (
    <form action={action} className="stack" style={{ maxWidth: 560 }}>
      {state?.error ? <div className="alert error" role="alert">{state.error}</div> : null}
      {state?.ok ? <div className="alert success" role="status">{state.ok}</div> : null}
      <label className="field">
        <span>Operações de venda (notas de saída — somam)</span>
        <input name="opsVenda" defaultValue={opsVenda.join(", ")} autoComplete="off" required />
        <span className="help">Padrão: {defaults.opsVenda.join(", ")}</span>
      </label>
      <label className="field">
        <span>Operações de devolução (notas de entrada — subtraem)</span>
        <input name="opsDevolucao" defaultValue={opsDevolucao.join(", ")} autoComplete="off" />
        <span className="help">Padrão: {defaults.opsDevolucao.join(", ")}. Deixe vazio para não descontar devoluções.</span>
      </label>
      <div>
        <Submit />
      </div>
    </form>
  );
}
