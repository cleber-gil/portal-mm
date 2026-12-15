import { notFound } from "next/navigation";
import Shell from "../_components/Shell";
import JocaChat from "../_components/joca/JocaChat";
import { requireUser } from "@/lib/core/auth";
import { jocaEnabled } from "@/lib/joca/config";

export const dynamic = "force-dynamic";
export const metadata = { title: "Joca" };

export default async function JocaPage() {
  if (!jocaEnabled()) notFound();
  const user = await requireUser();
  return (
    <Shell user={user} active="joca">
      <div className="joca-page">
        <JocaChat firstName={user.name.split(" ")[0]} full />
      </div>
    </Shell>
  );
}
