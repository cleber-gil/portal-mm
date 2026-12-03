// Registro dos módulos do Portal MM.
// internal: rota dentro do portal (protegida por permissão).
// external: atalho para um app que ainda não foi migrado (a permissão só controla a exibição do atalho).
export const MODULES = [
  {
    id: "cadastro",
    name: "Cadastro de Produtos",
    description: "Referências por coleção, classificações e famílias, gravando no TOTVS.",
    href: "/cadastro",
    type: "internal",
  },
  {
    id: "vendas",
    name: "Painel de Vendas",
    description: "Vendas por filial, cliente, produto e família, só das filiais liberadas.",
    href: "/vendas",
    type: "internal",
  },
  {
    id: "estoque",
    name: "Estoque",
    description: "Saldo por loja e matriz, consignação e condicional em aberto.",
    href: "/estoque",
    type: "internal",
  },
  {
    id: "crm",
    name: "CRM Vendas",
    description: "Farol de clientes sem contato, carteira por vendedora e WhatsApp.",
    href: "/crm/abrir",
    type: "external",
  },
];

// permissões por módulo (cada uma liga/desliga sozinha; qualquer uma implica Leitura)
export const PERMS = [
  { id: "read", name: "Leitura", short: "L", help: "Ver as telas e exportar" },
  { id: "create", name: "Gravação", short: "G", help: "Criar registros novos" },
  { id: "edit", name: "Edição", short: "E", help: "Alterar registros existentes" },
  { id: "delete", name: "Deleção", short: "D", help: "Excluir ou desfazer" },
];
export const PERM_IDS = PERMS.map((p) => p.id);
export const FULL_PERMS = Object.fromEntries(PERM_IDS.map((id) => [id, true]));

// "L G E ·" — resumo curto para listas
export function permsSummary(p) {
  if (!p) return "";
  return PERMS.map((x) => (p[x.id] ? x.short : "·")).join(" ");
}

export function moduleById(id) {
  return MODULES.find((m) => m.id === id) || null;
}
