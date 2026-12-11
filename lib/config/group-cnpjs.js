// CNPJs das empresas do grupo Martha Medeiros (lista definida pelo Cleber em 11/12/2026).
// Venda cujo cliente seja um destes CNPJs é transferência interna: não conta como venda
// em nenhum painel (Portal e CRM).
// Ficam FORA desta lista de propósito (contam como venda normal):
//   10.576.096/0001-94 ABC Confecções, 22.852.742/0001-88 Instituto Martha Medeiros,
//   14.848.897/0003-84 Gelio M. da Cunha Filho.
export const GROUP_CNPJS = new Set([
  "14848897000112", // MM Indústria de Vestuário
  "14848897000465", // MM Indústria – Espírito Santo
  "19426215000105", // Medeiros Vestuário – matriz
  "19426215000288", // Iguatemi
  "19426215000369", // Tangará
  "19426215000440", // Brasília
  "19426215000520", // Goiânia
  "19426215000601", // Noiva
  "19426215000792", // Curitiba
  "19426215000873", // GO Shopping
  "19426215000954", // (escrito à mão na lista)
]);

export function isGroupCnpj(doc) {
  return GROUP_CNPJS.has(String(doc || "").replace(/\D/g, ""));
}
