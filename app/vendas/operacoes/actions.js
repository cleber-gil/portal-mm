"use server";

import { revalidatePath } from "next/cache";
import { currentUser } from "@/lib/core/auth";
import { audit } from "@/lib/core/db";
import { saveSalesConfig, opCodes } from "@/lib/sales/invoiceConfig";

export async function saveOperationsAction(_prev, formData) {
  const user = await currentUser();
  if (!user || user.role !== "admin") return { error: "Só administradores alteram as operações." };
  const opsVenda = opCodes(formData.get("opsVenda"));
  const opsDevolucao = opCodes(formData.get("opsDevolucao"));
  try {
    await saveSalesConfig({ opsVenda, opsDevolucao }, user.id);
  } catch (e) {
    return { error: e.message || String(e) };
  }
  await audit(user.id, "vendas", "salvar_operacoes", { opsVenda, opsDevolucao });
  revalidatePath("/vendas/notas");
  revalidatePath("/vendas/operacoes");
  return { ok: "Operações salvas. O painel passa a usar estas operações na próxima consulta." };
}
