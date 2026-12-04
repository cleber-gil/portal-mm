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
      onClick={() => (window.history.length > 1 ? router.back() : router.push(up))}
      aria-label="Voltar"
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M15 18l-6-6 6-6" />
      </svg>
      Voltar
    </button>
  );
}
