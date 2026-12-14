"use client";

// Widgets da tela inicial (parte interativa): recolher/mostrar, abas de aniversário e botão Parabéns
import { useEffect, useState } from "react";
import Link from "next/link";

const TONS = ["t1", "t2", "t3", "t4", "t5"];
const tom = (s) => TONS[[...String(s || "")].reduce((a, c) => a + c.charCodeAt(0), 0) % TONS.length];
const iniciais = (n) => String(n || "?").replace(/\(.*\)/, "").split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join("");
const primeiroNome = (n) => { const p = String(n || "").split(/\s+/)[0] || ""; return p.charAt(0) + p.slice(1).toLowerCase(); };
const INT = new Intl.NumberFormat("pt-BR");
// "5511958154434" -> "(11) 95815-4434"
const fone = (t) => { const d = String(t || "").replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, ""); return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : t; };
const nomeConversa = (c) => (/^\d+$/.test(String(c.nome || "")) ? fone(c.nome) : c.nome);
const iniciaisConversa = (c) => (/^\d+$/.test(String(c.nome || "")) ? "#" : iniciais(c.nome));

function waLink(tel, texto) {
  const d0 = String(tel || "").replace(/\D/g, "");
  if (!d0) return "";
  const d = d0.startsWith("55") ? d0 : "55" + d0;
  const t = texto ? encodeURIComponent(texto) : "";
  const celular = typeof navigator !== "undefined" && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  return celular ? `https://wa.me/${d}${t ? `?text=${t}` : ""}` : `https://web.whatsapp.com/send?phone=${d}${t ? `&text=${t}` : ""}`;
}

// mesmo texto da aba Aniversários do CRM
function textoParabens(c) {
  const trat = /\(([^)]+)\)$/.exec(c.nome), quem = trat ? trat[1] : primeiroNome(c.nome);
  const pergunta = c.peca ? ` E me conta: como ficou a peça que você levou (${c.peca.toLowerCase()})? Gostou, curtiu? 😊` : "";
  return `Olá, ${quem}! Hoje é um dia especial e não podia passar sem te desejar um feliz aniversário 🎉 Que seja um ano lindo!${pergunta} Com carinho, Martha Medeiros.`;
}

const Wa = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
    <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.3 14.2c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.3-.7a11 11 0 0 1-4.3-3.8c-.3-.4-1-1.4-1-2.7s.7-1.9.9-2.2c.3-.3.6-.3.8-.3h.6c.2 0 .4 0 .6.5l.8 2c.1.2.1.4 0 .6l-.4.6-.4.5c.2.3.6 1 1.3 1.6.9.8 1.7 1.1 2 1.2.2.1.4.1.5-.1l.8-.9c.2-.3.4-.2.6-.1l1.9.9c.3.1.4.2.5.3 0 .2 0 .8-.1 1.4Z" />
  </svg>
);

// ---------- seção recolhível (lembra a escolha no aparelho) ----------
export function WidgetsSection({ updated, children }) {
  const [aberto, setAberto] = useState(true);
  useEffect(() => {
    try { if (localStorage.getItem("pmm:widgets") === "0") setAberto(false); } catch {}
  }, []);
  const alternar = () => {
    setAberto((a) => {
      try { localStorage.setItem("pmm:widgets", a ? "0" : "1"); } catch {}
      return !a;
    });
  };
  return (
    <section className="nh-widgets" aria-labelledby="nh-wt">
      <div className="nh-wh">
        <h2 id="nh-wt">Widgets</h2>
        <button type="button" className="nh-toggle" aria-expanded={aberto} aria-controls="nh-grid" onClick={alternar} aria-label={aberto ? "Ocultar widgets" : "Mostrar widgets"}>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
        </button>
        {updated ? <span className="nh-sub">Atualizado às {updated}</span> : null}
      </div>
      <div id="nh-grid" className="nh-grid" hidden={!aberto}>{children}</div>
    </section>
  );
}

export function W({ title, badge, badgeTone = "", className = "", footer, children }) {
  return (
    <article className={`nh-w ${className}`}>
      <header>
        <h3>{title}</h3>
        {badge != null ? <span className={`nh-n ${badgeTone}`}>{badge}</span> : null}
      </header>
      {children}
      {footer ? <footer>{footer}</footer> : null}
    </article>
  );
}

