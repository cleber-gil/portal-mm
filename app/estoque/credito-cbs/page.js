import Shell from "../../_components/Shell";
import CreditoCbsView from "./CreditoCbsView";
import { requireModule } from "@/lib/core/auth";
import { visibleBranches } from "@/lib/core/access";
import { redirect } from "next/navigation";
import "../estoque.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Estoque · Crédito CBS" };

export default async function CreditoCbsPage() {
  const user = await requireModule("estoque", "read");
  const allowed = visibleBranches(user);
  if (!["admin", "gestor"].includes(user.role) || (allowed && !allowed.includes(1))) redirect("/estoque");
  return (
    <Shell user={user} active="estoque">
      <CreditoCbsView isAdmin={user.role === "admin"} />
    </Shell>
  );
}
