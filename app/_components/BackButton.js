"use client";
import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";

// Pilha das telas visitadas dentro do portal (sessionStorage), uma entrada por página.
// O document.referrer não muda na navegação interna do Next, por isso a pilha própria.
const KEY = "mm-nav-stack";
const read = () => {
  try { return JSON.parse(sessionStorage.getItem(KEY) || "[]"); } catch { return []; }
};
const write = (s) => {
  try { sessionStorage.setItem(KEY, JSON.stringify(s.slice(-30))); } catch {}
};
const pathOf = (url) => url.split("?")[0];

// registra cada tela visitada; fica na barra lateral, que aparece em todas as páginas (Home inclusive)
export function NavTracker() {
  const pathname = usePathname();
  useEffect(() => {
    if (!pathname) return;
    const here = pathname + window.location.search;
    const stack = read();
    const last = stack[stack.length - 1];
    if (last && pathOf(last) === pathname) stack[stack.length - 1] = here; // mesma tela (filtro mudou)
    else if (stack.length > 1 && pathOf(stack[stack.length - 2]) === pathname) { stack.pop(); stack[stack.length - 1] = here; } // voltou
    else stack.push(here);
    write(stack);
  }, [pathname]);
  return null;
}

export default function BackButton() {
  const pathname = usePathname();
  const router = useRouter();
  if (!pathname || pathname === "/") return null;

  const goBack = () => {
    const stack = read();
    const prev = stack.length > 1 ? stack[stack.length - 2] : null;
    if (prev) router.push(prev);
    else router.push(pathname.split("/").slice(0, -1).join("/") || "/");
  };

  return (
    <button type="button" className="back-btn" onClick={goBack}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M15 18l-6-6 6-6" />
      </svg>
      Voltar
    </button>
  );
}
