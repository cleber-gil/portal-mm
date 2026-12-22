"use client";

// ícones Phosphor com peso único em todo o portal
import {
  Package,
  ChartLineUp,
  Warehouse,
  UsersThree,
  SignOut,
  ArrowUpRight,
  ArrowLeft,
  Tag,
  MagnifyingGlass,
  WarningCircle,
  CheckCircle,
  Tray,
  X,
  FileXls,
  FilePdf,
  FileDoc,
  Funnel,
  Buildings,
  ChatsCircle,
  House,
  Eye,
  EyeSlash,
  ClockCounterClockwise,
  ArrowCounterClockwise,
  GearSix,
  DeviceMobile,
} from "@phosphor-icons/react";

const WEIGHT = "regular";

export function Icon({ name, size = 18, ...rest }) {
  const map = {
    celular: DeviceMobile,
    cadastro: Package,
    vendas: ChartLineUp,
    estoque: Warehouse,
    usuarios: UsersThree,
    config: GearSix,
    sair: SignOut,
    externo: ArrowUpRight,
    voltar: ArrowLeft,
    tag: Tag,
    busca: MagnifyingGlass,
    erro: WarningCircle,
    ok: CheckCircle,
    vazio: Tray,
    fechar: X,
    excel: FileXls,
    pdf: FilePdf,
    word: FileDoc,
    filtro: Funnel,
    grupo: Buildings,
    crm: ChatsCircle,
    inicio: House,
    ver: Eye,
    ocultar: EyeSlash,
    historico: ClockCounterClockwise,
    desfazer: ArrowCounterClockwise,
  };
  const C = map[name];
  const cls = [`ico-${name}`, rest.className].filter(Boolean).join(" ");
  return C ? <C size={size} weight={WEIGHT} aria-hidden="true" {...rest} className={cls} /> : null;
}