// ---------- conversas sem retorno ----------
export function ConversasWidget({ data, dias, gestor }) {
  const itens = data?.itens || [];
  const total = data?.total || 0;
  if (!gestor) {
    // vendedora: aviso só quando tem cliente esperando além do prazo
    if (!total) {
      return (
        <article className="nh-w nh-ok">
          <span className="nh-okic" aria-hidden="true">✓</span>
          <span><b>Nenhum cliente esperando retorno</b><br /><span className="nh-mut">Ninguém sem resposta há mais de {dias} dias.</span></span>
        </article>
      );
    }
    return (
      <article className="nh-w nh-alerta" role="status">
        <div className="nh-alhd">
          <span className="nh-alic" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z" /><path d="M12 8v4M12 15.5v.01" /></svg>
          </span>
          <span>
            <b>{total === 1 ? "1 cliente esperando seu retorno" : `${total} clientes esperando seu retorno`}</b>
            <span className="nh-mut">Mandaram mensagem e estão sem resposta há mais de <b>{dias} dias</b>.</span>
          </span>
        </div>
        <ul className="nh-list">
          {itens.map((c) => (
            <li key={c.telefone}>
              <span className={`nh-av ${tom(c.nome)}`}>{iniciaisConversa(c)}</span>
              <span className="nh-meta"><b>{nomeConversa(c)}</b><span>{c.texto ? `“${c.texto}”` : " "}</span></span>
              <span className={`nh-pill ${c.dias >= dias * 1.5 ? "red" : "amb"}`}>{c.dias} d</span>
              <a className="nh-wa" href={waLink(c.telefone)} target="_blank" rel="noreferrer" aria-label={`Responder ${nomeConversa(c)} no WhatsApp`}><Wa /></a>
            </li>
          ))}
        </ul>
      </article>
    );
  }
  return (
    <W
      title="Conversas esperando resposta"
      badge={total}
      badgeTone={total ? "red" : "grn"}
      footer={<Link href="/crm">Abrir conversas no CRM →</Link>}
    >
      {!itens.length ? (
        <p className="nh-empty">Nenhuma conversa sem resposta há mais de {dias} dias.</p>
      ) : (
        <ul className="nh-list">
          {itens.slice(0, 6).map((c) => (
            <li key={`${c.telefone}-${c.vendedora}`}>
              <span className={`nh-av ${tom(c.nome)}`}>{iniciaisConversa(c)}</span>
              <span className="nh-meta"><b>{nomeConversa(c)}</b><span>{c.texto ? `“${c.texto}”` : ""}{c.vendedora ? ` · ${primeiroNome(c.vendedora)}` : ""}</span></span>
              <span className={`nh-pill ${c.dias >= dias * 1.5 ? "red" : "amb"}`}>{c.dias} d</span>
            </li>
          ))}
        </ul>
      )}
    </W>
  );
}

