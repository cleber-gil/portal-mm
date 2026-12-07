"use client";
import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

// Pilha das telas/ações visitadas dentro do portal (sessionStorage).
// Cada mudança de tela OU de filtro (query) vira uma entrada, para o Voltar desfazer a última ação.
// Mudanças seguidas na mesma tela em menos de 1,5 s (ex.: digitando numa busca) contam como uma só.
const KEY = "mm-nav-stack";
const read = () => {
  try { return JSON.parse(sessionStorage.getItem(KEY) || "[]"); } catch { return []; }
};
const write = (s) => {
  try { sessionStorage.setItem(KEY, JSON.stringify(s.slice(-40))); } catch {}
};
const pathOf = (url) => String(url).split("?")[0];
let voltando = false;   // a próxima navegação foi o próprio Voltar: só tira da pilha
let ultimaMarca = 0;

// registra cada tela/ação; fica na navegação, que aparece em todas as páginas (Home inclusive)
export function NavTracker() {
  const pathname = usePathname();
  const search = useSearchParams()?.toString() || "";
  useEffect(() => {
    if (!pathname) return;
    const here = pathname + (search ? `?${search}` : "");
    const stack = read();
    const last = stack[stack.length - 1];
    const agora = Date.now();
    if (voltando) {
      voltando = false;
      while (stack.length && stack[stack.length - 1] !== here) stack.pop();
      if (!stack.length) stack.push(here);
    } else if (last === here) {
      // recarregou a mesma tela
    } else if (stack.length > 1 && stack[stack.length - 2] === here) {
      stack.pop(); // voltou pelo navegador
    } else if (last && pathOf(last) === pathname && agora - ultimaMarca < 1500) {
      stack[stack.length - 1] = here; // digitação/filtro em sequência na mesma tela
    } else {
      stack.push(here);
    }
    ultimaMarca = agora;
    write(stack);
    window.dispatchEvent(new Event("mm-nav"));
  }, [pathname, search]);
  return null;
}

export default function BackButton() {
  const pathname = usePathname();
  const router = useRouter();
  const [temAnterior, setTemAnterior] = useState(false);
  useEffect(() => {
    const at = () => setTemAnterior(read().length > 1);
    at();
    window.addEventListener("mm-nav", at);
    return () => window.removeEventListener("mm-nav", at);
  }, []);
  // na tela inicial só aparece se houver para onde voltar
  if (!pathname || (pathname === "/" && !temAnterior)) return null;

  const goBack = () => {
    const stack = read();
    const prev = stack.length > 1 ? stack[stack.length - 2] : null;
    voltando = true;
    if (prev) router.push(prev);
    else { voltando = false; router.push(pathname.split("/").slice(0, -1).join("/") || "/"); }
  };

  return (
    <button type="button" className="back-btn" onClick={goBack} aria-label="Voltar" title="Voltar para a tela ou ação anterior">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M15 18l-6-6 6-6" />
      </svg>
      Voltar
    </button>
  );
}
