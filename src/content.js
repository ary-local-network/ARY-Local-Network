import { atLeast } from "./roles.js";

export const LABEL = { draft: "Draft", in_review: "In review", published: "Published" };
export const STATUSES = Object.keys(LABEL);
export const canCreate = (u) => !!u && u.role === "journalist";

const ALPHA = "abcdefghjkmnpqrstuvwxyz23456789";
export const randomCode = (n = 8) =>
  [...crypto.getRandomValues(new Uint8Array(n))].map((b) => ALPHA[b % ALPHA.length]).join("");
export const makeSlug = () => randomCode(8);

export const isEditor = (u) => atLeast(u, "editor"); // editor, manager, admin
const own = (u, a) => a.author_email === u.email;

export const canView = (u, a) => isEditor(u) || own(u, a);
export const canEdit = (u, a) => isEditor(u) || (own(u, a) && a.status === "draft");
export const canDelete = (u, a) => isEditor(u) || (own(u, a) && a.status === "draft");

// [action, label] pairs the user may perform on this article right now
export function actionsFor(u, a) {
  const ed = isEditor(u);
  const mine = own(u, a);
  const out = [];
  if (a.status === "draft" && (mine || ed)) out.push(["submit", "Submit for review"]);
  if (a.status === "in_review" && (mine || ed)) out.push(["to_draft", ed && !mine ? "Send back to draft" : "Withdraw"]);
  if (ed && a.status !== "published") out.push(["publish", "Publish"]);
  if (ed && a.status === "published") out.push(["to_draft", "Unpublish"]);
  return out;
}
