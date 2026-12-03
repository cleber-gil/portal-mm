import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

// endereço antigo: a gestão de usuários fica em Configurações
export default function OldUsersPage() {
  redirect("/configuracoes/usuarios");
}
