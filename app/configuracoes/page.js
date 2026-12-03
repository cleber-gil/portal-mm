import { redirect } from "next/navigation";
import { requireUser } from "@/lib/core/auth";

export const dynamic = "force-dynamic";

export default async function ConfigPage() {
  const user = await requireUser();
  redirect(user.role === "admin" || user.role === "gestor" ? "/configuracoes/usuarios" : "/configuracoes/senha");
}
