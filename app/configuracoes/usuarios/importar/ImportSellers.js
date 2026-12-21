"use client";

import { useState } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { previewImportAction, createImportAction } from "./actions";

function Submit({ children, busy }) {
  const { pending } = useFormStatus();
  return (
    <button className="btn" type="submit" disabled={pending}>
      {pending ? busy : children}
    </button>
  );
}

export default function ImportSellers() {
  const [prev, preview] = useFormState(previewImportAction, null);
  const [done, create] = useFormState(createImportAction, null);
  const [escolha, setEscolha] = useState({});

  if (done?.criados) {
    const texto = done.criados.map((c) => `${c.name}\t${c.email}\t${c.temp}`).join("\n");
    return (
      <div>
        <div className="alert success" role="status" style={{ display: "block" }}>
          <b>{done.criados.length} vendedora(s) criada(s).</b> Copie as senhas agora: elas não aparecem de novo.
          No primeiro acesso cada uma cria a própria senha.
        </div>
        <div className="table-wrap" style={{ margin: "12px 0" }}>
          <table>
            <thead><tr><th>Nome</th><th>Login</th><th>Senha provisória</th></tr></thead>
            <tbody>
              {done.criados.map((c) => (
                <tr key={c.email}><td>{c.name}</td><td>{c.email}</td><td><code className="mono" style={{ userSelect: "all" }}>{c.temp}</code></td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <button className="btn secondary" type="button" onClick={() => navigator.clipboard?.writeText(texto)}>Copiar tudo</button>
        {done.erros?.length ? (
          <div className="alert warn" style={{ display: "block", marginTop: 12 }}>
            <b>Não criadas:</b>
            <ul>{done.erros.map((e) => <li key={e}>{e}</li>)}</ul>
          </div>
        ) : null}
      </div>
    );
  }

  if (prev?.linhas) {
    const cpfDe = (l) => (escolha[l.email] ?? l.cpf) || "";
    const nomeDe = (cpf) => prev.vendedoras.find((v) => v.cpf === cpf)?.nome || "";
    const itens = prev.linhas.filter((l) => !l.existe).map((l) => ({ email: l.email, cpf: cpfDe(l), nome: nomeDe(cpfDe(l)) }));
    const pendentes = itens.filter((i) => !i.cpf).length;
    return (
      <form action={create}>
        <p className="small muted">
          Confira a vendedora (CPF) de cada e-mail. Todas recebem CRM, Vendas (Minhas vendas) e Estoque, só leitura, com todas as filiais.
        </p>
        {done?.error ? <div className="alert error" role="alert">{done.error}</div> : null}
        <div className="table-wrap" style={{ margin: "12px 0" }}>
          <table>
            <thead><tr><th>E-mail</th><th>Vendedora (TOTVS)</th><th>Situação</th></tr></thead>
            <tbody>
              {prev.linhas.map((l) => (
                <tr key={l.email}>
                  <td>{l.email}</td>
                  <td>
                    {l.existe ? "—" : (
                      <select value={cpfDe(l)} onChange={(e) => setEscolha({ ...escolha, [l.email]: e.target.value })} aria-label={`Vendedora de ${l.email}`}>
                        <option value="">— escolher —</option>
                        {prev.vendedoras.map((v) => (
                          <option key={v.cpf} value={v.cpf}>
                            {v.nome} · CPF …{v.cpf.slice(-4)}{v.inativa ? " (inativa)" : ""}{v.foraDoCrm ? " (fora do CRM)" : ""}
                          </option>
                        ))}
                      </select>
                    )}
                  </td>
                  <td className="small">
                    {l.existe ? <span className="chip">já existe</span>
                      : !cpfDe(l) ? <span className="chip warn">{l.como || "não achei"}</span>
                      : escolha[l.email] ? "escolhida" : `achada pelo ${l.como}`}
                    {l.cpfEmUso && !escolha[l.email] ? <span className="chip warn"> CPF já usado</span> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <input type="hidden" name="itens" value={JSON.stringify(itens)} />
        <Submit busy="Criando…">Criar {itens.length - pendentes} vendedora(s)</Submit>
        {pendentes ? <span className="small muted"> · {pendentes} sem vendedora escolhida ficam de fora</span> : null}
      </form>
    );
  }

  return (
    <form action={preview}>
      {prev?.error ? <div className="alert error" role="alert">{prev.error}</div> : null}
      <label htmlFor="lista">Um e-mail por linha. Pode colar da planilha com Nome, E-mail e CPF: se tiver CPF, ele é usado; sem CPF, o Portal procura no CRM.</label>
      <textarea id="lista" name="lista" rows={12} style={{ width: "100%", fontFamily: "var(--font-mono)" }} required />
      <div style={{ marginTop: 10 }}>
        <Submit busy="Procurando no CRM/TOTVS…">Conferir</Submit>
      </div>
    </form>
  );
}
