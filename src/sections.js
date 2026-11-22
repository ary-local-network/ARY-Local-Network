import { html, redirect, notFound, sameOrigin, esc } from "./util.js";
import { doc, consoleTabs } from "./pages.js";
import { randomCode } from "./content.js";

const slugify = (t) =>
  t.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);

export async function sectionsPage(env) {
  const { results } = await env.DB
    .prepare(
      `SELECT c.id, c.name, c.slug, c.position, COUNT(a.id) AS n
       FROM categories c LEFT JOIN articles a ON a.category_id = c.id AND a.status = 'published'
       GROUP BY c.id ORDER BY c.position, c.name`
    )
    .all();
  const rows = results
    .map(
      (c) => `<tr>
      <td><form method="post" action="/sections/save" class="inl">
        <input type="hidden" name="id" value="${c.id}">
        <input name="name" value="${esc(c.name)}" maxlength="40" dir="auto" required>
        <input name="position" type="number" value="${c.position}" style="width:70px" title="Order">
        <button>Save</button></form></td>
      <td class="dim">/section/${esc(c.slug)}</td><td class="dim">${c.n}</td>
      <td><form method="post" action="/sections/delete" class="inl">
        <input type="hidden" name="id" value="${c.id}"><button class="danger">Delete</button></form></td></tr>`
    )
    .join("");
  return html(
    doc("Console", `<div class="wrap">${consoleTabs("sections")}<h2>Sections</h2>
<form class="search" method="post" action="/sections/add" style="margin:16px 0">
  <input name="name" placeholder="New section name" maxlength="40" dir="auto" required><button>Add</button></form>
<div class="tablewrap"><table><tr><th>Name and order</th><th>URL</th><th>Published</th><th></th></tr>
${rows || `<tr><td colspan="4" class="dim">No sections yet.</td></tr>`}</table></div>
<p class="dim" style="margin-top:12px;font-size:.85rem">Lower order numbers appear first. Deleting a section keeps its stories, they just lose the label.</p></div>`)
  );
}

export async function sectionsAction(request, url, env) {
  if (!sameOrigin(request, url)) return notFound();
  const f = await request.formData();
  const path = url.pathname;
  const name = String(f.get("name") || "").trim().slice(0, 40);
  const id = parseInt(String(f.get("id") || ""), 10) || 0;

  if (path === "/sections/add" && name) {
    const base = slugify(name) || randomCode(5);
    const pos = (await env.DB.prepare("SELECT COALESCE(MAX(position), 0) + 1 AS p FROM categories").first()).p;
    for (const slug of [base, `${base}-${randomCode(3)}`]) {
      try {
        await env.DB
          .prepare("INSERT INTO categories (slug, name, position) VALUES (?,?,?)")
          .bind(slug, name, pos).run();
        break;
      } catch {}
    }
  } else if (path === "/sections/save" && id && name) {
    const pos = parseInt(String(f.get("position") || "0"), 10) || 0;
    await env.DB.prepare("UPDATE categories SET name = ?, position = ? WHERE id = ?").bind(name, pos, id).run();
  } else if (path === "/sections/delete" && id) {
    await env.DB.batch([
      env.DB.prepare("UPDATE articles SET category_id = NULL WHERE category_id = ?").bind(id),
      env.DB.prepare("DELETE FROM categories WHERE id = ?").bind(id),
    ]);
  }
  return redirect("/sections");
}
