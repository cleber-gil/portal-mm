"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Icon } from "../../_components/icons";

const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const INT = new Intl.NumberFormat("pt-BR");
const DT = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
const br = (iso) => String(iso).slice(0, 10).split("-").reverse().join("/");
const SOURCE = { manual: "manual", automatica: "automática" };

export default function CreditoCbsView({ isAdmin }) {
  const [list, setList] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setError("");
    fetch("/api/estoque/credito-cbs")
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || `Erro ${r.status}`);
        setList(j.snapshots);
      })
      .catch((e) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  async function snap() {
    if (!confirm("Tirar uma foto do estoque agora? Leva cerca de 1 a 2 minutos.")) return;
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/estoque/credito-cbs", { method: "POST" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `Erro ${r.status}`);
      load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const official = list?.find((s) => s.official);
  const latest = official || list?.[0];
  const t = latest?.totals;

  return (
    <div className="estoque mp">
      <header className="head">
        <div>
          <div className="eyebrow">
            <Link href="/estoque">Estoque</Link> · <Link href="/estoque/materia-prima">Matéria-prima</Link>
          </div>
          <h1>Crédito presumido de CBS · estoque</h1>
          <p>
            Foto do estoque de matéria-prima da Matriz com as notas de compra que comprovam cada grupo (LC 214/2025, art. 381).
            A foto oficial é tirada automaticamente em 31/12/2026 às 23h30.
          </p>
        </div>
        {isAdmin ? (
          <div className="row no-print" style={{ gap: 8 }}>
            <button className="btn" onClick={snap} disabled={busy}>
              {busy ? "Tirando a foto… (1–2 min)" : "Tirar foto agora"}
            </button>
          </div>
        ) : null}
      </header>

      <div className="alert warn" style={{ marginBottom: 18 }}>
        Valores para conferência com o contador: crédito só sobre notas de PJ nacional; compras de pessoa física, importados e
        estoque sem nota (antes de abril/2025) ficam separados e sem crédito. Base, PF e itens tintos ainda dependem de confirmação.
      </div>

      {error ? <div className="alert error" role="alert">{error}</div> : null}

      {!list ? (
        <div className="skeleton" style={{ height: 160 }} />
      ) : !list.length ? (
        <p className="text-2">Nenhuma foto ainda.{isAdmin ? " Use “Tirar foto agora” para ver uma prévia." : ""}</p>
      ) : (
        <>
          <section className="metrics" aria-label="Resumo">
            <div className="metric primary">
              <div className="value">{BRL.format(t.credit)}</div>
              <div className="label">
                Crédito CBS 9,25% · foto de {br(latest.base_date)} {latest.official ? "(oficial)" : "(prévia)"}
              </div>
            </div>
            <div className="metric">
              <div className="value">{BRL.format(t.installment)}</div>
              <div className="label">Parcela mensal (12x)</div>
            </div>
            <div className="metric">
              <div className="value">{BRL.format(t.pjValue)}</div>
              <div className="label">Coberto por nota de PJ</div>
            </div>
            <div className="metric">
              <div className="value">{BRL.format(t.pfValue + t.impValue + t.noNfValue)}</div>
              <div className="label">Fora do crédito (PF, importado, sem NF)</div>
            </div>
          </section>

          <div className="table-wrap m-cards-wrap">
            <table className="m-cards">
              <thead>
                <tr>
                  <th>Foto</th>
                  <th>Data-base</th>
                  <th>Tirada em</th>
                  <th>Por</th>
                  <th className="num">Grupos</th>
                  <th className="num">Valor estoque</th>
                  <th className="num">PJ</th>
                  <th className="num">PF</th>
                  <th className="num">Sem NF</th>
                  <th className="num">Crédito</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {list.map((s) => (
                  <tr key={s.id}>
                    <td className="m-head">
                      Foto nº {s.id} {s.official ? <span className="chip">oficial</span> : <span className="chip warn">prévia</span>}
                    </td>
                    <td data-label="Data-base">{br(s.base_date)}</td>
                    <td data-label="Tirada em">{DT.format(new Date(s.taken_at))}</td>
                    <td data-label="Por">{s.taken_by_name || SOURCE[s.source] || s.source}</td>
                    <td className="num" data-label="Grupos">{INT.format(s.totals.groups)}</td>
                    <td className="num" data-label="Valor estoque">{BRL.format(s.totals.value)}</td>
                    <td className="num" data-label="Coberto PJ">{BRL.format(s.totals.pjValue)}</td>
                    <td className="num" data-label="Coberto PF">{BRL.format(s.totals.pfValue)}</td>
                    <td className="num" data-label="Sem NF">{BRL.format(s.totals.noNfValue)}</td>
                    <td className="num m-full" data-label="Crédito CBS"><b>{BRL.format(s.totals.credit)}</b></td>
                    <td className="m-end">
                      <a className="btn secondary" href={`/api/estoque/credito-cbs/${s.id}/excel`}>
                        <Icon name="excel" size={16} /> Excel
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
