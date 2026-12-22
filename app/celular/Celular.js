"use client";

import { useState } from "react";
import Link from "next/link";

const TELAS = [
  ["/", "Início"],
  ["/estoque", "Consulta Estoque"],
  ["/vendas", "Vendas"],
  ["/vendas/minhas", "Minhas vendas"],
  ["/crm", "CRM"],
  ["/cadastro", "Cadastro"],
];
const APARELHOS = [
  ["iPhone 12/13/14", 390, 844],
  ["iPhone SE", 375, 667],
  ["Android médio", 412, 915],
  ["iPhone Pro Max", 430, 932],
];

export default function Celular({ inicial }) {
  const [url, setUrl] = useState(inicial);
  const [ap, setAp] = useState(0);
  const [chave, setChave] = useState(0);
  const [, w, h] = APARELHOS[ap];
  return (
    <div style={{ minHeight: "100vh", background: "#eef0f2", padding: "16px 20px 40px", fontFamily: "inherit" }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", justifyContent: "center", marginBottom: 16 }}>
        <Link href="/" className="btn secondary">← Portal</Link>
        <select value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Tela">
          {TELAS.some(([u]) => u === url) ? null : <option value={url}>{url}</option>}
          {TELAS.map(([u, n]) => <option key={u} value={u}>{n}</option>)}
        </select>
        <select value={ap} onChange={(e) => setAp(Number(e.target.value))} aria-label="Aparelho">
          {APARELHOS.map(([n, a, b], i) => <option key={n} value={i}>{n} ({a}×{b})</option>)}
        </select>
        <button className="btn secondary" type="button" onClick={() => setChave((k) => k + 1)}>Recarregar</button>
      </div>
      <div style={{ display: "flex", justifyContent: "center" }}>
        <div style={{ padding: 12, borderRadius: 44, background: "#111", boxShadow: "0 30px 60px -20px rgba(0,0,0,.45)" }}>
          <iframe
            key={`${url}-${chave}-${ap}`}
            src={url}
            title="Prévia no celular"
            style={{ width: w, height: h, border: 0, borderRadius: 34, background: "#fff", display: "block" }}
          />
        </div>
      </div>
      <p className="small muted" style={{ textAlign: "center", marginTop: 12 }}>
        Você navega normalmente dentro do celular, com o seu login. Para ver como uma vendedora vê, entre com o usuário dela.
      </p>
    </div>
  );
}
