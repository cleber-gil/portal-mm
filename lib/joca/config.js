// Joca em teste: liga só no preview (ou com JOCA_ENABLED=1). Em produção fica desligado
// até decidirmos o modelo definitivo, mesmo que este código vá para o main.
export function jocaEnabled() {
  if (process.env.JOCA_ENABLED === "0") return false;
  if (process.env.JOCA_ENABLED === "1") return true;
  return process.env.VERCEL_ENV === "preview" || process.env.NODE_ENV !== "production";
}

// modelo trocável por variável de ambiente (ex.: anthropic/claude-haiku-4.5 quando for pago)
export const JOCA_MODEL = process.env.JOCA_MODEL || "nvidia/nemotron-3.5-lightning-free";
export const JOCA_DAILY_LIMIT = Number(process.env.JOCA_DAILY_LIMIT) || 40;
