"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import JocaAvatar from "./JocaAvatar";
import JocaChat from "./JocaChat";

// robozinho flutuante: aparece em todas as páginas logadas (menos na própria página do Joca)
export default function JocaFab({ firstName }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (pathname?.startsWith("/joca")) return null;

  return (
    <>
      {open ? (
        <div className="joca-panel" role="dialog" aria-label="Conversa com o Joca">
          <JocaChat
            firstName={firstName}
            onClose={() => setOpen(false)}
            onExpand={() => {
              setOpen(false);
              router.push("/joca");
            }}
          />
        </div>
      ) : null}
      <button
        type="button"
        className={`joca-fab${open ? " is-open" : ""}`}
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? "Fechar o Joca" : "Falar com o Joca"}
        aria-expanded={open}
        title="Joca"
      >
        <JocaAvatar size={44} />
        {!open ? <span className="joca-fab-label">Joca</span> : null}
      </button>
    </>
  );
}
