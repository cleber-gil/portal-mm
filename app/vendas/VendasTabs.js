import Link from "next/link";

// abas do Painel de Vendas, em botões
export default function VendasTabs({ user, active, query = "" }) {
  const q = query ? `?${query}` : "";
  const tabs = [
    { id: "notas", href: `/vendas/notas${q}`, label: "Por notas fiscais", short: "Notas" },
    { id: "analitico", href: `/vendas${q}`, label: "Analítico" },
    { id: "relatorios", href: `/vendas/relatorios${q}`, label: "Relatórios" },
    { id: "metas", href: "/vendas/metas", label: "Metas" },
    ...(user.role === "admin"
      ? [
          { id: "operacoes", href: "/vendas/operacoes", label: "Operações" },
          { id: "conferencia", href: `/vendas/conferencia${q}`, label: "Conferência TOTVS" },
          { id: "diagnostico", href: `/vendas/diagnostico${q}`, label: "Diagnóstico" },
        ]
      : []),
  ];
  return (
    <nav aria-label="Abas do Painel de Vendas" className="seg">
      {tabs.map((t) => (
        <Link key={t.id} href={t.href} aria-current={t.id === active ? "page" : undefined} aria-label={t.label}>
          {t.short ? (
            <>
              <span className="m-hide">{t.label}</span>
              <span className="m-only">{t.short}</span>
            </>
          ) : (
            t.label
          )}
        </Link>
      ))}
    </nav>
  );
}
