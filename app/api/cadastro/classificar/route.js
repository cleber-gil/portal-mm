import { NextResponse } from "next/server";
import { currentUser, canAccess } from "@/lib/core/auth";
import { audit } from "@/lib/core/db";
import { CLASSIFICATION_TYPES, listClassificationValues, listReferencesByCollection, setReferenceClassification, invalidate } from "@/lib/totvs/products";
import { recordChanges } from "@/lib/cadastro/history";

export const maxDuration = 60;

// POST { references: [{ referenceId, code }], typeCode, valueCode, collection }
export async function POST(request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "não autenticado" }, { status: 401 });
  if (!canAccess(user, "cadastro", "edit")) {
    return NextResponse.json({ error: "Seu usuário só tem acesso de consulta neste módulo." }, { status: 403 });
  }

  const body = await request.json().catch(() => ({}));
  const typeCode = Number(body.typeCode);
  const valueCode = String(body.valueCode || "");
  const refs = Array.isArray(body.references) ? body.references.filter((r) => Number.isInteger(r?.referenceId)) : [];

  if (!CLASSIFICATION_TYPES.some((t) => t.code === typeCode)) {
    return NextResponse.json({ error: "Tipo de classificação inválido." }, { status: 400 });
  }
  if (!refs.length || refs.length > 300) {
    return NextResponse.json({ error: "Selecione entre 1 e 300 referências." }, { status: 400 });
  }
  const values = await listClassificationValues();
  const value = values[typeCode]?.find((v) => v.code === valueCode);
  if (!value) return NextResponse.json({ error: "Valor de classificação não encontrado no TOTVS." }, { status: 400 });

  // valor anterior lido direto do TOTVS (sem cache), para o histórico e o desfazer
  const collection = String(body.collection || "");
  const before = new Map();
  if (collection) {
    try {
      invalidate(`refs:${collection}`);
      for (const r of await listReferencesByCollection(collection)) before.set(r.referenceId, r);
    } catch {
      // sem o "antes" a gravação segue; o histórico fica com o anterior vazio
    }
  }

  const results = [];
  const CONCURRENCY = 6;
  for (let i = 0; i < refs.length; i += CONCURRENCY) {
    const batch = refs.slice(i, i + CONCURRENCY);
    const done = await Promise.all(
      batch.map(async (r) => ({ ...r, ...(await setReferenceClassification(r.referenceId, typeCode, valueCode)) }))
    );
    results.push(...done);
  }
  invalidate("refs:");

  await recordChanges(
    user,
    "manual",
    results.map((r) => {
      const prev = before.get(r.referenceId);
      return {
        referenceId: r.referenceId,
        referenceCode: prev?.code || r.code,
        collectionCode: prev?.classifications?.[103]?.code || collection || null,
        typeCode,
        from: prev?.classifications?.[typeCode] || null,
        fromMixed: !!prev?.mixed?.includes(typeCode),
        to: { code: value.code, name: value.name },
        ok: r.ok,
        error: r.error,
      };
    })
  );

  const ok = results.filter((r) => r.ok);
  const failed = results.filter((r) => !r.ok);
  await audit(user.id, "cadastro", "classificar", {
    typeCode,
    valueCode,
    valueName: value.name,
    references: ok.map((r) => r.code),
    failed: failed.map((r) => ({ code: r.code, error: r.error })),
  });
  return NextResponse.json({ ok: ok.length, failed });
}
