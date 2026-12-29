import Shell from "../_components/Shell";
import { requireModule } from "@/lib/core/auth";
import "./crm.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "CRM Vendas" };

// CRM Vendas dentro do Portal: o quadro abre /crm/abrir, que gera o ticket de login automático
// e redireciona para o CRM. O menu do Portal continua em cima (e embaixo, no celular).
export default async function CrmPage({ searchParams }) {
  const user = await requireModule("crm", "read");
  // ?cliente=<código TOTVS>: abre direto a ficha da cliente (o CRM confere se ela é da carteira)
  const cliente = /^\d{1,12}$/.test(searchParams?.cliente || "") ? searchParams.cliente : "";
  const src = cliente ? `/crm/abrir?cliente=${cliente}` : "/crm/abrir";
  return (
    <Shell user={user} active="crm">
      <div className="crm-embed">
        <iframe
          src={src}
          title="CRM Vendas"
          allow="clipboard-write"
          referrerPolicy="no-referrer"
        />
        <p className="crm-embed-fora small muted">
          Se o CRM não carregar, <a href={src} target="_blank" rel="noreferrer">abra em outra aba</a>.
        </p>
      </div>
    </Shell>
  );
}
