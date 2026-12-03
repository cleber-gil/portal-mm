import { NextResponse } from "next/server";
import { currentUser, canAccess } from "@/lib/core/auth";
import { audit } from "@/lib/core/db";
import { getChange, markUndone, recordChanges, undoBlocker } from "@/lib/cadastro/history";
import { listReferencesByCollection, setReferenceClassification, invalidate } from "@/lib/totvs/products";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// POST { id } — devolve a referência ao valor anterior no TOTVS
export async function POST(request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "não autenticado" }, { status: 401 });
  if (!canAccess(user, "cadastro", "delete")) {
    return NextResponse.json({ error: "Seu usuário não tem permissão de Deleção (desfazer) neste módulo." }, { status: 403 });
  }
  const { id } = await request.json().catch(() => ({}));
  const change = await getChange(id);
  if (!change) return NextResponse.json({ error: "Alteração não encontrada." }, { status: 404 });
  const blocker = undoBlocker(change);
  if (blocker) return NextResponse.json({ error: blocker }, { status: 409 });

  // só desfaz se a referência ainda está com o valor que essa alteração gravou
  invalidate(`refs:${change.collection_code}`);
  const refs = await listReferencesByCollection(change.collection_code);
  const ref = refs.find((r) => r.referenceId === change.reference_id);
  const now = ref?.classifications?.[change.type_code] || null;
  if (!ref) return NextResponse.json({ error: "Referência não encontrada (ou inativa) no TOTVS." }, { status: 409 });
  if (now?.code !== change.to_code || ref.mixed.includes(change.type_code)) {
    return NextResponse.json(
      { error: `A referência foi alterada depois (hoje está "${now?.name || "vazio"}"). Corrija pela tela de cadastro.` },
      { status: 409 }
    );
  }

  const res = await setReferenceClassification(change.reference_id, change.type_code, change.from_code);
  invalidate("refs:");
  const [undoId] = await recordChanges(user, "desfazer", [
    {
      referenceId: change.reference_id,
      referenceCode: change.reference_code,
      collectionCode: change.collection_code,
      typeCode: change.type_code,
      from: { code: change.to_code, name: change.to_name },
      to: { code: change.from_code, name: change.from_name },
      ok: res.ok,
      error: res.error,
      undoOf: change.id,
    },
  ]);
  if (!res.ok) return NextResponse.json({ error: `TOTVS recusou: ${res.error}` }, { status: 502 });
  if (undoId) await markUndone(change.id, undoId);
  await audit(user.id, "cadastro", "desfazer_classificacao", { changeId: change.id, reference: change.reference_code });
  return NextResponse.json({ ok: true });
}
