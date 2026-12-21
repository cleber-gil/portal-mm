// Regras de hierarquia (funções puras, sem banco — testáveis isoladamente)
import { MODULES, PERM_IDS, FULL_PERMS } from "../config/modules";
import { BRANCHES } from "../config/branches";

export function isAdmin(u) {
  return u?.role === "admin";
}
export function isGestor(u) {
  return u?.role === "gestor";
}
export function canManageUsers(u) {
  return isAdmin(u) || isGestor(u);
}

// o ator pode ver/editar o usuário alvo?
export function canManageTarget(actor, target) {
  if (!actor || !target) return false;
  if (isAdmin(actor)) return true;
  if (isGestor(actor)) return target.role === "usuario" && target.manager_id === actor.id;
  return false;
}

// filiais que o usuário enxerga: null = todas
export function visibleBranches(u) {
  if (!u) return [];
  if (isAdmin(u) || u.all_branches) return null;
  return u.branches || [];
}

// limita o que o ator pode conceder ao que ele mesmo tem
export function sanitizeGrant(actor, wanted) {
  const out = { role: "usuario", modules: {}, allBranches: false, branches: [], managerId: null };

  // perfil e gestor responsável
  if (isAdmin(actor)) {
    out.role = ["admin", "gestor", "usuario"].includes(wanted.role) ? wanted.role : "usuario";
    out.managerId = out.role === "usuario" && wanted.managerId ? Number(wanted.managerId) : null;
  } else {
    out.role = "usuario";
    out.managerId = actor.id;
  }

  // módulos: cada permissão (L/G/E/D) liga sozinha; qualquer uma implica Leitura.
  // Gestor só concede as permissões que ele mesmo tem naquele módulo.
  for (const m of MODULES) {
    const want = wanted.modules?.[m.id];
    if (!want) continue;
    const own = isAdmin(actor) ? FULL_PERMS : actor.perms?.[m.id];
    if (!own) continue;
    const p = {};
    for (const id of PERM_IDS) p[id] = !!want[id] && !!own[id];
    if (p.create || p.edit || p.delete) p.read = !!own.read;
    if (p.read) out.modules[m.id] = p;
  }

  // filiais: gestor só concede filiais que ele vê
  const actorBranches = visibleBranches(actor); // null = todas
  const valid = new Set(BRANCHES.map((b) => b.code));
  if (wanted.allBranches && actorBranches === null) {
    out.allBranches = true;
  } else {
    const wantedList = (wanted.branches || []).map(Number).filter((c) => valid.has(c));
    out.branches = actorBranches === null ? wantedList : wantedList.filter((c) => actorBranches.includes(c));
  }

  if (out.role === "admin") {
    out.allBranches = true;
    out.branches = [];
    out.modules = Object.fromEntries(MODULES.map((m) => [m.id, { ...FULL_PERMS }]));
  }
  return out;
}

// CPF só com dígitos e 11 posições (a TOTVS às vezes manda sem os zeros à esquerda)
export function cpfDigits(v) {
  const d = String(v ?? "").replace(/\D/g, "");
  if (!d) return "";
  return d.length > 11 ? d.slice(-11) : d.padStart(11, "0");
}
