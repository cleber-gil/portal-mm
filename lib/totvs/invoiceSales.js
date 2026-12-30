// Vendas pelas notas fiscais (Fiscal V2), no mesmo critério do app antigo relatorio-vendas:
//   venda     = notas de SAÍDA com as operações de venda configuradas
//   devolução = notas de ENTRADA com as operações de devolução configuradas
//   líquido   = vendas − devoluções (devolução conta na data de entrada da nota)
// Só notas Normais/Emitidas. Vendedora = documento gravado em sellerCpf.
import { totvsCall, totvsSearch } from "./client";
import { ALL_BRANCH_CODES, branchName } from "../config/branches";
import { getOrRefresh } from "../core/cache";

const PAGE_SIZE = 100;
const CONCURRENCY = 4;
const WINDOW_DAYS = 170; // a API aceita no máximo 6 meses por consulta

const r2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const digits = (s) => String(s || "").replace(/\D/g, "");
const iso = (d) => d.toISOString().slice(0, 10);

function windows(start, end) {
  const out = [];
  let a = new Date(`${start}T12:00:00Z`);
  const z = new Date(`${end}T12:00:00Z`);
  while (a <= z) {
    const b = new Date(Math.min(z.getTime(), a.getTime() + WINDOW_DAYS * 864e5));
    out.push([iso(a), iso(b)]);
    a = new Date(b.getTime() + 864e5);
  }
  return out;
}

async function runLimited(tasks, limit) {
  const results = new Array(tasks.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, tasks.length) }, async () => {
      while (next < tasks.length) {
        const i = next++;
        results[i] = await tasks[i]();
      }
    })
  );
  return results;
}

// a TOTVS às vezes responde 400/5xx com "OutOfMemoryException" quando está sobrecarregada:
// espera um pouco e tenta de novo (até 3 vezes) antes de desistir
async function invoicePage(args) {
  for (let tentativa = 0; ; tentativa++) {
    try {
      return await invoicePageOnce(args);
    } catch (e) {
      const transitorio = /OutOfMemory|HTTP 5\d\d|HTTP 429|timeout|ECONNRESET|fetch failed/i.test(String(e.message || e));
      if (!transitorio || tentativa >= 2) throw e;
      await new Promise((r) => setTimeout(r, 1500 * (tentativa + 1)));
    }
  }
}

async function invoicePageOnce({ branches, start, end, input, ops, page }) {
  const r = await totvsCall("POST", "/api/totvsmoda/fiscal/v2/invoices/search", {
    filter: {
      branchCodeList: branches,
      operationType: input ? "Input" : "Output",
      invoiceStatusList: ["Normal", "Issued"],
      startIssueDate: `${start}T00:00:00`,
      endIssueDate: `${end}T23:59:59`,
      operationCodeList: ops,
    },
    expand: "person,items,payments",
    page,
    pageSize: PAGE_SIZE,
  });
  if (r.status === 403) throw new Error("usuário de integração sem permissão no módulo Fiscal da TOTVS (403)");
  if (!r.ok) throw new Error(`notas fiscais: HTTP ${r.status} ${r.text.slice(0, 200)}`);
  return r.json ?? {};
}

function productNet(n) {
  const items = n.items || [];
  if (items.length) return r2(items.reduce((s, i) => s + (Number(i.netValue) || 0), 0));
  return r2((Number(n.totalValue) || 0) - (Number(n.shippingValue) || 0) - (Number(n.insuranceValue) || 0) - (Number(n.additionalValue) || 0));
}

// nota reduzida aos campos usados no painel (mantém o cache pequeno)
function compact(n, input) {
  return {
    t: input ? "d" : "v",
    loja: Number(n.branchCode),
    nota: n.invoiceCode,
    serie: n.serialCode ?? "",
    emissao: String(n.issueDate || "").slice(0, 10),
    op: n.operationCode,
    opNome: n.operatioName || n.operationName || "",
    cli: n.personCode ?? null,
    cliNome: n.person?.personName || n.personName || "(sem cliente)",
    cliDoc: n.person?.personCpfCnpj || "",
    cidade: n.person?.city || "",
    uf: n.person?.stateAbbreviation || "",
    // valor da venda = produtos (líquido dos itens), sem frete/seguro/despesas — igual ao movimento da TOTVS (COMR011)
    valor: productNet(n),
    total: r2(n.totalValue),
    frete: r2(n.shippingValue || 0),
    qtd: Number(n.quantity || 0),
    vend: n.sellerCpf ? String(n.sellerCpf) : "",
    pags: (n.payments || []).map((p) => ({
      tipo: p.documentType != null ? String(p.documentType) : String(p.documentTypeCode ?? ""),
      portador: p.bearerName || "",
      bandeira: p.cardInformation?.cardFlag || "",
      valor: r2(p.paymentValue),
    })),
    itens: (n.items || []).map((i) => ({
      ref: i.code,
      nome: i.name,
      // SKUs do item (código do produto, quantidade, valor unitário líquido) — usados pelo Analítico
      prods: (i.products || []).map((p) => ({ c: p.productCode ?? null, n: p.productName ?? null, q: Number(p.quantity || 0), u: Number(p.unitNetValue || 0) })),
      qtd: Number(i.quantity || 0),
      bruto: i.grossValue != null ? r2(i.grossValue) : undefined,
      liq: r2(i.netValue),
    })),
  };
}

