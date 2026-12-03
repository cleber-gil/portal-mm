"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { currentUser, canAccess } from "@/lib/core/auth";
import { audit } from "@/lib/core/db";
import { getSalesConfig, saveSalesConfig, cleanGoals } from "@/lib/sales/invoiceConfig";
import { prevMonth } from "@/lib/sales/invoiceReport";

const MONTH = /^\d{4}-\d{2}$/;

async function editor() {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (!canAccess(user, "vendas", "edit")) throw new Error("Sem permissão de Edição no Painel de Vendas.");
  return user;
}

export async function saveGoalsAction(_prev, formData) {
  try {
    const user = await editor();
    const month = String(formData.get("mes") || "");
    if (!MONTH.test(month)) return { error: "Mês inválido." };
    const raw = {};
    for (const [k, v] of formData.entries()) if (k.startsWith("meta_")) raw[k.slice(5)] = v;
    const goals = cleanGoals(raw);
    await saveSalesConfig({ metas: { [month]: goals } }, user.id);
    await audit(user.id, "vendas", "salvar_metas", { mes: month, vendedoras: Object.keys(goals).length, total: Object.values(goals).reduce((a, b) => a + b, 0) });
    revalidatePath("/vendas/metas");
    revalidatePath("/vendas/notas");
    return { ok: `Metas de ${month.split("-").reverse().join("/")} salvas (${Object.keys(goals).length} vendedoras).` };
  } catch (e) {
    return { error: e.message || String(e) };
  }
}

export async function copyPreviousGoalsAction(formData) {
  const user = await editor();
  const month = String(formData.get("mes") || "");
  if (!MONTH.test(month)) return;
  const config = await getSalesConfig();
  const prev = config.metas?.[prevMonth(month)] || {};
  if (Object.keys(prev).length) {
    await saveSalesConfig({ metas: { [month]: cleanGoals(prev) } }, user.id);
    await audit(user.id, "vendas", "copiar_metas", { de: prevMonth(month), para: month });
  }
  revalidatePath("/vendas/metas");
  redirect(`/vendas/metas?mes=${month}&copiado=1`);
}
