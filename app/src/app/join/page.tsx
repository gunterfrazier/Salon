import PublicHeader from "@/components/PublicHeader";
import SiteFooter from "@/components/SiteFooter";
import { BOOKING_COPY } from "@/lib/site";
import JoinForm from "./JoinForm";

export const metadata = { title: "Join early access", description: "Bring your salon to Chairvana: online booking, reminders, clients and more." };

export default function JoinPage() {
  return (
    <>
    <PublicHeader current="/join" account={{ href: "/app", label: "Sign in" }} />
    <main className="mx-auto max-w-lg px-4 py-10">
      <h1 className="text-3xl font-bold">Join early access</h1>
      <p className="mt-2 text-muted">{BOOKING_COPY.description} {BOOKING_COPY.setup} {BOOKING_COPY.pricing}</p>
      <JoinForm />
    </main>
      <SiteFooter />
    </>
  );
}
