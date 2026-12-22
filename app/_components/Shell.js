import Link from "next/link";
import { Suspense } from "react";
import { MODULES } from "@/lib/config/modules";
import { logoutAction } from "@/app/actions";
import { Icon } from "./icons";
import BackButton, { NavTracker } from "./BackButton";
import KeyboardWatch from "./KeyboardWatch";

const ROLE_NAME = { admin: "Administrador", gestor: "Gestor", usuario: "Usuário" };

function initials(name) {
  return String(name || "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join("");
}

function RailItem({ href, label, short, icon, active, external, badge = 0 }) {
  const content = (
    <>
      <Icon name={icon} size={20} />
      {badge ? <em className="nav-badge rail-badge" aria-hidden="true">{badge > 99 ? "99+" : badge}</em> : null}
      {external ? <Icon name="externo" size={10} className="ext" /> : null}
      <span className="tip">{label}</span>
      <span className="lbl" aria-hidden="true">{short || label}</span>
    </>
  );
  return external ? (
    <a href={href} target="_blank" rel="noreferrer" className="rail-item" aria-label={`${label} (abre em nova aba)`}>
      {content}
    </a>
  ) : (
    <Link href={href} className={`rail-item${active ? " active" : ""}`} aria-label={label} aria-current={active ? "page" : undefined}>
      {content}
    </Link>
  );
}

// nomes curtos para a barra inferior do celular
const SHORT = { cadastro: "Cadastro", vendas: "Vendas", estoque: "Estoque", crm: "CRM" };

// navegação única: trilho lateral no computador, barra inferior com rótulos no celular
// usuário com um módulo só (ex.: vendedora só com CRM): sem Início nem lista de módulos, ele já entra direto no módulo
export function soloModule(user) {
  if (user.role === "admin" || user.role === "gestor") return null;
  const allowed = navModules(user);
  return allowed.length === 1 ? allowed[0] : null;
}

// módulos do menu; para a vendedora, Vendas aponta para "Minhas vendas"
function navModules(user) {
  return MODULES.filter((m) => user.modules[m.id]).map((m) =>
    m.id === "vendas" && user.seller ? { ...m, href: "/vendas/minhas", name: "Minhas vendas" } : m
  );
}

export function RailNav({ user, active, className = "" }) {
  const solo = soloModule(user);
  const allowed = solo ? [] : navModules(user);
  return (
    <aside className={`rail ${className}`} aria-label="Navegação">
      <Suspense fallback={null}>
        <NavTracker />
      </Suspense>
      <Link href="/" className="brand" aria-label="Início" translate="no">
        <img src="/mm-emblema.webp" alt="Martha Medeiros" width="30" height="43" />
      </Link>
      <nav aria-label="Módulos">
        {solo ? null : <RailItem href="/" label="Início" icon="inicio" active={!active} />}
        {allowed.map((m) => (
          <RailItem key={m.id} href={m.href} label={m.name} short={SHORT[m.id]} icon={m.id} active={active === m.id} external={m.type === "external"} />
        ))}
        {user.role !== "admin" && user.role !== "gestor" ? null : <RailItem
          href={user.pendingResets ? "/configuracoes/usuarios" : "/configuracoes"}
          label={user.pendingResets ? `Configurações (${user.pendingResets} pedido(s) de nova senha)` : "Configurações"}
          short="Config."
          icon="config"
          active={active === "config"}
          badge={user.pendingResets}
        />}
      </nav>
      <span className="spacer" />
      <form action={logoutAction}>
        <button className="rail-item" type="submit" aria-label="Sair">
          <Icon name="sair" size={20} />
          <span className="tip">Sair</span>
          <span className="lbl" aria-hidden="true">Sair</span>
        </button>
      </form>
    </aside>
  );
}

// topo comum a todas as páginas: Voltar + marca, pílula de módulos (Início sempre presente) e usuário
export function TopNav({ user, active, inicio = false }) {
  const solo = soloModule(user);
  const allowed = solo ? [] : navModules(user);
  const manager = user.role === "admin" || user.role === "gestor";
  return (
    <header className="dash-top">
      <div className="dash-left">
        {inicio ? null : <BackButton />}
        <Link href="/" className="dash-brand" aria-label="Início">
          <img src="/mm-emblema.webp" alt="" width="20" height="28" className="spark" />
          <span translate="no">MARTHA MEDEIROS</span>
        </Link>
      </div>
      <nav className="dash-nav" aria-label="Módulos">
        {solo ? null : (
          <Link href="/" className={!active ? "active" : undefined} aria-current={!active ? "page" : undefined}>
            <Icon name="inicio" size={15} /> Início
          </Link>
        )}
        {allowed.map((m) =>
          m.type === "internal" ? (
            <Link key={m.id} href={m.href} className={active === m.id ? "active" : undefined} aria-current={active === m.id ? "page" : undefined}>
              <Icon name={m.id} size={15} /> {m.name.replace(" de Produtos", "").replace("Painel de ", "")}
            </Link>
          ) : (
            <a key={m.id} href={m.href} target="_blank" rel="noreferrer">
              <Icon name={m.id} size={15} /> {m.name.replace(" Vendas", "")}
            </a>
          )
        )}
        {manager ? (
          <Link href="/configuracoes/usuarios" className={active === "config" ? "active" : undefined}>
            <Icon name="usuarios" size={15} /> {user.role === "admin" ? "Usuários" : "Equipe"}
            {user.pendingResets ? (
              <em className="nav-badge" aria-label={`${user.pendingResets} pedido(s) de nova senha`}>{user.pendingResets}</em>
            ) : null}
          </Link>
        ) : null /* quem não é gestor não tem botão de senha: troca obrigatória e "Esqueci minha senha" cobrem */}
      </nav>
      <div className="dash-user">
        {user.role === "admin" ? (
          <Link className="round" href="/celular" aria-label="Ver as telas no formato de celular" title="Ver no celular">
            <Icon name="celular" size={16} />
          </Link>
        ) : null}
        <form action={logoutAction}>
          <button type="submit" className="round" aria-label="Sair" title="Sair">
            <Icon name="sair" size={16} />
          </button>
        </form>
        <span className="avatar" title={`${user.name} · ${ROLE_NAME[user.role] || ""}`}>{initials(user.name)}</span>
      </div>
    </header>
  );
}

// casca das páginas logadas: mesmo topo da tela inicial (computador) + barra inferior (celular)
export default function Shell({ user, active, children }) {
  return (
    <div className="app app-top">
      <a href="#conteudo" className="skip-link">
        Pular para o conteúdo
      </a>
      <KeyboardWatch />
      <RailNav user={user} active={active} className="home-rail" />
      <div className="main">
        <TopNav user={user} active={active} />
        <main className="page" id="conteudo" tabIndex={-1}>
          {children}
        </main>
      </div>
    </div>
  );
}
