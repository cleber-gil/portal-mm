"use client";

import { useFormState, useFormStatus } from "react-dom";
import { Icon } from "../_components/icons";
import { forgotPasswordAction } from "../actions";

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button className="btn" type="submit" disabled={pending} style={{ width: "100%", padding: "11px 16px" }}>
      {pending ? "Enviando…" : "Pedir nova senha"}
    </button>
  );
}

export default function ForgotForm() {
  const [state, action] = useFormState(forgotPasswordAction, null);
  if (state?.ok) {
    return (
      <div className="alert success" role="status">
        {state.ok}
      </div>
    );
  }
  return (
    <form action={action} className="stack" style={{ gap: 16 }}>
      {state?.error ? (
        <div className="alert error" role="alert">
          <Icon name="erro" size={16} />
          {state.error}
        </div>
      ) : null}
      <label className="field">
        <span>Usuário ou e-mail</span>
        <input name="login" type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} required />
      </label>
      <Submit />
    </form>
  );
}