// todas as notas de venda e devolução do período, de todas as filiais pedidas
export async function fetchInvoiceSales({ start, end, branches, opsVenda, opsDevolucao }) {
  const tasks = [];
  for (const [a, b] of windows(start, end)) {
    tasks.push({ branches, start: a, end: b, input: false, ops: opsVenda });
    if (opsDevolucao.length) tasks.push({ branches, start: a, end: b, input: true, ops: opsDevolucao });
  }
  const firsts = await runLimited(tasks.map((t) => () => invoicePage({ ...t, page: 1 })), CONCURRENCY);
  const extra = tasks.flatMap((t, i) =>
    Array.from({ length: Math.max(0, (Number(firsts[i].totalPages) || 1) - 1) }, (_, k) => ({ t, page: k + 2 }))
  );
  const rest = await runLimited(extra.map(({ t, page }) => () => invoicePage({ ...t, page }).then((r) => ({ t, r }))), CONCURRENCY);

  const seen = new Set();
  const notes = [];
  const add = (input, items) => {
    for (const n of items ?? []) {
      const c = compact(n, input);
      const k = `${c.t}|${c.loja}|${c.serie}|${c.nota}`;
      if (seen.has(k)) continue;
      seen.add(k);
      notes.push(c);
    }
  };
  firsts.forEach((r, i) => add(tasks[i].input, r.items));
  rest.forEach(({ t, r }) => add(t.input, r.items));
  return notes;
}

// ---------- nomes ----------
// rótulos especiais (começo do nome no TOTVS -> rótulo), como no app antigo
const RENAME = [["thamiris de barros", "Ecommerce"]];
const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const label = (name) => (RENAME.find(([from]) => norm(name).startsWith(from)) || [, name])[1];

async function searchPeople(path, filterKey, list, docField) {
  const found = {};
  for (let i = 0; i < list.length; i += 50) {
    const batch = list.slice(i, i + 50);
    for (let page = 1; page < 50; page++) {
      let d;
      try {
        d = await totvsSearch(path, { filter: { [filterKey]: batch }, page, pageSize: 100 });
      } catch {
        break; // sem permissão / filtro inválido: segue sem esses nomes
      }
      for (const p of d.items || []) {
        const doc = digits(p[docField]);
        if (doc) found[doc] = p.name || p.fantasyName || p.personName;
      }
      if (!d.hasNext) break;
    }
  }
  return found;
}

// documentos gravados em sellerCpf -> nome (CPF com 11 dígitos, com zeros à esquerda, ou CNPJ)
export async function fetchSellerNames(docs) {
  const cpfs = new Set();
  const cnpjs = new Set();
  for (const d of docs) {
    const n = digits(d);
    if (!n) continue;
    if (n.length <= 11) cpfs.add(n.padStart(11, "0"));
    else {
      cnpjs.add(n);
      cpfs.add(n.slice(-11));
    }
  }
  const pf = cpfs.size ? await searchPeople("/api/totvsmoda/person/v2/individuals/search", "cpfList", [...cpfs], "cpf") : {};
  const pj = cnpjs.size ? await searchPeople("/api/totvsmoda/person/v2/legal-entities/search", "cnpjList", [...cnpjs], "cnpj") : {};
  const names = {};
  for (const d of docs) {
    const n = digits(d);
    const name = pj[n] || pf[n.padStart(11, "0")] || pf[n.slice(-11)] || null;
    if (name) names[d] = label(String(name).trim());
  }
  return names;
}

// filiais cadastradas no TOTVS (inclui as que o portal ainda não lista); cai na lista do portal se falhar
export async function fetchBranches() {
  return getOrRefresh("totvs:branches:v2", 24 * 3600 * 1000, async () => {
    const list = [];
    try {
      for (let page = 1; page < 20; page++) {
        const r = await totvsCall("GET", `/api/totvsmoda/person/v2/branchesList?Page=${page}&PageSize=100`);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        for (const b of r.json?.items || []) {
          list.push({
            code: Number(b.code),
            name: b.fantasyName || b.description || b.personName || `Empresa ${b.code}`,
            doc: digits(b.cnpj ?? b.cpfCnpj ?? b.document ?? b.personCpfCnpj ?? ""),
          });
        }
        if (!r.json?.hasNext) break;
      }
    } catch {
      // sem permissão no cadastro de empresas
    }
    const codes = new Set(list.map((b) => b.code));
    for (const c of ALL_BRANCH_CODES) if (!codes.has(c)) list.push({ code: c, name: branchName(c) });
    return { branches: list.sort((a, b) => a.code - b.code) };
  });
}
