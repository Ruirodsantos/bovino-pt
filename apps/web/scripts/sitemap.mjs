// Generates dist/sitemap.xml (with hreflang alternates) from the built pages. Run after `astro build`.
import fs from "node:fs";
import path from "node:path";
const dist = new URL("../dist/", import.meta.url).pathname;
const origin = "https://theaipulsehub.com/bovino-pt";
const langs = ["en", "es", "fr"];
const hl = { pt: "pt-PT", en: "en", es: "es", fr: "fr" };
const pages = new Set();
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name === "index.html") pages.add("/" + path.relative(dist, d).split(path.sep).join("/") + (d === dist ? "" : "/"));
  }
})(dist);
const skip = (u) => /^\/(?:(?:en|es|fr)\/)?(lab|design-system|404)(\/|$)/.test(u) || u === "/404/";
const strip = (u) => u.replace(/^\/(en|es|fr)\//, "/");
const list = [...pages].filter((u) => !skip(u)).sort();
const set = new Set(list);
const url = (u) => origin + (u === "/" ? "/" : u);
let xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n';
for (const u of list) {
  const base = strip(u);
  const variants = { pt: base, en: "/en" + base, es: "/es" + base, fr: "/fr" + base };
  const alts = Object.entries(variants).filter(([, v]) => set.has(v));
  xml += `<url><loc>${url(u)}</loc>`;
  if (alts.length > 1) {
    for (const [l, v] of alts) xml += `<xhtml:link rel="alternate" hreflang="${hl[l]}" href="${url(v)}"/>`;
    xml += `<xhtml:link rel="alternate" hreflang="x-default" href="${url(variants.pt)}"/>`;
  }
  xml += "</url>\n";
}
xml += "</urlset>\n";
fs.writeFileSync(dist + "sitemap.xml", xml);
fs.writeFileSync(dist + "robots.txt", `User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml\n`);
console.log(`sitemap: ${list.length} URLs`);
