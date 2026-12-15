// Ferramentas do Joca: as ÚNICAS portas de acesso a dados que a IA tem.
// Cada uma confere a permissão do usuário e limita às filiais dele, igual às telas do portal.
// Modo teste (modelo gratuito que pode guardar as conversas): nada de dado pessoal —
// sem nome/CPF/telefone de cliente e sem nome de vendedora; só números agregados e produto.
import { tool } from "ai";
import { z } from "zod";
import { canAccess } from "../core/auth";
import { visibleBranches } from "../core/access";
import { getReport } from "../sales/report";
import { getMonthSales, getStockSnapshot } from "../home/data";
import { fetchBalances, restrictBalances } from "../totvs/stock";
import { BRANCHES, branchName, MATRIX_BRANCH } from "../config/branches";
import { MODULES } from "../config/modules";

const TZ = "America/Sao_Paulo";
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: TZ });
const round = (n) => Math.round((Number(n) || 0) * 100) / 100;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

function top(list, n, map) {
  return [...list].sort((a, b) => b.net - a.net).slice(0, n).map(map);
}

// ajuda: como usar o portal (texto fixo, sem dados)
const HELP = {
  inicio: "Tela inicial: atalhos dos módulos no topo e cartões (widgets) com vendas do mês, estoque, aniversários e conversas sem retorno.",
  vendas: "Painel de Vendas (/vendas): escolha período, filial, coleção, família e vendedora. Exporta em PDF, Excel e Word. Abas: Notas, Metas, Operações, Relatórios.",
  estoque: "Estoque (/estoque): saldo por loja e matriz, consignação e condicional em aberto (com cliente e vendedora). A busca do topo da tela inicial procura referência, produto ou cliente.",
  cadastro: "Cadastro de Produtos (/cadastro): referências por coleção; classificações (linha, grupo, tipo, coleção, família) editadas uma a uma ou em massa; Importar famílias de planilha; Histórico com desfazer; Relatórios.",
  crm: "CRM Vendas (/crm): abre dentro do portal. Farol de clientes sem contato, carteira por vendedora, aniversariantes com botão de parabéns pelo WhatsApp.",
  senha: "Trocar a senha: Configurações → Minha senha. Esqueceu? Na tela de login, 'Esqueci minha senha' manda um pedido ao administrador/gestor. Lá também tem 'Sair de todos os dispositivos'.",
  usuarios: "Usuários (admin/gestor): Configurações → Usuários. Cria usuários, define módulos (Leitura/Gravação/Edição/Deleção), filiais, e redefine senha (gera senha temporária).",
};

