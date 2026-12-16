import Shell from "../../_components/Shell";
import ConfigTabs from "../ConfigTabs";
import { requireManager } from "@/lib/core/auth";
import { sql, ensureSchema } from "@/lib/core/db";

export const dynamic = "force-dynamic";
export const metadata = { title: "Log de senhas" };

// tudo o que mexe em senha, a partir do audit_log
const EVENTOS = {
  pedido_nova_senha: { label: "Pediu nova senha (Esqueci minha senha)", tone: "accent" },
  redefinir_senha: { label: "Senha temporária gerada", tone: "" },
  alterar_usuario: { label: "Senha definida na edição do usuário", tone: "" },
  trocar_propria_senha: { label: "Trocou a própria senha", tone: "ok" },
  senha_repetida_recusada: { label: "Tentou repetir uma senha (recusado)", tone: "missing" },
};
const TZ = "America/Sao_Paulo";
const quando = (d) => new Date(d).toLocaleString("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

export default async function PasswordLogPage({ searchParams }) {
  const actor = await requireManager();
  await ensureSchema();
  const db = sql();
  const admin = actor.role === "admin";
  const busca = String(searchParams?.q || "").trim().slice(0, 80);
  const like = `%${busca.toLowerCase()}%`;
  const acoes = Object.keys(EVENTOS);

  // admin vê todos; gestor vê a própria equipe e ele mesmo
  const rows = await db`
    SELECT a.id, a.action, a.payload, a.created_at, alvo.name AS alvo_nome, alvo.email AS alvo_login, autor.name AS autor_nome,
           (a.user_id = (a.payload->>'userId')::int) AS proprio
    FROM audit_log a
    JOIN users alvo ON alvo.id = (a.payload->>'userId')::int
    LEFT JOIN users autor ON autor.id = a.user_id
    WHERE a.action = ANY(${acoes})
      AND (a.action <> 'alterar_usuario' OR (a.payload->>'senhaAlterada')::boolean)
      AND (${admin} OR alvo.id = ${actor.id} OR (alvo.manager_id = ${actor.id} AND alvo.role = 'usuario'))
      AND (${busca} = '' OR lower(alvo.name) LIKE ${like} OR lower(alvo.email) LIKE ${like})
    ORDER BY a.created_at DESC
    LIMIT 500`;

  return (
    <Shell user={actor} active="config">
      <div className="stack">
        <header className="page-head" style={{ marginBottom: 0 }}>
          <div>
            <div className="eyebrow">Configurações</div>
            <h1 style={{ marginTop: 10 }}>Log de senhas</h1>
            <p>
              Pedidos de nova senha, senhas temporárias geradas e trocas feitas por cada usuário
              {admin ? "" : " da sua equipe"}. A senha em si nunca aparece.
            </p>
          </div>
        </header>
        <ConfigTabs user={actor} active="log-senhas" />
        <form className="row" style={{ gap: 8, maxWidth: 420 }} role="search">
          <input name="q" defaultValue={busca} placeholder="Buscar por nome ou usuário" aria-label="Buscar usuário" />
          <button className="btn secondary" type="submit">Buscar</button>
        </form>
        <div className="table-wrap" style={{ maxHeight: "none" }}>
          <table>
            <thead>
              <tr><th>Data e hora</th><th>Usuário</th><th>O que aconteceu</th><th>Feito por</th><th>IP</th></tr>
            </thead>
            <tbody>
              {rows.length ? rows.map((r) => {
                const ev = EVENTOS[r.action];
                return (
                  <tr key={r.id}>
                    <td className="mono" style={{ whiteSpace: "nowrap" }}>{quando(r.created_at)}</td>
                    <td><b>{r.alvo_nome}</b><div className="small text-2">{r.alvo_login}</div></td>
                    <td>
                      <span className={`chip${ev.tone ? ` ${ev.tone}` : ""}`}>{ev.label}</span>
                      {r.action === "trocar_propria_senha" && r.payload?.eraTemporaria ? <span className="small text-2"> · saiu da temporária</span> : null}
                    </td>
                    <td>{r.proprio ? "O próprio usuário" : r.autor_nome || "—"}</td>
                    <td className="mono small">{r.payload?.ip || "—"}</td>
                  </tr>
                );
              }) : (
                <tr><td colSpan={5} className="text-2">Nenhum registro{busca ? " para essa busca" : ""}.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="small text-2">Mostra os 500 registros mais recentes. A troca de senha não aceita a senha atual nem as 5 anteriores.</p>
      </div>
    </Shell>
  );
}
