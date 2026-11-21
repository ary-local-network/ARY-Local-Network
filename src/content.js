import { atLeast } from "./roles.js";

export const LABEL = { draft: "Draft", in_review: "In review", published: "Published" };
export const STATUSES = Object.keys(LABEL);
export const canCreate = (u) => !!u && u.role === "journalist";
const slugify = (t) =>
  t.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "story";

// Slug is fixed at creation, so links never break when the title is edited.
export const makeSlug = (title) =>
  `${slugify(title)}-${[...crypto.getRandomValues(new Uint8Array(3))]
    .map((b) => b.toString(16).padStart(2, "0")).join("")}`;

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
