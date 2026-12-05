"use client";

import { useActionState, useState } from "react";
import { hqSendSetupLink, hqSignIn, type FormState } from "../auth-actions";

const field = "mt-1 w-full rounded-xl border border-line bg-background px-3 py-2";
const idle: FormState = { status: "idle" };

export default function HqLoginForm() {
  const [mode, setMode] = useState<"password" | "link">("password");
  const [signIn, doSignIn, signing] = useActionState(hqSignIn, idle);
  const [link, doLink, linking] = useActionState(hqSendSetupLink, idle);
  if (mode === "link") {
    return link.status === "sent" ? (
      <p className="text-sm">If <strong>{link.message}</strong> is an employee account, a link to set your password is on its way. It works for 1 hour.</p>
    ) : (
      <form action={doLink} className="space-y-3">
        <p className="text-sm text-muted">First time, or forgot your password? We&rsquo;ll email you a link to set one.</p>
        <label className="block text-sm">Work email<input name="email" type="email" autoComplete="email" required className={field} /></label>
        {link.status === "error" && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{link.message}</p>}
        <button disabled={linking} className="w-full rounded-full bg-foreground px-4 py-2.5 font-semibold text-background disabled:opacity-60">{linking ? "Sending…" : "Email me a link"}</button>
        <button type="button" onClick={() => setMode("password")} className="w-full text-sm underline">Back to sign in</button>
      </form>
    );
  }
  return (
    <form action={doSignIn} className="space-y-3">
      <label className="block text-sm">Work email<input name="email" type="email" autoComplete="username" required className={field} /></label>
      <label className="block text-sm">Password<input name="password" type="password" autoComplete="current-password" required className={field} /></label>
      {signIn.status === "error" && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{signIn.message}</p>}
      <button disabled={signing} className="w-full rounded-full bg-foreground px-4 py-2.5 font-semibold text-background disabled:opacity-60">{signing ? "Signing in…" : "Sign in"}</button>
      <button type="button" onClick={() => setMode("link")} className="w-full text-sm underline">First time or forgot password?</button>
    </form>
  );
}
