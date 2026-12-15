import Link from "next/link";
import { Suspense } from "react";
import { Icon } from "./_components/icons";
import { RailNav, TopNav } from "./_components/Shell";
import { WidgetsSection, W, ConversasWidget, AniversariosWidget, NumerosWidget, FarolWidget } from "./_components/HomeWidgets";
import { requireUser, canAccess } from "@/lib/core/auth";
import JocaFab from "./_components/joca/JocaFab";
import { jocaEnabled } from "@/lib/joca/config";
import { visibleBranches } from "@/lib/core/access";
import { MODULES } from "@/lib/config/modules";
import { getMonthSales, getStockSnapshot } from "@/lib/home/data";
import { getCrmPainel } from "@/lib/crm/painel";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const BRL_C = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", notation: "compact", maximumFractionDigits: 1 });
const INT = new Intl.NumberFormat("pt-BR");
const PCT = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });
const TZ = "America/Sao_Paulo";

function greeting() {
  const h = Number(new Date().toLocaleString("en-US", { hour: "numeric", hour12: false, timeZone: TZ }));
  if (h < 12) return "Bom dia";
  if (h < 18) return "Boa tarde";
  return "Boa noite";
}

// atalhos (no lugar dos favoritos): módulos liberados, na ordem de uso
const ORDEM = ["crm", "vendas", "estoque", "cadastro"];
const CURTO = { crm: "CRM Vendas", cadastro: "Cadastro", vendas: "Vendas", estoque: "Estoque" };
const TOM = { crm: "t4", vendas: "t2", estoque: "t3", cadastro: "t1", config: "t6" };

// ---------- widgets do CRM (uma chamada ao CRM por abertura, dividida em dois blocos) ----------
const crmFalhou = (d) => d.error ? <W title="CRM"><p className="nh-empty">Não foi possível ler o CRM agora. Tente de novo em instantes.</p></W> : null;

async function CrmBadge({ user }) {
  const d = await getCrmPainel(user);
  const n = d?.semRetorno?.total || 0;
  return n ? <em className="nh-badge" aria-label={`${n} clientes sem resposta`}>{n > 99 ? "99+" : n}</em> : null;
}

async function CrmTop({ user, gestor }) {
  const d = await getCrmPainel(user);
  if (d.semCpf) {
    return <W title="CRM"><p className="nh-empty">Seu usuário ainda não tem CPF de vendedora vinculado. Peça ao seu gestor para preencher em Usuários.</p></W>;
  }
  if (d.error) return crmFalhou(d);
  return (
    <>
      <ConversasWidget data={d.semRetorno} dias={d.dias} gestor={gestor} />
      <AniversariosWidget data={d.aniversarios} gestor={gestor} />
    </>
  );
}

async function CrmBottom({ user }) {
  const d = await getCrmPainel(user);
  if (d.error || d.semCpf || !d.numeros) return null;
  return (
    <>
      <NumerosWidget numeros={d.numeros} />
      {d.farol ? <FarolWidget farol={d.farol} /> : null}
    </>
  );
}

// ---------- vendas e estoque (resumo leve; o detalhe fica nos painéis) ----------
async function VendasWidget({ k }) {
  const m = await getMonthSales(k);
  if (m.error) return <W title="Vendas do mês"><p className="nh-empty">Não foi possível ler a TOTVS agora.</p></W>;
  const q = `start=${m.month.start}&end=${m.month.end}`;
  const max = Math.max(...m.days.map((d) => d.net), 1);
  const vs = m.vsSamePeriod;
  return (
    <W
      title={`Vendas de ${m.month.label}`}
      badge={vs != null ? `${vs >= 0 ? "▲" : "▼"} ${PCT.format(Math.abs(vs))}` : null}
      badgeTone={vs != null ? (vs >= 0 ? "grn" : "red") : ""}
      footer={<Link href={`/vendas?${q}`}>Painel de vendas →</Link>}
    >
      <Link href={`/vendas?${q}`} className="nh-big">{BRL.format(m.net)}</Link>
      {m.ofPrev != null ? (
        <>
          <div className="nh-bar" aria-hidden="true"><i style={{ width: `${Math.min(100, m.ofPrev * 100)}%` }} /></div>
          <span className="nh-mut small">{PCT.format(m.ofPrev)} de {m.prev.label} · projeção {BRL_C.format(m.projection)}</span>
        </>
      ) : (
        <span className="nh-mut small">Projeção do mês {BRL_C.format(m.projection)}</span>
      )}
      <div className="nh-spark" aria-hidden="true">
        {m.days.slice(0, m.month.today).map((d) => (
          <i key={d.day} className={d.day === m.month.today ? "t" : ""} style={{ height: `${Math.max(4, (Math.max(d.net, 0) / max) * 100)}%` }} />
        ))}
      </div>
    </W>
  );
}

