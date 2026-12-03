import Link from "next/link";
import Shell from "../../_components/Shell";
import VendasTabs from "../VendasTabs";
import OperationsForm from "./OperationsForm";
import { requireAdmin } from "@/lib/core/auth";
import { getSalesConfig, DEFAULT_CONFIG } from "@/lib/sales/invoiceConfig";
import "../vendas.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Operações de venda" };

export default async function OperacoesPage() {
  const user = await requireAdmin();
  const config = await getSalesConfig();
  return (
    <Shell user={user} active="vendas">
      <div className="vendas">
        <header className="head">
          <div>
            <div className="eyebrow">Painel de Vendas · somente administrador</div>
            <h1>Operações consideradas</h1>
            <p>Quais códigos de operação do TOTVS contam como venda e quais descontam como devolução.</p>
          </div>
        </header>
        <VendasTabs user={user} active="operacoes" />
        <div className="panel stack">
          <OperationsForm opsVenda={config.opsVenda} opsDevolucao={config.opsDevolucao} defaults={DEFAULT_CONFIG} />
          <p className="small muted">
            Para ver todas as operações que aparecem num período (inclusive as que ficam de fora), use a aba{" "}
            <Link href="/vendas/diagnostico">Diagnóstico</Link>.
          </p>
        </div>
      </div>
    </Shell>
  );
}
