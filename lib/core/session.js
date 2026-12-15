import { SignJWT, jwtVerify } from "jose";

// usado também no middleware (edge): só jose, sem banco
export const SESSION_COOKIE = "mm_session";
export const SESSION_HOURS = 12;

function key() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("SESSION_SECRET ausente ou curto (mín. 32 caracteres).");
  return new TextEncoder().encode(secret);
}

// sv = versão da sessão do usuário; quando muda no banco (troca de senha, "sair de todos"),
// todos os cookies antigos deixam de valer
export async function signSession(userId, sessionVersion = 0) {
  return new SignJWT({ uid: userId, sv: sessionVersion })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_HOURS}h`)
    .sign(key());
}

// só confere a assinatura (middleware/edge); a versão é conferida no banco em currentUser()
export async function verifySession(token) {
  return (await readSession(token))?.uid ?? null;
}

export async function readSession(token) {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ["HS256"] });
    if (typeof payload.uid !== "number") return null;
    return { uid: payload.uid, sv: typeof payload.sv === "number" ? payload.sv : 0 };
  } catch {
    return null;
  }
}
