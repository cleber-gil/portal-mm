import Link from "next/link";

// abas de Configurações: Usuários (admin/gestor) e Minha senha (todos)
export default function ConfigTabs({ user, active }) {
  const manager = user.role === "admin" || user.role === "gestor";
  const tabs = [
    ...(manager ? [{ id: "usuarios", href: "/configuracoes/usuarios", label: user.role === "admin" ? "Usuários e acessos" : "Minha equipe" }] : []),
    { id: "senha", href: "/configuracoes/senha", label: "Minha senha" },
    ...(manager ? [{ id: "log-senhas", href: "/configuracoes/log-senhas", label: "Log de senhas" }] : []),
  ];
  return (
    <nav aria-label="Configurações" className="seg">
      {tabs.map((t) => (
        <Link key={t.id} href={t.href} aria-current={t.id === active ? "page" : undefined}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
