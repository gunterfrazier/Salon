import { redirect } from "next/navigation";
import { hqState } from "@/lib/hq/auth";
import AuthCard from "../AuthCard";
import { hqSignOut } from "../auth-actions";
import TwoStepForm from "./TwoStepForm";

export const metadata = { title: "Two-step sign-in" };
export const dynamic = "force-dynamic";

export default async function HqTwoStep() {
  const s = await hqState();
  if (s.state === "ok") redirect("/hq");
  if (s.state !== "needs-two-step") redirect("/hq/login");
  return (
    <AuthCard title={s.enrolled ? "Enter your code" : "Set up two-step sign-in"}>
      <TwoStepForm enrolled={s.enrolled} />
      <form action={hqSignOut}><button className="w-full text-sm underline">Sign out</button></form>
    </AuthCard>
  );
}