// ---------- aniversários ----------
export function AniversariosWidget({ data, gestor }) {
  const [aba, setAba] = useState("hoje");
  const [feito, setFeito] = useState({});
  const [erro, setErro] = useState("");
  const todos = data?.itens || [];
  const hoje = todos.filter((c) => c.em === 0);
  const lista = aba === "hoje" ? hoje : todos;
  const dm = (iso) => { const [, m, d] = String(iso).split("-"); return { d: Number(d), m: ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"][Number(m) - 1] }; };

  async function parabens(c) {
    setFeito((f) => ({ ...f, [c.codigo]: "enviando" }));
    setErro("");
    try {
      const r = await fetch("/api/crm/parabens", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ codigo: c.codigo }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.erro || "Falha ao registrar");
      setFeito((f) => ({ ...f, [c.codigo]: j.parabensEm || true }));
    } catch (e) {
      setFeito((f) => ({ ...f, [c.codigo]: undefined }));
      setErro(`Não registrei o parabéns de ${primeiroNome(c.nome)}: ${e.message}`);
    }
  }

  return (
    <W
      title="🎂 Aniversários"
      badge={`${hoje.length} hoje`}
      badgeTone="pink"
      footer={<Link href="/crm">{data?.mes ? `Ver os ${INT.format(data.mes)} do mês no CRM →` : "Abrir aniversários no CRM →"}</Link>}
    >
      <div className="nh-seg" role="tablist" aria-label="Período">
        <button type="button" role="tab" aria-selected={aba === "hoje"} className={aba === "hoje" ? "on" : ""} onClick={() => setAba("hoje")}>Hoje</button>
        <button type="button" role="tab" aria-selected={aba === "semana"} className={aba === "semana" ? "on" : ""} onClick={() => setAba("semana")}>Próximos 7 dias · {todos.length}</button>
      </div>
      {!lista.length ? (
        <p className="nh-empty">{aba === "hoje" ? "Ninguém faz aniversário hoje." : "Nenhum aniversário nos próximos 7 dias."}</p>
      ) : (
        <ul className="nh-list nh-scroll">
          {lista.map((c) => {
            const f = feito[c.codigo] ?? c.parabensEm;
            const wa = waLink(c.telefone, textoParabens(c));
            const { d, m } = dm(c.data);
            return (
              <li key={c.codigo}>
                <span className="nh-bd"><b>{d}</b><small>{m}</small></span>
                <span className="nh-meta">
                  <b>{c.nome}</b>
                  <span>
                    {c.peca ? `Última peça: ${c.peca.toLowerCase()}` : "Sem peça registrada"}
                    {gestor ? ` · ${c.vendedora ? primeiroNome(c.vendedora) : "sem vendedora"}` : ""}
                  </span>
                </span>
                {f && f !== "enviando" ? (
                  <span className="nh-done">✓ Enviado</span>
                ) : c.em > 0 ? (
                  <span className="nh-pill">{c.em === 1 ? "amanhã" : `em ${c.em} d`}</span>
                ) : wa ? (
                  <a className="nh-parab" href={wa} target="_blank" rel="noreferrer" aria-busy={f === "enviando"} onClick={() => parabens(c)}>Parabéns</a>
                ) : (
                  <span className="nh-mut small">sem telefone</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {erro ? <p className="nh-err" role="alert">{erro}</p> : null}
    </W>
  );
}

// ---------- WhatsApp das vendedoras (gestor) ----------
export function NumerosWidget({ numeros }) {
  const off = numeros.filter((n) => !n.conectado);
  return (
    <W
      title="WhatsApp das vendedoras"
      badge={off.length ? `${off.length} desconectado${off.length > 1 ? "s" : ""}` : "todos on-line"}
      badgeTone={off.length ? "red" : "grn"}
      footer={<Link href="/crm">Gerenciar números no CRM →</Link>}
    >
      {!numeros.length ? (
        <p className="nh-empty">Nenhum número conectado ao CRM ainda.</p>
      ) : (
        <ul className="nh-list nh-scroll">
          {numeros.map((n) => (
            <li key={n.numero}>
              <span className={`nh-dot ${n.conectado ? "on" : "off"}`} aria-label={n.conectado ? "Conectado" : "Desconectado"} />
              <span className="nh-meta">
                <b>{n.vendedora || n.nome || n.numero}</b>
                <span>{n.conectado ? `${INT.format(n.conversas30 || 0)} conversas em 30 dias` : "Desconectado · reconectar pelo QR Code no CRM"}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </W>
  );
}

// ---------- farol de clientes (gestor) ----------
export function FarolWidget({ farol }) {
  const f = farol.faixas || {};
  // mesmo rótulo do CRM ("sem contato há 6 meses+")
  const tempo = (v) => {
    const d = Number(v);
    if (!Number.isFinite(d)) return "—";
    if (d < 31) return `${d} dias`;
    if (d < 365) { const m = Math.floor(d / 30); return m === 1 ? "1 mês" : `${m} meses`; }
    const a = +(d / 365).toFixed(1);
    return `${String(a).replace(".", ",")} ${a === 1 ? "ano" : "anos"}`;
  };
  const meses = (d) => `${tempo(d)}+`;
  return (
    <W title="Clientes sem contato" footer={<Link href="/crm">Abrir carteira no CRM →</Link>}>
      <div className="nh-farol">
        <Link href="/crm" className="t3"><b>{INT.format(farol.verde || 0)}</b><span>{meses(f.verde)}</span></Link>
        <Link href="/crm" className="t1"><b>{INT.format(farol.amarelo || 0)}</b><span>{meses(f.amarelo)}</span></Link>
        <Link href="/crm" className="t5"><b>{INT.format(farol.vermelho || 0)}</b><span>{meses(f.vermelho)}</span></Link>
      </div>
      <div className="nh-kv">
        <div><span>Nunca compraram</span><b>{INT.format(farol.nunca || 0)}</b></div>
        <div><span>Sem vendedora</span><b>{INT.format(farol.semVendedora || 0)}</b></div>
      </div>
    </W>
  );
}
