"use client";

import { useEffect, useRef, useState } from "react";
import { useChat, Chat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import JocaAvatar from "./JocaAvatar";
import Markdown from "./Markdown";

// uma conversa só, compartilhada entre o balão e a página /joca (sobrevive à troca de página)
let shared = null;
function getChat() {
  if (!shared) shared = new Chat({ transport: new DefaultChatTransport({ api: "/api/joca" }) });
  return shared;
}

const TOOL_LABEL = {
  vendas_do_mes: "Olhando as vendas do mês…",
  vendas_periodo: "Consultando as vendas do período…",
  estoque_resumo: "Contando o estoque…",
  estoque_produto: "Procurando no estoque…",
  ajuda_portal: "Abrindo o manual do portal…",
};

const SUGESTOES = [
  "Como estão as vendas deste mês?",
  "Qual loja mais vendeu no mês passado?",
  "Quanto tenho em estoque por loja?",
  "Como faço para trocar minha senha?",
];

function errorText(err) {
  if (!err) return "";
  try {
    const j = JSON.parse(err.message);
    if (j?.error) return j.error;
  } catch {}
  return err.message && err.message.length < 200 ? err.message : "Ops, o Joca tropeçou. Tente de novo.";
}

export default function JocaChat({ firstName, full = false, onExpand, onClose }) {
  const { messages, sendMessage, status, error, stop, setMessages, clearError } = useChat({ chat: getChat() });
  const [input, setInput] = useState("");
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const busy = status === "submitted" || status === "streaming";

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, status]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  function send(text) {
    const t = String(text || "").trim();
    if (!t || busy) return;
    if (error) clearError();
    sendMessage({ text: t });
    setInput("");
  }

  const lastAssistant = [...messages].reverse().find((m) => m.role === "assistant");
  const thinking = busy && (!lastAssistant || messages[messages.length - 1]?.role === "user");

  return (
    <div className={`joca-chat${full ? " is-full" : ""}`}>
      <header className="joca-head">
        <JocaAvatar size={38} mood={busy ? "pensando" : "ok"} />
        <div className="joca-title">
          <b>Joca</b>
          <span className="joca-sub">{busy ? "pensando…" : "seu assistente do portal · teste"}</span>
        </div>
        <div className="joca-actions">
          {messages.length ? (
            <button type="button" className="joca-icon-btn" onClick={() => { stop(); setMessages([]); clearError(); }} title="Nova conversa" aria-label="Nova conversa">
              ↺
            </button>
          ) : null}
          {onExpand ? (
            <button type="button" className="joca-icon-btn" onClick={onExpand} title="Abrir em tela cheia" aria-label="Abrir em tela cheia">
              ⤢
            </button>
          ) : null}
          {onClose ? (
            <button type="button" className="joca-icon-btn" onClick={onClose} title="Fechar" aria-label="Fechar o Joca">
              ✕
            </button>
          ) : null}
        </div>
      </header>

      <div className="joca-list" ref={listRef} aria-live="polite">
        {!messages.length ? (
          <div className="joca-welcome">
            <JocaAvatar size={72} />
            <p>
              Oi{firstName ? `, ${firstName}` : ""}! Eu sou o <b>Joca</b>. Posso olhar vendas e estoque das suas lojas e te
              explicar como usar o portal.
            </p>
            <div className="joca-chips">
              {SUGESTOES.map((s) => (
                <button key={s} type="button" className="joca-chip" onClick={() => send(s)}>
                  {s}
                </button>
              ))}
            </div>
            <p className="joca-note">Versão de teste: ainda sem dados de clientes e sem executar ações.</p>
          </div>
        ) : null}

        {messages.map((m) => (
          <div key={m.id} className={`joca-msg ${m.role === "user" ? "from-user" : "from-joca"}`}>
            {m.parts.map((p, i) => {
              if (p.type === "text") {
                return m.role === "user" ? (
                  <p key={i} className="joca-bubble">{p.text}</p>
                ) : p.text.trim() ? (
                  <div key={i} className="joca-bubble"><Markdown text={p.text} /></div>
                ) : null;
              }
              if (p.type?.startsWith("tool-")) {
                const name = p.type.slice(5);
                const done = p.state === "output-available" || p.state === "output-error";
                if (done) return null;
                return (
                  <p key={i} className="joca-tool">
                    <span className="joca-dot" /> {TOOL_LABEL[name] || "Consultando…"}
                  </p>
                );
              }
              return null;
            })}
          </div>
        ))}

        {thinking ? (
          <div className="joca-msg from-joca">
            <p className="joca-tool"><span className="joca-dot" /> Pensando…</p>
          </div>
        ) : null}

        {error ? <div className="alert error joca-error" role="alert">{errorText(error)}</div> : null}
      </div>

      <form
        className="joca-input"
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
      >
        <textarea
          ref={inputRef}
          value={input}
          rows={1}
          maxLength={2000}
          placeholder="Pergunte ao Joca…"
          aria-label="Mensagem para o Joca"
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send(input);
            }
          }}
        />
        {busy ? (
          <button type="button" className="btn secondary" onClick={() => stop()}>
            Parar
          </button>
        ) : (
          <button type="submit" className="btn" disabled={!input.trim()}>
            Enviar
          </button>
        )}
      </form>
    </div>
  );
}
