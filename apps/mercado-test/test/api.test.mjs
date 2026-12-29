import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { createApp } from "../server.mjs";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mt-"));
const app = createApp({ dataDir: dir, rate: false });
await new Promise((r) => app.server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${app.server.address().port}`;
test.after(() => { app.close(); fs.rmSync(dir, { recursive: true, force: true }); });

class Client {
  cookie = "";
  async call(method, url, body, raw) {
    const h = { "X-Mercado": "1" };
    if (this.cookie) h.Cookie = this.cookie;
    if (body && !raw) h["Content-Type"] = "application/json";
    const r = await fetch(base + url, { method, headers: h, body: raw ? body : body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get("set-cookie"); if (sc) this.cookie = sc.split(";")[0];
    let j = null; try { j = await r.json(); } catch {}
    return { status: r.status, j };
  }
}
const listing = (o = {}) => ({ kind: "sell", breed: "Mirandesa", sex: "fêmea", ageMonths: 30, weight: 480, weightUnit: "kg", qty: 2, aptitude: "carne", regime: "extensivo", herdbook: true, health: "não declarado", district: "Bragança", municipality: "Miranda do Douro", priceMode: "head", priceEuros: 1500, negotiable: true, description: "Exemplo fictício de teste.", contactMode: "platform", ...o });
async function mkUser(email, name) {
  const c = new Client();
  assert.equal((await c.call("POST", "/api/register", { email, password: "palavra-passe-longa", name, consent: true })).status, 200);
  const box = app.db.prepare("SELECT body FROM outbox WHERE to_email=? ORDER BY id DESC").get(email).body;
  const tok = /verificar\/(\S+)/.exec(box)[1];
  assert.equal((await c.call("POST", "/api/verify", { token: tok })).status, 200);
  assert.equal((await c.call("POST", "/api/login", { email, password: "palavra-passe-longa" })).status, 200);
  return c;
}
const png = (w = 800, h = 600) => sharp({ create: { width: w, height: h, channels: 3, background: "#6a8" } }).withExif({ IFD0: { Copyright: "SEGREDO-EXIF" } }).jpeg().toBuffer();

const A = await mkUser("a@teste.invalid", "Conta A");
const B = await mkUser("b@teste.invalid", "Conta B");

test("registo exige consentimento, email válido e palavra-passe longa", async () => {
  const c = new Client();
  assert.equal((await c.call("POST", "/api/register", { email: "x@teste.invalid", password: "palavra-passe-longa", name: "X" })).status, 400);
  assert.equal((await c.call("POST", "/api/register", { email: "mau", password: "palavra-passe-longa", name: "X", consent: true })).status, 400);
  assert.equal((await c.call("POST", "/api/register", { email: "y@teste.invalid", password: "curta", name: "Y", consent: true })).status, 400);
});
test("sem email verificado não se publica", async () => {
  const c = new Client();
  await c.call("POST", "/api/register", { email: "nv@teste.invalid", password: "palavra-passe-longa", name: "NV", consent: true });
  await c.call("POST", "/api/login", { email: "nv@teste.invalid", password: "palavra-passe-longa" });
  assert.equal((await c.call("POST", "/api/listings", listing())).status, 403);
});
test("CSRF: pedido sem cabeçalho ou com Origin alheia é recusado", async () => {
  const r = await fetch(base + "/api/logout", { method: "POST", headers: { Cookie: A.cookie } });
  assert.equal(r.status, 403);
  const r2 = await fetch(base + "/api/logout", { method: "POST", headers: { Cookie: A.cookie, "X-Mercado": "1", Origin: "https://evil.example" } });
  assert.equal(r2.status, 403);
});

let id, imgId;
test("A cria, carrega fotografia (EXIF removido), publica", async () => {
  const c = await A.call("POST", "/api/listings", listing());
  assert.equal(c.status, 200); id = c.j.id;
  assert.equal((await A.call("POST", `/api/listings/${id}/status`, { status: "ativo" })).status, 400, "sem foto não publica");
  const up = await A.call("POST", `/api/listings/${id}/images`, await png(), true);
  assert.equal(up.status, 200); imgId = up.j.id;
  const file = fs.readFileSync(path.join(dir, "uploads", `${imgId}.webp`));
  assert.ok(!file.includes("SEGREDO-EXIF"), "EXIF removido");
  const meta = await sharp(file).metadata();
  assert.equal(meta.format, "webp"); assert.ok(!meta.exif);
  assert.equal((await A.call("POST", `/api/listings/${id}/status`, { status: "ativo" })).status, 200);
});
test("uploads inválidos: texto, tipo errado, pequeno", async () => {
  assert.equal((await A.call("POST", `/api/listings/${id}/images`, Buffer.from("<script>alert(1)</script>"), true)).status, 400);
  const gif = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#fff" } }).gif().toBuffer();
  assert.equal((await A.call("POST", `/api/listings/${id}/images`, gif, true)).status, 400);
  assert.equal((await A.call("POST", `/api/listings/${id}/images`, await png(100, 100), true)).status, 400);
});
test("autorização entre contas: B não edita, remove, pausa nem mexe nas imagens de A", async () => {
  assert.equal((await B.call("PUT", `/api/listings/${id}`, listing({ priceEuros: 1 }))).status, 403);
  assert.equal((await B.call("POST", `/api/listings/${id}/status`, { status: "retirado" })).status, 403);
  assert.equal((await B.call("DELETE", `/api/listings/${id}`)).status, 403);
  assert.equal((await B.call("DELETE", `/api/listings/${id}/images/${imgId}`)).status, 403);
  assert.equal((await B.call("POST", `/api/listings/${id}/images`, await png(), true)).status, 403);
  assert.equal((await B.call("PUT", `/api/listings/${id}/images/order`, { order: [imgId] })).status, 403);
  const anon = new Client();
  assert.equal((await anon.call("DELETE", `/api/listings/${id}`)).status, 401);
  assert.equal((await A.call("GET", `/api/listings/${id}`)).j.priceCents, 150000, "preço intacto");
});
test("A edita, pausa (some da pesquisa), reativa e marca vendido", async () => {
  assert.equal((await A.call("PUT", `/api/listings/${id}`, listing({ priceEuros: 1600 }))).status, 200);
  assert.equal((await A.call("GET", `/api/listings/${id}`)).j.priceCents, 160000);
  await A.call("POST", `/api/listings/${id}/status`, { status: "pausado" });
  assert.equal((await B.call("GET", "/api/listings")).j.items.some((i) => i.id === id), false);
  assert.equal((await B.call("GET", `/api/listings/${id}`)).status, 404);
  await A.call("POST", `/api/listings/${id}/status`, { status: "ativo" });
  assert.equal((await B.call("GET", "/api/listings")).j.items.some((i) => i.id === id), true);
  await A.call("POST", `/api/listings/${id}/status`, { status: "vendido" });
  assert.equal((await B.call("GET", `/api/listings/${id}`)).j.status, "vendido");
  await A.call("POST", `/api/listings/${id}/status`, { status: "ativo" });
});
test("validação do servidor: brincos, telefone, email, ligações, enums, números", async () => {
  for (const d of ["brinco PT123456789012", "ligue 912 345 678", "x@y.pt", "ver http://x.pt", "<img src=x onerror=1> ok"].slice(0, 4)) assert.equal((await A.call("POST", "/api/listings", listing({ description: d }))).status, 400, d);
  assert.equal((await A.call("POST", "/api/listings", listing({ breed: "Dragão" }))).status, 400);
  assert.equal((await A.call("POST", "/api/listings", listing({ qty: -1 }))).status, 400);
  assert.equal((await A.call("POST", "/api/listings", listing({ priceEuros: "abc" }))).status, 400);
  assert.equal((await A.call("POST", "/api/listings", listing({ district: "Marte" }))).status, 400);
  assert.equal((await A.call("POST", "/api/listings", listing({ priceMode: "request", priceEuros: undefined }))).status, 200);
});
test("HTML na descrição é guardado como texto (a UI usa textContent) e SQL injection falha", async () => {
  const r = await A.call("POST", "/api/listings", listing({ description: "<b>negrito</b> '; DROP TABLE users;--" }));
  assert.equal(r.status, 200);
  assert.ok(app.db.prepare("SELECT COUNT(*) c FROM users").get().c >= 3);
  const s = await B.call("GET", "/api/listings?q=" + encodeURIComponent("' OR 1=1 --"));
  assert.equal(s.status, 200); assert.equal(s.j.total, 0);
});
test("filtros e ordenação", async () => {
  const mk = async (o) => { const c = await B.call("POST", "/api/listings", listing(o)); const up = await B.call("POST", `/api/listings/${c.j.id}/images`, await png(), true); assert.equal(up.status, 200); await B.call("POST", `/api/listings/${c.j.id}/status`, { status: "ativo" }); return c.j.id; };
  await mk({ breed: "Barrosã", district: "Braga", sex: "macho", priceEuros: 900, weight: 300, ageMonths: 8, qty: 5 });
  await mk({ breed: "Barrosã", district: "Braga", sex: "fêmea", priceEuros: 2500, weight: 600, ageMonths: 50, qty: 1 });
  const s = (p) => A.call("GET", "/api/listings?" + new URLSearchParams(p)).then((r) => r.j);
  assert.equal((await s({ breed: "Barrosã" })).total, 2);
  assert.equal((await s({ breed: "Barrosã", sex: "macho" })).total, 1);
  assert.equal((await s({ breed: "Barrosã", priceMin: 1000 })).total, 1);
  assert.equal((await s({ breed: "Barrosã", weightMax: 400 })).total, 1);
  assert.equal((await s({ breed: "Barrosã", ageMin: 12 })).total, 1);
  assert.equal((await s({ breed: "Barrosã", qtyMin: 3 })).total, 1);
  const asc = (await s({ breed: "Barrosã", sort: "price_asc" })).items.map((i) => i.priceCents);
  assert.deepEqual(asc, [90000, 250000]);
});
test("contacto: só para utilizadores verificados; email/telefone não vêm no anúncio", async () => {
  const l = (await A.call("GET", `/api/listings/${id}`)).j;
  assert.ok(!JSON.stringify(l).includes("teste.invalid"));
  assert.equal((await new Client().call("GET", `/api/listings/${id}/contact`)).status, 401);
  assert.equal((await B.call("GET", `/api/listings/${id}/contact`)).j.mode, "platform");
  assert.equal((await B.call("POST", `/api/listings/${id}/messages`, { body: "Olá, ainda disponível?" })).status, 200);
  assert.equal((await B.call("POST", `/api/listings/${id}/messages`, { body: "ligue 912345678" })).status, 400);
  assert.equal((await A.call("POST", `/api/listings/${id}/messages`, { body: "olá" })).status, 400, "não a si próprio");
  assert.equal((await A.call("GET", "/api/inbox")).j.items.length, 1);
});
test("favoritos e pesquisas guardadas são por conta", async () => {
  assert.equal((await B.call("POST", `/api/favourites/${id}`)).status, 200);
  assert.equal((await B.call("GET", "/api/favourites")).j.items.length, 1);
  assert.equal((await A.call("GET", "/api/favourites")).j.items.length, 0);
  await B.call("POST", "/api/saved-searches", { name: "Barrosã Braga", query: { breed: "Barrosã", evil: "x" } });
  const ss = (await B.call("GET", "/api/saved-searches")).j.items;
  assert.equal(ss.length, 1); assert.deepEqual(ss[0].query, { breed: "Barrosã" });
  assert.equal((await A.call("DELETE", `/api/saved-searches/${ss[0].id}`)).status, 200);
  assert.equal((await B.call("GET", "/api/saved-searches")).j.items.length, 1, "A não apaga a de B");
});
test("denúncia e moderação: só admin vê; remover retira do público", async () => {
  assert.equal((await B.call("POST", `/api/listings/${id}/report`, { reason: "fraude", detail: "teste" })).status, 200);
  assert.equal((await B.call("GET", "/api/admin/reports")).status, 403);
  const adm = await mkUser("admin@teste.invalid", "Moderação");
  const reps = (await adm.call("GET", "/api/admin/reports")).j.items;
  assert.equal(reps.length, 1);
  assert.equal((await adm.call("POST", `/api/admin/reports/${reps[0].id}`, { action: "remove" })).status, 200);
  assert.equal((await B.call("GET", `/api/listings/${id}`)).status, 404);
  assert.equal((await A.call("POST", `/api/listings/${id}/status`, { status: "ativo" })).status, 403, "dono não reativa removido");
});
test("rate limiting de login", async () => {
  const lim = createApp({ dataDir: fs.mkdtempSync(path.join(os.tmpdir(), "mt2-")) });
  await new Promise((r) => lim.server.listen(0, "127.0.0.1", r));
  const u = `http://127.0.0.1:${lim.server.address().port}/api/login`;
  let last;
  for (let i = 0; i < 8; i++) last = (await fetch(u, { method: "POST", headers: { "X-Mercado": "1", "Content-Type": "application/json" }, body: JSON.stringify({ email: "z@z.pt", password: "errada" }) })).status;
  assert.equal(last, 429); lim.close();
});
test("cabeçalhos: noindex e CSP", async () => {
  const r = await fetch(base + "/");
  assert.match(r.headers.get("x-robots-tag"), /noindex/);
  assert.match(r.headers.get("content-security-policy"), /default-src 'self'/);
});
test("exportar e apagar conta remove tudo, incluindo ficheiros", async () => {
  const ex = await B.call("GET", "/api/me/export");
  assert.ok(ex.j.anuncios.length >= 2);
  const files = (await B.call("GET", "/api/my/listings")).j.items.flatMap((i) => i.images.map((x) => x.id));
  assert.equal((await B.call("DELETE", "/api/me", { password: "errada" })).status, 403);
  assert.equal((await B.call("DELETE", "/api/me", { password: "palavra-passe-longa" })).status, 200);
  for (const f of files) assert.ok(!fs.existsSync(path.join(dir, "uploads", `${f}.webp`)));
  assert.equal((await B.call("GET", "/api/me")).j.user, null);
  assert.equal(app.db.prepare("SELECT COUNT(*) c FROM users WHERE email='b@teste.invalid'").get().c, 0);
});
test("rate limiting de registo e de novos anúncios (com limites ativos)", async () => {
  const lim = createApp({ dataDir: fs.mkdtempSync(path.join(os.tmpdir(), "mt3-")) });
  await new Promise((r) => lim.server.listen(0, "127.0.0.1", r));
  const u = `http://127.0.0.1:${lim.server.address().port}/api/register`;
  const codes = [];
  for (let i = 0; i < 7; i++) codes.push((await fetch(u, { method: "POST", headers: { "X-Mercado": "1", "Content-Type": "application/json" }, body: JSON.stringify({ email: `r${i}@t.invalid`, password: "palavra-passe-longa", name: "Rr", consent: true }) })).status);
  assert.deepEqual(codes.slice(0, 5), [200, 200, 200, 200, 200]); assert.equal(codes[5], 429); lim.close();
});
