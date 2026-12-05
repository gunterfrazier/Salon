import AuthCard from "../../AuthCard";
import SetPasswordForm from "./SetPasswordForm";

export const metadata = { title: "Set your password" };
export const dynamic = "force-dynamic";

export default async function HqSetup({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <AuthCard title="Set your password">
      <p className="text-sm text-muted">Use at least 12 characters. Next you&rsquo;ll set up two-step sign-in with an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password or similar).</p>
      <SetPasswordForm token={token} />
    </AuthCard>
  );
}
