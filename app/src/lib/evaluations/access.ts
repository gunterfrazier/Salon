/** Owners and managers write evaluations (the database rule matches this). */
export const managesTeam = (role: string) => role === "owner" || role === "manager";
