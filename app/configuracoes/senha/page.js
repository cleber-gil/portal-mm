import { redirect } from "next/navigation";
import Shell from "../../_components/Shell";
import ConfigTabs from "../ConfigTabs";
import PasswordForm from "./PasswordForm";
import { currentUser } from "@/lib/core/auth";
import { logoutAllAction } from "../../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Minha senha" };

// não usa requireUser: é aqui que quem está com senha temporária é obrigado a parar
export default async function MyPasswordPage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  const forced = !!user.must_change_password;

  return (
    <Shell user={user} active="config">
      <div className="stack">
        <header className="page-head" style={{ marginBottom: 0 }}>
          <div>
            <div className="eyebrow">Configurações</div>
            <h1 style={{ marginTop: 10 }}>Minha senha</h1>
            <p>{user.name} · {user.email}</p>
          </div>
        </header>
        {forced ? (
          <div className="alert warn" role="status">
            Você entrou com uma senha temporária. Crie a sua senha para continuar usando o portal.
          </div>
        ) : (
          <ConfigTabs user={user} active="senha" />
        )}
        <div className="panel">
          <PasswordForm forced={forced} />
        </div>
        {forced ? null : (
          <div className="panel stack" style={{ maxWidth: 520 }}>
            <div>
              <b>Sair de todos os dispositivos</b>
              <p className="muted small" style={{ marginTop: 4 }}>
                Encerra o acesso no celular, em outros computadores e aqui. Use se perdeu um aparelho ou
                acha que alguém entrou com a sua senha. Trocar a senha já faz isso nos outros aparelhos.
              </p>
            </div>
            <form action={logoutAllAction}>
              <button className="btn secondary" type="submit">Sair de todos os dispositivos</button>
            </form>
          </div>
        )}
      </div>
    </Shell>
  );
}
