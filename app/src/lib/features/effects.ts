import type { PolicySettings } from "@/lib/policy/types";

/** Booking policies with deposits turned off: no deposit is ever asked for. */
export function withoutDeposits(policy: PolicySettings): PolicySettings {
  if (!policy?.deposits) return policy;
  const off = Object.fromEntries(Object.keys(policy.deposits.newClient.enabledFor ?? {}).map((k) => [k, false]));
  return {
    ...policy,
    deposits: {
      ...policy.deposits,
      newClient: { ...policy.deposits.newClient, enabledFor: { ...policy.deposits.newClient.enabledFor, ...off } },
      flaggedClient: { ...policy.deposits.flaggedClient, enabled: false },
    },
  };
}
