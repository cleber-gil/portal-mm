"use client";
import { usePathname, useRouter } from "next/navigation";

// volta para a tela anterior; se abriu direto pelo link, sobe um nível na URL
export default function BackButton() {
  const pathname = usePathname();
  const router = useRouter();
  if (!pathname || pathname === "/") return null;
  const up = pathname.split("/").slice(0, -1).join("/") || "/";
  return (
    <button
      type="button"
      className="back-btn"
      onClick={() => {
        // só usa o histórico se a tela anterior for do próprio portal (evita voltar pro login ou site externo)
        let sameSite = false;
        try { sameSite = !!document.referrer && new URL(document.referrer).origin === window.location.origin && !document.referrer.includes("/login"); } catch {}
        if (sameSite && window.history.length > 1) router.back(); else router.push(up);
      }}
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M15 18l-6-6 6-6" />
      </svg>
      Voltar
    </button>
  );
}
