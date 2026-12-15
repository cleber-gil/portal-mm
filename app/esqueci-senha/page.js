import Link from "next/link";
import AuthLayout from "../_components/AuthLayout";
import ForgotForm from "./ForgotForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Esqueci minha senha" };

export default function ForgotPasswordPage() {
  return (
    <AuthLayout
      title="Esqueci minha senha"
      subtitle="Informe o seu usuário (ou e-mail). O pedido vai para o administrador ou o seu gestor, que gera uma senha temporária para você."
    >
      <ForgotForm />
      <p className="small" style={{ textAlign: "center", margin: 0 }}>
        <Link href="/login" style={{ textDecoration: "underline", textUnderlineOffset: 3 }}>
          Voltar para o login
        </Link>
      </p>
    </AuthLayout>
  );
}
