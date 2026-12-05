import { redirect } from "next/navigation";
import { hqState } from "@/lib/hq/auth";
import AuthCard from "../AuthCard";
import HqLoginForm from "./HqLoginForm";

export const metadata = { title: "Sign in" };
export const dynamic = "force-dynamic";

export default async function HqLogin({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const s = await hqState();
  if (s.state === "ok") redirect("/hq");
  if (s.state === "needs-two-step") redirect("/hq/two-step");
  const { error } = await searchParams;
  return (
    <AuthCard title="Sign in">
      {(error === "not-staff" || s.state === "not-staff") && <p role="alert" className="rounded-xl bg-background p-3 text-sm">This account isn&rsquo;t a Chairvana employee account. Salon owners and stylists sign in at chairvana.app.</p>}
      <HqLoginForm />
    </AuthCard>
  );
}
