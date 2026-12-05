"use client";

import { useActionState } from "react";
import { hqSetPassword, type FormState } from "../../auth-actions";

const field = "mt-1 w-full rounded-xl border border-line bg-background px-3 py-2";

export default function SetPasswordForm({ token }: { token: string }) {
  const [s, act, busy] = useActionState(hqSetPassword, { status: "idle" } as FormState);
  return (
    <form action={act} className="space-y-3">
      <input type="hidden" name="token" value={token} />
      <label className="block text-sm">New password<input name="password" type="password" autoComplete="new-password" minLength={12} required className={field} /></label>
      <label className="block text-sm">Type it again<input name="again" type="password" autoComplete="new-password" minLength={12} required className={field} /></label>
      {s.status === "error" && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{s.message}</p>}
      <button disabled={busy} className="w-full rounded-full bg-foreground px-4 py-2.5 font-semibold text-background disabled:opacity-60">{busy ? "Saving…" : "Save and continue"}</button>
    </form>
  );
}
