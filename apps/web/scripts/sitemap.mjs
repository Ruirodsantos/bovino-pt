// Generates dist/sitemap.xml + robots.txt from the BUILT pages: only canonical, indexable (no noindex),
// non-redirect pages, with hreflang alternates restricted to pages that are themselves in the sitemap.
import fs from "node:fs";
import path from "node:path";
const dist = new URL("../dist/", import.meta.url).pathname;
const origin = "https://theaipulsehub.com/bovino-pt";
const files = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name === "index.html") files.push(p);
  }
})(dist);
const pages = new Map();
for (const f of files) {
  const h = fs.readFileSync(f, "utf8");
  const rel = path.relative(dist, path.dirname(f)).split(path.sep).join("/");
  const url = origin + "/" + (rel ? rel + "/" : "");
  const canonical = (h.match(/<link rel="canonical" href="([^"]+)"/) || [])[1];
  const noindex = /name="robots" content="[^"]*noindex/.test(h);
  const redirect = /http-equiv="refresh"/.test(h);
  const alts = [...h.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)].map((m) => [m[1], m[2]]);
  if (!redirect && !noindex && canonical === url) pages.set(url, alts);
}
const urls = [...pages.keys()].sort();
let xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n';
for (const u of urls) {
  const alts = pages.get(u).filter(([, t]) => pages.has(t));
  xml += `<url><loc>${u}</loc>`;
  if (alts.length > 1) for (const [l, t] of alts) xml += `<xhtml:link rel="alternate" hreflang="${l}" href="${t}"/>`;
  xml += "</url>\n";
}
xml += "</urlset>\n";
fs.writeFileSync(dist + "sitemap.xml", xml);
fs.writeFileSync(dist + "robots.txt", `User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml\n`);
console.log(`sitemap: ${urls.length} canonical indexable URLs (of ${files.length} built html files)`);