export function buildTools(user) {
  const allowed = visibleBranches(user); // null = todas
  const allowedKey = allowed ? allowed.join(",") : "";
  const branchList = (allowed ? BRANCHES.filter((b) => allowed.includes(b.code)) : BRANCHES).map((b) => b.name);
  const sales = canAccess(user, "vendas");
  const stock = canAccess(user, "estoque");

  const tools = {
    ajuda_portal: tool({
      description: "Explica como usar o Portal MM: onde fica cada função e como fazer tarefas (vendas, estoque, cadastro, CRM, senha, usuários).",
      inputSchema: z.object({
        assunto: z.enum(["inicio", "vendas", "estoque", "cadastro", "crm", "senha", "usuarios"]).describe("Assunto da dúvida"),
      }),
      execute: async ({ assunto }) => {
        const mod = MODULES.find((m) => m.id === assunto);
        const temAcesso = !mod || canAccess(user, assunto);
        return { assunto, explicacao: HELP[assunto], usuarioTemAcesso: temAcesso };
      },
    }),
  };

  if (sales) {
    tools.vendas_do_mes = tool({
      description: "Vendas do mês atual até hoje: total líquido, peças, número de vendas, ticket médio, projeção do mês, comparação com o mês anterior e loja que mais vendeu. Já considera só as filiais do usuário.",
      inputSchema: z.object({}),
      execute: async () => {
        const d = await getMonthSales(allowedKey);
        if (d?.error) return { erro: "Não consegui consultar a TOTVS agora." };
        return {
          mes: d.month.label,
          ate_dia: d.month.today,
          liquido: round(d.net),
          pecas: d.quantity,
          vendas: d.count,
          ticket_medio: round(d.ticket),
          projecao_mes: round(d.projection),
          mes_anterior: d.prev ? { mes: d.prev.label, total: round(d.prev.total), mesmo_periodo: round(d.prev.samePeriod) } : null,
          variacao_vs_mesmo_periodo: d.vsSamePeriod == null ? null : round(d.vsSamePeriod * 100) + "%",
          loja_destaque: d.topBranch ? { loja: d.topBranch.name, liquido: round(d.topBranch.net) } : null,
          taxa_devolucao: round(d.returnRate * 100) + "%",
        };
      },
    });

    tools.vendas_periodo = tool({
      description: "Resumo de vendas de um período: totais, ranking por loja, por família e produtos (referência/cor/tamanho) mais vendidos. Datas no formato AAAA-MM-DD. Vendas entre empresas do grupo já ficam de fora.",
      inputSchema: z.object({
        inicio: z.string().describe("Data inicial AAAA-MM-DD"),
        fim: z.string().describe("Data final AAAA-MM-DD"),
        loja: z.string().optional().describe("Nome da loja para filtrar (opcional)"),
        colecao: z.string().optional().describe("Coleção, ex.: S26 (opcional)"),
      }),
      execute: async ({ inicio, fim, loja, colecao }) => {
        if (!ISO.test(inicio) || !ISO.test(fim) || inicio > fim) return { erro: "Datas inválidas. Use AAAA-MM-DD." };
        if (fim > today()) fim = today();
        const dias = (new Date(fim) - new Date(inicio)) / 86400000;
        if (dias > 370) return { erro: "Período máximo de 1 ano por consulta." };
        let branch = "";
        if (loja) {
          const b = BRANCHES.find((x) => x.name.toLowerCase() === String(loja).trim().toLowerCase());
          if (!b) return { erro: `Loja não encontrada. Lojas disponíveis: ${branchList.join(", ")}` };
          if (allowed && !allowed.includes(b.code)) return { erro: "Você não tem acesso a essa loja." };
          branch = String(b.code);
        }
        const r = await getReport({ start: inicio, end: fim, branch, collection: colecao || "", allowedBranches: allowed });
        return {
          periodo: { inicio, fim },
          totais: { liquido: round(r.totals.net), bruto: round(r.totals.gross), pecas: r.totals.quantity, vendas: r.totals.count },
          devolucoes: { liquido: round(r.returns.net), pecas: r.returns.quantity },
          por_loja: top(r.byBranch, 12, (x) => ({ loja: branchName(x.key), liquido: round(x.net), pecas: x.quantity })),
          por_familia: top(r.byFamily, 10, (x) => ({ familia: x.name || "Sem família", liquido: round(x.net), pecas: x.quantity })),
          produtos_mais_vendidos: top(r.byProduct, 10, (x) => ({
            referencia: x.reference, produto: x.name, cor: x.color, tamanho: x.size, pecas: x.quantity, liquido: round(x.net),
          })),
        };
      },
    });
  }

  if (stock) {
    tools.estoque_resumo = tool({
      description: "Retrato do estoque das lojas: total de peças, número de referências, peças por loja e peças em condicional.",
      inputSchema: z.object({}),
      execute: async () => {
        const s = await getStockSnapshot(allowedKey);
        if (s?.error) return { erro: "Não consegui consultar a TOTVS agora." };
        return {
          pecas: s.pieces,
          referencias: s.references,
          por_loja: s.branches.map((b) => ({ loja: b.name, pecas: b.stock })),
          pecas_em_condicional: s.conditionalPieces,
        };
      },
    });

    tools.estoque_produto = tool({
      description: "Saldo de estoque de uma referência ou produto (busca por código da referência ou parte do nome), por cor, tamanho e loja.",
      inputSchema: z.object({
        busca: z.string().min(2).describe("Código da referência (ex.: 12345) ou parte do nome do produto"),
        incluir_matriz: z.boolean().optional().describe("Também mostrar o saldo da Matriz"),
      }),
      execute: async ({ busca, incluir_matriz }) => {
        const q = String(busca).trim().toLowerCase();
        const lists = [restrictBalances(await fetchBalances("stores"), allowed)];
        if (incluir_matriz && (!allowed || allowed.includes(MATRIX_BRANCH))) {
          lists.push(restrictBalances(await fetchBalances("matrix"), allowed));
        }
        const rows = lists
          .flatMap((d) => d.products)
          .filter((p) => p.reference.toLowerCase() === q || p.reference.toLowerCase().startsWith(q) || p.name.toLowerCase().includes(q));
        if (!rows.length) return { encontrado: false, busca };
        return {
          encontrado: true,
          total_pecas: rows.reduce((s, p) => s + p.stock, 0),
          itens: rows.slice(0, 60).map((p) => ({
            referencia: p.reference,
            produto: p.name,
            cor: p.color,
            tamanho: p.size,
            pecas: p.stock,
            lojas: p.branches.map((b) => `${branchName(b.code)}: ${b.stock}`).join(", "),
          })),
          cortado: rows.length > 60 ? `mostrando 60 de ${rows.length} itens; refine a busca` : undefined,
        };
      },
    });
  }

  return { tools, branchList, sales, stock };
}
