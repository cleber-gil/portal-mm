import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import Shell from "../../../_components/Shell";
import UserForm from "../UserForm";
import { Icon } from "../../../_components/icons";
import { updateUserAction } from "../actions";
import ResetPassword from "../ResetPassword";
import { requireManager } from "@/lib/core/auth";
import { sql, ensureSchema } from "@/lib/core/db";
import { MODULES, PERMS } from "@/lib/config/modules";
import { BRANCHES, ROLES } from "@/lib/config/branches";
import { canManageTarget } from "@/lib/core/access";

export const dynamic = "force-dynamic";
export const metadata = { title: "Editar usuário" };

export default async function EditUserPage({ params }) {
  const actor = await requireManager();
  await ensureSchema();
  const db = sql();
  const id = Number(params.id);
  if (id === actor.id) redirect("/configuracoes/usuarios");
  const [u] = await db`SELECT id, name, email, role, manager_id, all_branches, active, crm_cpf FROM users WHERE id = ${id}`;
  if (!u || !canManageTarget(actor, u)) notFound();
  const rows = await db`SELECT module_id, can_read, can_create, can_edit, can_delete FROM user_modules WHERE user_id = ${id}`;
  const perms = Object.fromEntries(
    rows.map((r) => [r.module_id, { read: !!r.can_read, create: !!r.can_create, edit: !!r.can_edit, delete: !!r.can_delete }])
  );
  const branches = (await db`SELECT branch_code FROM user_branches WHERE user_id = ${id}`).map((r) => r.branch_code);
  const managers =
    actor.role === "admin"
      ? await db`SELECT id, name FROM users WHERE role = 'gestor' AND active AND id <> ${id} ORDER BY name`
      : [];

  return (
    <Shell user={actor} active="config">
      <div className="stack">
        <div>
          <Link href="/configuracoes/usuarios" className="btn ghost" style={{ paddingLeft: 0 }}>
            <Icon name="voltar" size={16} /> Configurações · Usuários
          </Link>
          <h1 style={{ marginTop: 8 }}>{u.name}</h1>
          <p className="text-2" style={{ marginTop: 4 }}>
            {u.email}
          </p>
        </div>
        <div className="panel stack">
          <h2>Senha</h2>
          <p className="small text-2">
            A senha atual não pode ser vista. Gere uma temporária e repasse ao usuário: no próximo acesso ele cria a própria.
          </p>
          <ResetPassword userId={u.id} userName={u.name} />
        </div>
        <div className="panel">
          <UserForm
            action={updateUserAction}
            actor={actor}
            modules={MODULES}
            perms={PERMS}
            branches={BRANCHES}
            roles={ROLES}
            managers={managers}
            user={{ ...u, perms, branches }}
            submitLabel="Salvar"
          />
        </div>
      </div>
    </Shell>
  );
}
