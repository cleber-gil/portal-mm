import { redirect } from "next/navigation";

// endereço antigo: a gestão de usuários fica em Configurações
export default function OldEditUserPage({ params }) {
  redirect(`/configuracoes/usuarios/${encodeURIComponent(params.id)}`);
}
