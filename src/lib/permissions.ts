export const ROLES = ["owner", "staff", "viewer"] as const;
export type Role = (typeof ROLES)[number];

export type Permission =
  | "cheques.write"
  | "cheques.delete"
  | "people.write"
  | "balance.write"
  | "team.manage"
  | "settings.manage";

const ALLOWED: Record<Role, readonly Permission[]> = {
  owner: ["cheques.write", "cheques.delete", "people.write", "balance.write", "team.manage", "settings.manage"],
  staff: ["cheques.write", "people.write", "balance.write"],
  viewer: [],
};

export const ROLE_LABEL: Record<Role, string> = { owner: "Owner", staff: "Staff", viewer: "Viewer" };

export const ROLE_SUMMARY: Record<Role, string> = {
  owner: "Everything, including the team, settings and deleting cheques",
  staff: "Adds and updates cheques, photos, customers and bank balances",
  viewer: "Looks, prints and exports, but changes nothing",
};

/** The same, said to the person who is about to join. */
export const ROLE_WELCOME: Record<Role, string> = {
  owner: "You can do everything, including the team, settings and deleting cheques",
  staff: "You can add and update cheques, photos, customers and bank balances",
  viewer: "You can look, print and export, but not change anything",
};

export function can(role: Role, permission: Permission): boolean {
  return ALLOWED[role].includes(permission);
}
