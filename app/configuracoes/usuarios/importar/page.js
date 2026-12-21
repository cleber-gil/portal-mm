import Link from "next/link";
import Shell from "../../../_components/Shell";
import ImportSellers from "./ImportSellers";
import { requireAdmin } from "@/lib/core/auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "Importar vendedoras" };

export default async function ImportarPage() {
  const user = await requireAdmin();
  return (
    <Shell user={user} active="config">
      <div style={{ maxWidth: 900 }}>
        <p className="small"><Link href="/configuracoes/usuarios">← Usuários</Link></p>
        <h1>Importar vendedoras</h1>
        <p className="muted" style={{ marginBottom: 16 }}>
          Cole os e-mails. O Portal busca o CPF de cada uma nas vendedoras do CRM (vindas da TOTVS) e gera uma senha provisória diferente para cada.
        </p>
        <ImportSellers />
      </div>
    </Shell>
  );
}
