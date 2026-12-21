import Link from "next/link";
import Shell from "../../_components/Shell";
import UserForm from "./UserForm";
import ResetPassword from "./ResetPassword";
import ConfigTabs from "../ConfigTabs";
import { createUserAction } from "./actions";
import { requireManager } from "@/lib/core/auth";
import { sql, ensureSchema } from "@/lib/core/db";
import { MODULES, PERMS, FULL_PERMS, permsSummary } from "@/lib/config/modules";
import { BRANCHES, ROLES, branchName } from "@/lib/config/branches";

export const dynamic = "force-dynamic";
export const metadata = { title: "Usuários" };

const DATE_FMT = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
const fmt = (d) => (d ? DATE_FMT.format(new Date(d)) : "—");

export default async function UsersPage({ searchParams }) {
  const actor = await requireManager();
  await ensureSchema();
  const db = sql();
  const admin = actor.role === "admin";

  // admin vê todos; gestor vê só a própria equipe
  const users = admin
    ? await db`SELECT u.id, u.name, u.email, u.role, u.active, u.all_branches, u.last_login_at, u.must_change_password, m.name AS manager_name
        FROM users u LEFT JOIN users m ON m.id = u.manager_id ORDER BY u.role, u.name`
    : await db`SELECT u.id, u.name, u.email, u.role, u.active, u.all_branches, u.last_login_at, u.must_change_password, NULL AS manager_name
        FROM users u WHERE u.manager_id = ${actor.id} AND u.role = 'usuario' ORDER BY u.name`;
  const ids = users.map((u) => u.id);
  const mods = ids.length
    ? await db`SELECT user_id, module_id, can_read, can_create, can_edit, can_delete FROM user_modules WHERE user_id = ANY(${ids})`
    : [];
  const brs = ids.length ? await db`SELECT user_id, branch_code FROM user_branches WHERE user_id = ANY(${ids})` : [];
  const modsBy = {};
  for (const r of mods) {
    const p = { read: !!r.can_read, create: !!r.can_create, edit: !!r.can_edit, delete: !!r.can_delete };
    if (p.create || p.edit || p.delete) p.read = true;
    if (p.read) (modsBy[r.user_id] ||= {})[r.module_id] = p;
  }
  const brsBy = {};
  for (const r of brs) (brsBy[r.user_id] ||= []).push(r.branch_code);
  // pedidos de "Esqueci minha senha" em aberto (admin vê todos; gestor, só os da equipe)
  const resetRequests = admin
    ? await db`SELECT r.user_id, max(r.created_at) AS created_at, u.name, u.email
        FROM password_reset_requests r JOIN users u ON u.id = r.user_id
        WHERE r.resolved_at IS NULL AND u.active AND u.id <> ${actor.id}
        GROUP BY r.user_id, u.name, u.email ORDER BY max(r.created_at)`
    : await db`SELECT r.user_id, max(r.created_at) AS created_at, u.name, u.email
        FROM password_reset_requests r JOIN users u ON u.id = r.user_id
        WHERE r.resolved_at IS NULL AND u.active AND u.manager_id = ${actor.id} AND u.role = 'usuario'
        GROUP BY r.user_id, u.name, u.email ORDER BY max(r.created_at)`;
  const managers = admin ? await db`SELECT id, name FROM users WHERE role = 'gestor' AND active ORDER BY name` : [];

  // ordenação por coluna (clicar no título): ?ordem=<coluna>&dir=asc|desc
  const ordem = String(searchParams?.ordem || "");
  const dir = searchParams?.dir === "desc" ? -1 : 1;
  const coll = new Intl.Collator("pt-BR", { sensitivity: "base", numeric: true });
  const chave = {
    nome: (u) => u.name || "",
    perfil: (u) => ROLES.findIndex((r) => r.id === u.role),
    gestor: (u) => u.manager_name || "",
    filiais: (u) => (u.role === "admin" || u.all_branches ? -1 : (brsBy[u.id] || []).length),
    acesso: (u) => (u.last_login_at ? new Date(u.last_login_at).getTime() : 0),
  };
  for (const m of MODULES) chave[`m_${m.id}`] = (u) => (u.role === "admin" ? 9 : PERMS.filter((x) => modsBy[u.id]?.[m.id]?.[x.id]).length);
  if (chave[ordem]) {
    users.sort((a, b) => {
      const x = chave[ordem](a), y = chave[ordem](b);
      const c = typeof x === "string" ? coll.compare(x, y) : x - y;
      return (c || coll.compare(a.name || "", b.name || "")) * (c ? dir : 1);
    });
  }
  const Th = ({ id, children }) => {
    const ativo = ordem === id;
    const prox = ativo && dir === 1 ? "desc" : "asc";
    return (
      <th aria-sort={ativo ? (dir === 1 ? "ascending" : "descending") : undefined}>
        <Link href={`/configuracoes/usuarios?ordem=${id}&dir=${prox}`} scroll={false} style={{ color: "inherit", textDecoration: "none", whiteSpace: "nowrap" }}>
          {children} <span aria-hidden="true" className="muted">{ativo ? (dir === 1 ? "▲" : "▼") : "↕"}</span>
        </Link>
      </th>
    );
  };

  const branchesLabel = (u) => {
    if (u.role === "admin" || u.all_branches) return "Todas";
    const list = (brsBy[u.id] || []).sort((a, b) => a - b).map(branchName);
    return list.length ? list.join(", ") : <span className="chip missing">nenhuma</span>;
  };

  return (
    <Shell user={actor} active="config">
      <div className="stack">
        <header className="page-head" style={{ marginBottom: 0 }}>
          <div>
            <div className="eyebrow">Configurações</div>
            <h1 style={{ marginTop: 10 }}>{admin ? "Usuários e acessos" : "Minha equipe"}</h1>
            <p>
              {admin
                ? "Administrador gerencia todos. Gestor gerencia a própria equipe, liberando só o que ele mesmo tem."
                : "Você gerencia os usuários da sua equipe. Só é possível liberar módulos e filiais que você tem."}
            </p>
          </div>
        </header>
        <ConfigTabs user={actor} active="usuarios" />
        {admin ? (
          <p style={{ marginTop: -8 }}>
            <Link className="btn secondary" href="/configuracoes/usuarios/importar">Importar vendedoras em lote</Link>
          </p>
        ) : null}
        <p className="small text-2" style={{ marginTop: -12 }}>
          Acessos por módulo: <b>L</b> Leitura · <b>G</b> Gravação · <b>E</b> Edição · <b>D</b> Deleção. As senhas ficam
          criptografadas e não podem ser vistas; use <b>Redefinir senha</b> para gerar uma temporária.
        </p>
        {searchParams?.salvo ? (
          <div className="alert success" role="status">
            Alterações salvas.
          </div>
        ) : null}

        {resetRequests.length ? (
          <div className="alert warn stack" role="status" style={{ display: "block" }}>
            <b>
              {resetRequests.length === 1 ? "1 pedido" : `${resetRequests.length} pedidos`} de “Esqueci minha senha”
            </b>
            <p className="small" style={{ margin: "4px 0 10px" }}>
              Confirme com a pessoa (WhatsApp ou pessoalmente) antes de passar a senha temporária.
            </p>
            {resetRequests.map((r) => (
              <div key={r.user_id} className="row" style={{ alignItems: "center", gap: 12, flexWrap: "wrap", marginTop: 6 }}>
                <span>
                  <b>{r.name}</b> <span className="muted small">({r.email}) · pedido em {fmt(r.created_at)}</span>
                </span>
                <ResetPassword userId={r.user_id} userName={r.name} compact />
              </div>
            ))}
          </div>
        ) : null}

        <div className="table-wrap" style={{ maxHeight: "none" }}>
          <table>
            <thead>
              <tr>
                <Th id="nome">Nome</Th>
                <Th id="perfil">Perfil</Th>
                {admin ? <Th id="gestor">Gestor</Th> : null}
                <Th id="filiais">Filiais</Th>
                {MODULES.map((m) => (
                  <Th key={m.id} id={`m_${m.id}`}>{m.name}</Th>
                ))}
                <Th id="acesso">Último acesso</Th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td>
                    <b style={{ fontWeight: 500 }}>{u.name}</b>{" "}
                    {!u.active ? <span className="chip missing">inativo</span> : null}
                    {u.must_change_password ? <span className="chip warn">senha temporária</span> : null}
                    <br />
                    <span className="muted small">{u.email}</span>
                  </td>
                  <td>
                    <span className={`chip${u.role === "admin" ? " ok" : u.role === "gestor" ? " accent" : ""}`}>
                      {ROLES.find((r) => r.id === u.role)?.name || u.role}
                    </span>
                  </td>
                  {admin ? <td className="text-2">{u.manager_name || "—"}</td> : null}
                  <td className="text-2">
                    <span className="truncate" style={{ maxWidth: 220 }}>
                      {branchesLabel(u)}
                    </span>
                  </td>
                  {MODULES.map((m) => {
                    const p = u.role === "admin" ? FULL_PERMS : modsBy[u.id]?.[m.id];
                    return (
                      <td key={m.id} className="mono small" title={p ? PERMS.filter((x) => p[x.id]).map((x) => x.name).join(", ") : "Sem acesso"}>
                        {p ? permsSummary(p) : <span className="muted">—</span>}
                      </td>
                    );
                  })}
                  <td className="muted mono small">{fmt(u.last_login_at)}</td>
                  <td>
                    {u.id !== actor.id ? (
                      <div className="row" style={{ gap: 6, flexWrap: "nowrap" }}>
                        <Link href={`/configuracoes/usuarios/${u.id}`} className="btn secondary">
                          Editar
                        </Link>
                        <ResetPassword userId={u.id} userName={u.name} compact />
                      </div>
                    ) : (
                      <Link href="/configuracoes/senha" className="btn ghost">
                        Minha senha
                      </Link>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {users.length === 0 ? (
            <div className="empty">
              <b>Sua equipe ainda está vazia.</b>
              <span>Crie o primeiro usuário no formulário abaixo.</span>
            </div>
          ) : null}
        </div>

        <div className="panel stack">
          <h2>Novo usuário</h2>
          <UserForm
            action={createUserAction}
            actor={actor}
            modules={MODULES}
            perms={PERMS}
            branches={BRANCHES}
            roles={ROLES}
            managers={managers}
            submitLabel="Criar usuário"
          />
        </div>
      </div>
    </Shell>
  );
}
