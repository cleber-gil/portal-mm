// Vendedor de cada nota igual ao do relatório da TOTVS (COMR011 / Analytics).
// A nota fiscal só traz o CPF do vendedor (sellerCpf); vendedores sem CPF (ATACADO, PRONTA ENTREGA)
// e trocas entre pedido e nota faziam o "Por notas" divergir do relatório. Aqui cada nota é ligada ao
// vendedor do Analytics pela chave loja + cliente + data + operação.
import { totvsSearchAll } from "../totvs/client";

const fetchAll = (path, filter) => totvsSearchAll(path, filter, { errorPrefix: `request_failed ${path}` });
const day = (d) => String(d || "").slice(0, 10);
const keyOf = (loja, cli, data, op) => `${Number(loja)}|${cli}|${day(data)}|${Number(op)}`;

// { "loja|cli|data|op": Map(sellerCode -> valor) } e nomes dos vendedores
export async function fetchSellerIndex(start, end, branches) {
  const filter = { startMovementDate: start, endMovementDate: end, branchCodeList: branches };
  const [moves, sellers] = await Promise.all([
    fetchAll("/api/totvsmoda/analytics/v2/fiscal-movement/search", filter),
    fetchAll("/api/totvsmoda/analytics/v2/seller-fiscal-movement/search", filter).catch(() => []),
  ]);
  const index = {};
  for (const m of moves) {
    if (m.sellerCode == null || m.personCode == null) continue;
    const k = keyOf(m.branchCode, m.personCode, m.movementDate, m.operationCode);
    const byS = (index[k] ||= {});
    byS[m.sellerCode] = (byS[m.sellerCode] || 0) + Math.abs(Number(m.netValue) || 0);
  }
  const names = {};
  for (const s of sellers) {
    const code = s.code ?? s.sellerCode;
    if (code != null && s.name) names[String(code)] = String(s.name).trim();
  }
  return { index, names };
}

// vendedor de cada pedido de venda (pelo id único que vem na nota)
export async function fetchOrderSellers(orderIds, branches) {
  const ids = [...new Set(orderIds.map(Number).filter(Boolean))];
  const out = {};
  for (let i = 0; i < ids.length; i += 200) {
    const items = await totvsSearchAll(
      "/api/totvsmoda/sales-order/v2/orders/search",
      { orderIdList: ids.slice(i, i + 200), branchCodeList: branches },
      { pageSize: 500, errorPrefix: "request_failed pedidos de venda" }
    );
    for (const o of items) {
      if (o.orderId == null) continue;
      out[o.orderId] = { code: o.sellerCode != null ? String(o.sellerCode) : "", doc: String(o.sellerCpfCnpj || "").replace(/\D/g, "") };
    }
  }
  return out;
}

// 1º o vendedor do pedido (igual ao COMR011); sem pedido, nota sem CPF usa o cruzamento abaixo
export function applyOrderSellers(notes, orders, names, docNames) {
  let changed = 0;
  for (const n of notes) {
    const o = (n.ped || []).map((id) => orders[id]).find((x) => x && (x.doc || x.code));
    if (!o) continue;
    const doc = o.doc || `cod:${o.code}`;
    if (doc.startsWith("cod:") && !docNames[doc]) docNames[doc] = names[o.code] || `Vendedor ${o.code}`;
    n.fromOrder = true;
    if (doc !== n.vend) {
      n.vendNota = n.vend || "";
      n.vend = doc;
      changed += 1;
    }
  }
  return changed;
}

// troca n.vend pelo vendedor do relatório; devolve quantas notas mudaram
export function applySellerIndex(notes, { index, names }, docNames) {
  const pick = (n) => {
    const c = index[keyOf(n.loja, n.cli, n.emissao, n.op)];
    if (!c) return null;
    const ent = Object.entries(c);
    if (ent.length === 1) return ent[0][0];
    // mais de um vendedor na mesma chave: o de valor mais próximo da nota
    return ent.sort((a, b) => Math.abs(a[1] - n.valor) - Math.abs(b[1] - n.valor))[0][0];
  };
  // código do vendedor -> CPF, pela maioria das notas em que os dois aparecem juntos
  const votes = {};
  for (const n of notes) {
    n.tv = pick(n);
    if (n.tv && n.vend) ((votes[n.tv] ||= {})[n.vend] = (votes[n.tv][n.vend] || 0) + 1);
  }
  // um CPF para cada código (o par com mais notas primeiro): evita dois vendedores com o mesmo CPF
  const pairs = [];
  for (const [code, v] of Object.entries(votes)) for (const [cpf, c] of Object.entries(v)) pairs.push([code, cpf, c]);
  pairs.sort((a, b) => b[2] - a[2]);
  const cpfOf = {}, usedCpf = new Set();
  for (const [code, cpf] of pairs) {
    if (cpfOf[code] || usedCpf.has(cpf)) continue;
    cpfOf[code] = cpf;
    usedCpf.add(cpf);
  }
  let changed = 0;
  for (const n of notes) {
    // versão segura: só notas SEM CPF recebem o vendedor do cruzamento (ATACADO, PRONTA ENTREGA…);
    // nota com CPF fica com o vendedor gravado nela (o vínculo exato pelo pedido vem depois)
    if (!n.tv || n.vend || n.fromOrder) continue;
    const doc = cpfOf[n.tv] || `cod:${n.tv}`;
    if (doc.startsWith("cod:") && !docNames[doc]) docNames[doc] = names[n.tv] || `Vendedor ${n.tv}`;
    if (doc !== n.vend) {
      n.vendNota = n.vend || "";
      n.vend = doc;
      changed += 1;
    }
  }
  return changed;
}

// notas em que o vendedor gravado na nota (CPF) não é o vendedor do movimento da TOTVS (relatório COMR011)
export function sellerDivergences(notes, { index, names }) {
  const pick = (n) => {
    const c = index[keyOf(n.loja, n.cli, n.emissao, n.op)];
    if (!c) return null;
    const ent = Object.entries(c);
    return ent.length === 1 ? ent[0][0] : ent.sort((a, b) => Math.abs(a[1] - n.valor) - Math.abs(b[1] - n.valor))[0][0];
  };
  const votes = {};
  for (const n of notes) {
    n._tv = pick(n);
    if (n._tv && n.vendNota !== undefined ? n.vendNota : n.vend) {
      const d = n.vendNota !== undefined ? n.vendNota : n.vend;
      if (n._tv && d) ((votes[n._tv] ||= {})[d] = (votes[n._tv][d] || 0) + 1);
    }
  }
  const pairs = [];
  for (const [code, v] of Object.entries(votes)) for (const [cpf, c] of Object.entries(v)) pairs.push([code, cpf, c]);
  pairs.sort((a, b) => b[2] - a[2]);
  const cpfOf = {}, used = new Set();
  for (const [code, cpf] of pairs) { if (cpfOf[code] || used.has(cpf)) continue; cpfOf[code] = cpf; used.add(cpf); }
  const out = [];
  for (const n of notes) {
    const naNota = n.vendNota !== undefined ? n.vendNota : n.vend;
    if (!n._tv) continue;
    const doRelatorio = cpfOf[n._tv] || null;
    if (doRelatorio && doRelatorio === naNota) continue;
    out.push({ n, naNota, codRelatorio: n._tv, nomeRelatorio: names[n._tv] || `Vendedor ${n._tv}`, ambiguo: Object.keys(index[keyOf(n.loja, n.cli, n.emissao, n.op)]).length > 1 });
  }
  return out;
}
