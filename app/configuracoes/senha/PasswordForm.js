"use client";

import { useFormState, useFormStatus } from "react-dom";
import PasswordInput from "../../_components/PasswordInput";
import { changeOwnPasswordAction } from "./actions";

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button className="btn" type="submit" disabled={pending}>
      {pending ? "Salvando…" : "Salvar nova senha"}
    </button>
  );
}

export default function PasswordForm({ forced }) {
  const [state, action] = useFormState(changeOwnPasswordAction, null);
  return (
    <form action={action} className="stack" style={{ maxWidth: 380 }} key={state?.ok || "f"}>
      {state?.error ? (
        <div className="alert error" role="alert">
          {state.error}
        </div>
      ) : null}
      {state?.ok ? (
        <div className="alert success" role="status">
          {state.ok}
        </div>
      ) : null}
      <label className="field">
        <span>{forced ? "Senha temporária" : "Senha atual"}</span>
        <PasswordInput name="current" autoComplete="current-password" required />
      </label>
      <label className="field">
        <span>Nova senha</span>
        <PasswordInput name="password" autoComplete="new-password" minLength={8} required />
        <span className="help">Mínimo de 8 caracteres.</span>
      </label>
      <label className="field">
        <span>Confirmar nova senha</span>
        <PasswordInput name="confirm" autoComplete="new-password" minLength={8} required />
      </label>
      <div>
        <Submit />
      </div>
    </form>
  );
}
