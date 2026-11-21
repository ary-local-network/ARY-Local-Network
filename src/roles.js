export const ROLES = ["viewer", "journalist", "editor", "manager", "admin"];
export const RANK = Object.fromEntries(ROLES.map((r, i) => [r, i]));

export const atLeast = (u, role) => !!u && RANK[u.role] >= RANK[role];

// Admins manage anyone but themselves. Managers only manage people strictly below them,
// and can only assign roles strictly below manager.
export const canManage = (actor, target, newRole) => {
  if (!atLeast(actor, "manager") || actor.email === target.email) return false;
  if (actor.role === "admin") return true;
  if (RANK[target.role] >= RANK[actor.role]) return false;
  return newRole === undefined || RANK[newRole] < RANK[actor.role];
};

export const assignable = (actor) =>
  actor.role === "admin" ? ROLES : ROLES.filter((r) => RANK[r] < RANK[actor.role]);
