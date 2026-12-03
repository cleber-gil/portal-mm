"use client";

import { useFormState, useFormStatus } from "react-dom";
import { resetPasswordAction } from "./actions";

function Submit({ compact }) {
  const { pending } = useFormStatus();
  return (
    <button className={`btn ${compact ? "ghost" : "secondary"}`} type="submit" disabled={pending}>
      {pending ? "Gerando…" : "Redefinir senha"}
    </button>
  );
}

// gera senha temporária; ela aparece só aqui, uma vez — quem redefiniu repassa ao usuário
export default function ResetPassword({ userId, userName, compact = false }) {
  const [state, action] = useFormState(resetPasswordAction, null);
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!confirm(`Gerar uma senha temporária para ${userName}? A senha atual deixa de funcionar.`)) e.preventDefault();
      }}
    >
      <input type="hidden" name="id" value={userId} />
      {state?.temp ? (
        <div className="alert success" role="status" style={{ display: "block" }}>
          Senha temporária de <b>{state.name}</b> ({state.login}):{" "}
          <code className="mono" style={{ fontSize: 16, userSelect: "all" }}>{state.temp}</code>
          <br />
          <span className="small">Copie agora: ela não aparece de novo. No próximo acesso o usuário vai criar a própria senha.</span>
        </div>
      ) : (
        <>
          {state?.error ? <span className="small" role="alert" style={{ color: "var(--danger, #b42318)" }}>{state.error} </span> : null}
          <Submit compact={compact} />
        </>
      )}
    </form>
  );
}
