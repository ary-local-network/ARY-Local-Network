import { esc } from "./util.js";

const IMG = /^!\[([^\]]*)\]\((\/m\/[a-f0-9]{24}\.(?:jpg|png|webp))\)$/;

const inline = (s) =>
  esc(s)
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener nofollow">$1</a>')
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");

// Blocks are separated by blank lines.
export function renderBody(text) {
  return String(text)
    .replace(/\r\n?/g, "\n")
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean)
    .map((block) => {
      const img = block.match(IMG);
      if (img) {
        return `<figure><img src="${img[2]}" alt="${esc(img[1])}" loading="lazy">${
          img[1] ? `<figcaption dir="auto">${inline(img[1])}</figcaption>` : ""
        }</figure>`;
      }
      const lines = block.split("\n");
      if (lines.length === 1) {
        const h = block.match(/^(#{1,2})\s+(.+)$/);
        if (h) {
          const n = h[1].length + 1;
          return `<h${n} dir="auto">${inline(h[2])}</h${n}>`;
        }
      }
      if (lines.every((l) => /^>/.test(l)))
        return `<blockquote dir="auto">${lines.map((l) => inline(l.replace(/^>\s?/, ""))).join("<br>")}</blockquote>`;
      if (lines.every((l) => /^-\s+/.test(l)))
        return `<ul dir="auto">${lines.map((l) => `<li>${inline(l.replace(/^-\s+/, ""))}</li>`).join("")}</ul>`;
      return `<p dir="auto">${lines.map((l) => inline(l)).join("<br>")}</p>`;
    })
    .join("");
}

export const ARTCSS = `
.art .text p{margin:0 0 1.1em;line-height:1.75;font-size:1.1rem;color:#e5e7eb}
.art .text h2{font-size:1.5rem;margin:1.6em 0 .6em}
.art .text h3{font-size:1.2rem;margin:1.4em 0 .5em}
.art .text blockquote{border-inline-start:3px solid #e11d2e;padding:2px 16px;margin:0 0 1.1em;color:#d1d5db;font-style:italic;line-height:1.7}
.art .text ul{margin:0 0 1.1em;padding-inline-start:1.4em;line-height:1.75}
.art .text a{color:#fca5a5}
.art figure{margin:1.6em 0}
.art figure img{width:100%;height:auto;border-radius:8px;display:block}
.art figcaption{margin-top:8px;font-size:.85rem;color:#9ca3af;text-align:center}
`;
