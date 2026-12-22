"use client";

import { useEffect } from "react";

// celular: com o teclado aberto, o iPhone sobe a barra de baixo (position: fixed) para o meio da tela.
// Marca <html class="kb-open"> enquanto um campo de texto está em foco para a barra sumir.
export default function KeyboardWatch() {
  useEffect(() => {
    if (!window.matchMedia("(pointer: coarse)").matches) return undefined;
    const isField = (el) =>
      el && (el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && !/^(checkbox|radio|button|submit|range|color|file)$/i.test(el.type)) || el.isContentEditable);
    const on = (e) => { if (isField(e.target)) document.documentElement.classList.add("kb-open"); };
    const off = () => setTimeout(() => { if (!isField(document.activeElement)) document.documentElement.classList.remove("kb-open"); }, 50);
    document.addEventListener("focusin", on);
    document.addEventListener("focusout", off);
    return () => {
      document.removeEventListener("focusin", on);
      document.removeEventListener("focusout", off);
      document.documentElement.classList.remove("kb-open");
    };
  }, []);
  return null;
}
