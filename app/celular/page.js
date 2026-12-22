import { requireAdmin } from "@/lib/core/auth";
import Celular from "./Celular";

export const dynamic = "force-dynamic";
export const metadata = { title: "Ver no celular" };

// prévia das telas do Portal no tamanho de um celular (só admin; usa a sua própria sessão)
export default async function CelularPage({ searchParams }) {
  await requireAdmin();
  const p = String(searchParams?.p || "/");
  const inicial = p.startsWith("/") && !p.startsWith("//") && !p.startsWith("/celular") ? p : "/";
  return <Celular inicial={inicial} />;
}
