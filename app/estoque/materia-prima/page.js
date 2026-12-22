import Shell from "../../_components/Shell";
import MateriaPrimaView from "./MateriaPrimaView";
import { requireModule } from "@/lib/core/auth";
import { visibleBranches } from "@/lib/core/access";
import { redirect } from "next/navigation";
import "../estoque.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Estoque · Matéria-prima" };

export default async function MateriaPrimaPage() {
  const user = await requireModule("estoque", "read");
  const allowed = visibleBranches(user);
  if (allowed && !allowed.includes(1)) redirect("/estoque");
  return (
    <Shell user={user} active="estoque">
      <MateriaPrimaView />
    </Shell>
  );
}
