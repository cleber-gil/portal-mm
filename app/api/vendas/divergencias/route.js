import { NextResponse } from "next/server";
import { currentUser } from "@/lib/core/auth";
import { fetchInvoiceSales, fetchSellerNames } from "@/lib/totvs/invoiceSales";
import { getSalesConfig } from "@/lib/sales/invoiceConfig";
import { fetchSellerIndex, sellerDivergences } from "@/lib/sales/sellerMatch";
import { ALL_BRANCH_CODES } from "@/lib/config/branches";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// GET ?start&end — notas cujo vendedor (CPF da nota) difere do vendedor do movimento da TOTVS. Só admin.
export async function GET(req) {
  const user = await currentUser();
  if (!user || user.role !== "admin") return NextResponse.json({ error: "só admin" }, { status: 403 });
  const sp = new URL(req.url).searchParams;
  const start = sp.get("start"), end = sp.get("end");
  const cfg = await getSalesConfig();
  const notes = await fetchInvoiceSales({ start, end, branches: ALL_BRANCH_CODES, opsVenda: cfg.opsVenda, opsDevolucao: cfg.opsDevolucao });
  const idx = await fetchSellerIndex(start, end, ALL_BRANCH_CODES);
  const div = sellerDivergences(notes, idx);
  const docs = [...new Set(div.map((d) => d.naNota).filter(Boolean))];
  const nomes = docs.length ? await fetchSellerNames(docs).catch(() => ({})) : {};
  return NextResponse.json({
    total: notes.length,
    itens: div.map(({ n, naNota, nomeRelatorio, ambiguo }) => ({
      loja: n.loja, nota: n.nota, serie: n.serie, tipo: n.t === "d" ? "devolução" : "venda", emissao: n.emissao, op: n.op,
      cliente: n.cliNome, valor: n.valor, vendedorNaNota: naNota ? nomes[naNota] || naNota : "(sem vendedor)", vendedorRelatorio: nomeRelatorio, ambiguo,
    })),
  });
}
