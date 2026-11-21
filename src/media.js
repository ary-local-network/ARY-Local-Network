import { notFound, sameOrigin } from "./util.js";

const TYPES = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };
const MAX = 5 * 1024 * 1024;

const j = (obj, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

// Check real file bytes, not the filename or the browser's claimed type.
function sniff(b) {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "png";
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
      b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "webp";
  return null;
}

export async function serveMedia(path, env) {
  const m = path.match(/^\/m\/([a-f0-9]{24})\.(jpg|png|webp)$/);
  if (!m) return notFound();
  const obj = await env.MEDIA.get(`${m[1]}.${m[2]}`);
  if (!obj) return notFound();
  return new Response(obj.body, {
    headers: {
      "content-type": TYPES[m[2]],
      "cache-control": "public, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
    },
  });
}

export async function upload(request, url, env) {
  if (!sameOrigin(request, url)) return notFound();
  let file;
  try {
    file = (await request.formData()).get("file");
  } catch {
    return j({ error: "Bad upload" }, 400);
  }
  if (!file || typeof file === "string") return j({ error: "No file" }, 400);
  if (file.size > MAX) return j({ error: "Max 5 MB" }, 413);
  const buf = await file.arrayBuffer();
  const ext = sniff(new Uint8Array(buf.slice(0, 12)));
  if (!ext) return j({ error: "Use JPG, PNG or WebP" }, 415);
  const key =
    [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, "0")).join("") +
    "." + ext;
  await env.MEDIA.put(key, buf, { httpMetadata: { contentType: TYPES[ext] } });
  return j({ ok: true, key, url: `/m/${key}` });
}

// Runs on studio pages. Uses document-level listeners so it survives page swaps.
export const STUDIO_JS = String.raw`
(function () {
  if (window.__studio) return;
  window.__studio = 1;

  function toast(msg, ok) {
    var t = document.getElementById("toast");
    if (!t) { t = document.createElement("div"); t.id = "toast"; document.body.appendChild(t); }
    t.textContent = msg;
    t.className = (ok ? "ok" : "bad") + " show";
    clearTimeout(t._h);
    t._h = setTimeout(function () { t.classList.remove("show"); }, 2600);
  }

  async function up(file) {
    var fd = new FormData();
    fd.append("file", file);
    var r = await fetch("/upload", { method: "POST", body: fd, credentials: "same-origin" });
    var j = await r.json().catch(function () { return {}; });
    if (!r.ok || !j.ok) throw new Error(j.error || "Upload failed");
    return j;
  }

  document.addEventListener("change", async function (e) {
    var t = e.target;
    if (!t.matches || !(t.matches("[data-cover]") || t.matches("[data-insert]"))) return;
    var file = t.files && t.files[0];
    if (!file) return;
    var isCover = t.hasAttribute("data-cover");
    var form = t.form;
    t.value = "";
    try {
      toast("Uploading...", true);
      var j = await up(file);
      if (isCover) {
        form.elements.cover.value = j.key;
        var p = document.getElementById("coverPrev");
        p.src = j.url;
        p.style.display = "block";
        toast("Cover set. Remember to Save.", true);
      } else {
        var ta = document.getElementById("body");
        var cap = (window.prompt("Caption (optional)", "") || "").replace(/[\[\]\r\n]+/g, " ").trim();
        var md = "\n\n![" + cap + "](" + j.url + ")\n\n";
        var s = ta.selectionStart || 0, en = ta.selectionEnd || 0;
        ta.value = ta.value.slice(0, s) + md + ta.value.slice(en);
        ta.selectionStart = ta.selectionEnd = s + md.length;
        ta.focus();
        ta.dispatchEvent(new Event("input", { bubbles: true }));
        toast("Image inserted", true);
      }
    } catch (err) {
      toast(err.message, false);
    }
  });

  var tm;
  async function render() {
    var ta = document.getElementById("body");
    var pv = document.getElementById("preview");
    if (!ta || !pv || pv.style.display === "none") return;
    var fd = new FormData();
    fd.append("body", ta.value);
    var r = await fetch("/preview", { method: "POST", body: fd, credentials: "same-origin" });
    if (r.ok) pv.firstElementChild.innerHTML = await r.text();
  }

  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-preview],[data-cover-clear]");
    if (!b) return;
    if (b.hasAttribute("data-cover-clear")) {
      b.form.elements.cover.value = "";
      var p = document.getElementById("coverPrev");
      p.style.display = "none";
      p.removeAttribute("src");
      return;
    }
    var pv = document.getElementById("preview");
    var show = pv.style.display === "none";
    pv.style.display = show ? "block" : "none";
    b.textContent = show ? "Hide preview" : "Preview";
    render();
  });

  document.addEventListener("input", function (e) {
    if (e.target.id === "body") { clearTimeout(tm); tm = setTimeout(render, 500); }
  });
})();
`;