async function EstoqueWidget({ k }) {
  const s = await getStockSnapshot(k);
  if (s.error) return <W title="Estoque nas lojas"><p className="nh-empty">Não foi possível ler a TOTVS agora.</p></W>;
  const v = (x) => (x == null ? "—" : INT.format(x));
  return (
    <W title="Estoque nas lojas" footer={<Link href="/estoque">Consulta de estoque →</Link>}>
      <div className="nh-kv">
        <Link href="/estoque?aba=lojas"><span>Peças em loja</span><b>{v(s.pieces)}</b></Link>
        <Link href="/estoque?aba=lojas"><span>Referências</span><b>{v(s.references)}</b></Link>
        <Link href="/estoque?aba=condicional"><span>Em condicional</span><b>{v(s.conditionalPieces)}</b></Link>
        <Link href="/estoque?aba=condicional"><span>Clientes c/ condicional</span><b>{v(s.conditionalClients)}</b></Link>
      </div>
    </W>
  );
}

const Skel = ({ n = 1 }) => Array.from({ length: n }, (_, i) => <div key={i} className="nh-w nh-skel"><div className="skeleton" /></div>);

export default async function Home({ searchParams }) {
  const user = await requireUser();
  const allowed = MODULES.filter((m) => user.modules[m.id]).sort((a, b) => ORDEM.indexOf(a.id) - ORDEM.indexOf(b.id));
  const vis = visibleBranches(user);
  const k = vis ? vis.join(",") : "";
  const sales = canAccess(user, "vendas");
  const stock = canAccess(user, "estoque");
  const crm = canAccess(user, "crm");
  const manager = user.role === "admin" || user.role === "gestor";
  const denied = searchParams?.negado;
  const today = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: TZ });
  const updated = new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
  const tiles = [
    ...allowed.map((m) => ({ id: m.id, href: m.href, label: CURTO[m.id] || m.name, icon: m.id })),
    manager
      ? { id: "config", href: "/configuracoes/usuarios", label: user.role === "admin" ? "Usuários" : "Equipe", icon: "usuarios" }
      : { id: "config", href: "/configuracoes/senha", label: "Minha senha", icon: "config" },
  ];
  const nada = !crm && !sales && !stock;

  return (
    <div className="dash-page nh-page">
      <a href="#conteudo" className="skip-link">Pular para o conteúdo</a>
      <RailNav user={user} className="home-rail" />
      <div className="dash-frame">
        <TopNav user={user} />
        <main id="conteudo" tabIndex={-1} className="nh-wrap">
          <p className="nh-hello">
            {greeting()}, <b>{user.name.split(" ")[0]}</b>. <span className="nh-date">{today}</span>
          </p>

          {stock ? (
            <form action="/estoque" className="nh-search" role="search">
              <Icon name="busca" size={18} />
              <input name="busca" placeholder="Buscar referência, produto ou cliente no estoque…" aria-label="Buscar no estoque" autoComplete="off" enterKeyHint="search" />
            </form>
          ) : null}

          {denied ? (
            <div className="alert error nh-denied"><Icon name="erro" size={16} /> Você não tem acesso a esse módulo.</div>
          ) : null}

          {manager && user.pendingResets ? (
            <Link href="/configuracoes/usuarios" className="alert warn nh-denied" style={{ textDecoration: "none" }}>
              <Icon name="usuarios" size={16} />
              <span>
                <b>{user.pendingResets === 1 ? "1 pessoa pediu" : `${user.pendingResets} pessoas pediram`} nova senha</b> em “Esqueci minha senha”.
                {" "}<u>Ver e redefinir</u>
              </span>
            </Link>
          ) : null}

          <nav className="nh-tiles" aria-label="Módulos">
            {tiles.map((t) => (
              <Link key={t.id} href={t.href} className="nh-tile">
                <span className="nh-ic">
                  <span className={TOM[t.id] || "t6"}><Icon name={t.icon} size={22} /></span>
                  {t.id === "crm" ? <Suspense fallback={null}><CrmBadge user={user} /></Suspense> : null}
                  {t.id === "config" && user.pendingResets ? (
                    <em className="nh-badge" aria-label={`${user.pendingResets} pedido(s) de nova senha`}>{user.pendingResets}</em>
                  ) : null}
                </span>
                {t.label}
              </Link>
            ))}
          </nav>

          {nada ? (
            <p className="nh-empty center">Nenhum módulo com resumo liberado. Fale com o administrador se precisar de acesso.</p>
          ) : (
            <WidgetsSection updated={updated}>
              {crm ? <Suspense fallback={<Skel n={2} />}><CrmTop user={user} gestor={manager} /></Suspense> : null}
              {sales ? <Suspense fallback={<Skel />}><VendasWidget k={k} /></Suspense> : null}
              {crm && manager ? <Suspense fallback={<Skel n={2} />}><CrmBottom user={user} /></Suspense> : null}
              {stock ? <Suspense fallback={<Skel />}><EstoqueWidget k={k} /></Suspense> : null}
            </WidgetsSection>
          )}
        </main>
      </div>
      {jocaEnabled() ? <JocaFab firstName={user.name.split(" ")[0]} /> : null}
    </div>
  );
}
