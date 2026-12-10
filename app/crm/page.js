import Shell from "../_components/Shell";
import { requireModule } from "@/lib/core/auth";
import "./crm.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "CRM Vendas" };

// CRM Vendas dentro do Portal: o quadro abre /crm/abrir, que gera o ticket de login automático
// e redireciona para o CRM. O menu do Portal continua em cima (e embaixo, no celular).
export default async function CrmPage() {
  const user = await requireModule("crm", "read");
  return (
    <Shell user={user} active="crm">
      <div className="crm-embed">
        <iframe
          src="/crm/abrir"
          title="CRM Vendas"
          allow="clipboard-write"
          referrerPolicy="no-referrer"
        />
        <p className="crm-embed-fora small muted">
          Se o CRM não carregar, <a href="/crm/abrir" target="_blank" rel="noreferrer">abra em outra aba</a>.
        </p>
      </div>
    </Shell>
  );
}
