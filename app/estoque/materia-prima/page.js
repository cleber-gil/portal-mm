import Shell from "../../_components/Shell";
import MateriaPrimaView from "./MateriaPrimaView";
import { requireModule } from "@/lib/core/auth";
import { canSeeRawMaterial } from "@/lib/estoque/rawMaterialAccess";
import { redirect } from "next/navigation";
import "../estoque.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Estoque · Matéria-prima" };

export default async function MateriaPrimaPage() {
  const user = await requireModule("estoque", "read");
  if (!canSeeRawMaterial(user)) redirect("/estoque");
  return (
    <Shell user={user} active="estoque">
      <MateriaPrimaView />
    </Shell>
  );
}
