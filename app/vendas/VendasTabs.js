import Link from "next/link";

// abas do Painel de Vendas, em botões
export default function VendasTabs({ user, active, query = "" }) {
  const q = query ? `?${query}` : "";
  const tabs = [
    { id: "notas", href: `/vendas/notas${q}`, label: "Por notas fiscais" },
    { id: "analitico", href: `/vendas${q}`, label: "Analítico (família, coleção, giro)" },
    ...(user.role === "admin" ? [{ id: "diagnostico", href: `/vendas/diagnostico${q}`, label: "Diagnóstico CFOP" }] : []),
  ];
  return (
    <nav aria-label="Abas do Painel de Vendas" className="row" style={{ gap: 8, flexWrap: "wrap", marginBottom: 20 }}>
      {tabs.map((t) => (
        <Link
          key={t.id}
          href={t.href}
          className={`btn ${t.id === active ? "" : "secondary"}`}
          aria-current={t.id === active ? "page" : undefined}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
