// Mercado de bovinos — AMBIENTE DE TESTE PRIVADO (dados sintéticos).
// Node 22: node:http + node:sqlite + node:crypto. Só arranca com MERCADO_TEST=1 e só em 127.0.0.1.
// Nunca faz parte do build público (Astro/GitHub Pages). Ver docs/mercado-privado.md.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const RACAS = ["Alentejana","Algarvia","Arouquesa","Barrosã","Brava de Lide","Brava dos Açores","Cachena","Catrina","Garvonesa","Jarmelista","Marinhoa","Maronesa","Mertolenga","Minhota","Mirandesa","Preta","Ramo Grande","Outra raça pura","Cruzado"];
export const DISTRITOS = ["Aveiro","Beja","Braga","Bragança","Castelo Branco","Coimbra","Évora","Faro","Guarda","Leiria","Lisboa","Portalegre","Porto","Santarém","Setúbal","Viana do Castelo","Vila Real","Viseu","R.A. Açores","R.A. Madeira"];
const APTIDOES = ["carne","leite","mista","lide","trabalho","reprodução"];
const REGIMES = ["extensivo","semi-extensivo","intensivo","biológico"];
const SAUDE = ["não declarado","indemne (declarado pelo anunciante)","em verificação"];
const SEXOS = ["macho","fêmea","misto"];

export function createApp({ dataDir, adminEmail = "admin@teste.invalid", rate = true } = {}) {
  fs.mkdirSync(path.join(dataDir, "uploads"), { recursive: true });
  const db = new DatabaseSync(path.join(dataDir, "mercado.db"));
  db.exec(fs.readFileSync(path.join(HERE, "schema.sql"), "utf8"));
  const now = () => Date.now();
  const q = (sql, ...a) => db.prepare(sql).all(...a);
  const q1 = (sql, ...a) => db.prepare(sql).get(...a);
  const run = (sql, ...a) => db.prepare(sql).run(...a);
  const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");
  const rnd = (n = 24) => crypto.randomBytes(n).toString("base64url");

  // ---------- rate limiting (memória; num serviço real: Redis/edge) ----------
  const hits = new Map();
  function limited(key, max, windowMs) {
    if (!rate) return false;
    const t = now();
    const a = (hits.get(key) || []).filter((x) => t - x < windowMs);
    a.push(t); hits.set(key, a);
    return a.length > max;
  }

  // ---------- helpers ----------
  class HttpErr extends Error { constructor(s, m) { super(m); this.status = s; } }
  const bad = (m) => new HttpErr(400, m);
  const hashPw = (pw, salt = crypto.randomBytes(16).toString("hex")) => ({ salt, hash: crypto.scryptSync(pw, salt, 64).toString("hex") });
  const safeEq = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
  const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
  // identificadores de animais e contactos NÃO podem aparecer em texto livre
  const EARTAG = /\b(?:PT|ES|FR)?\s?\d{2}\s?\d{6,12}\b|\b[A-Z]{2}\s?\d{9,14}\b/i;
  const PHONE = /(?:\+?\d[\s.-]?){9,}/;
  const MAIL_IN_TEXT = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i;
  const URLRX = /https?:\/\/|www\./i;
  function cleanText(s, max, field) {
    s = String(s ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim();
    if (s.length > max) throw bad(`${field}: máximo ${max} caracteres`);
    if (EARTAG.test(s)) throw bad(`${field}: não inclua brincos/números de identificação completos`);
    if (PHONE.test(s) || MAIL_IN_TEXT.test(s)) throw bad(`${field}: não inclua telefones nem emails; use o contacto escolhido`);
    if (URLRX.test(s)) throw bad(`${field}: ligações externas não são permitidas`);
    return s;
  }
  const oneOf = (v, list, f) => { if (!list.includes(v)) throw bad(`${f} inválido`); return v; };
  const int = (v, f, min, max, opt = false) => {
    if ((v === null || v === undefined || v === "") && opt) return null;
    const n = Number(v);
    if (!Number.isFinite(n) || !Number.isInteger(n) || n < min || n > max) throw bad(`${f}: valor entre ${min} e ${max}`);
    return n;
  };

  function sessionUser(req) {
    const c = /(?:^|;\s*)sid=([\w-]+)/.exec(req.headers.cookie || "");
    if (!c) return null;
    const s = q1("SELECT * FROM sessions WHERE token_hash=? AND expires>?", sha(c[1]), now());
    if (!s) return null;
    const u = q1("SELECT * FROM users WHERE id=? AND status='ativo'", s.user_id);
    return u || null;
  }
  const pubUser = (u) => u && { id: u.id, name: u.name, verified: !!u.verified, admin: !!u.is_admin, district: u.district, since: u.created };
  const needAuth = (u) => { if (!u) throw new HttpErr(401, "Sessão necessária"); return u; };
  const needVerified = (u) => { needAuth(u); if (!u.verified) throw new HttpErr(403, "Confirme primeiro o email"); return u; };

  // ---------- listings ----------
  const imgs = (id) => q("SELECT id,pos FROM images WHERE listing_id=? ORDER BY pos", id).map((i) => ({ id: i.id, url: `/uploads/${i.id}.webp` }));
  function shape(l, viewer) {
    const owner = q1("SELECT id,name,district,created,verified FROM users WHERE id=?", l.user_id);
    return {
      id: l.id, kind: l.kind, breed: l.breed, sex: l.sex, ageMonths: l.age_months, weight: l.weight, weightUnit: l.weight_unit,
      weightBasis: "peso vivo declarado", qty: l.qty, aptitude: l.aptitude, regime: l.regime, herdbook: !!l.herdbook, health: l.health,
      district: l.district, municipality: l.municipality, priceCents: l.price_cents, priceMode: l.price_mode, negotiable: !!l.negotiable,
      description: l.description, contactMode: l.contact_mode, status: l.status, createdAt: l.created, updatedAt: l.updated,
      images: imgs(l.id), seller: { id: owner.id, name: owner.name, district: owner.district, since: owner.created, verified: !!owner.verified },
      fav: viewer ? !!q1("SELECT 1 x FROM favourites WHERE user_id=? AND listing_id=?", viewer.id, l.id) : false,
      mine: !!viewer && viewer.id === l.user_id,
      synthetic: !!l.synthetic,
    };
  }
  function validateListing(b) {
    const priceMode = oneOf(b.priceMode, ["head", "lot", "request"], "Tipo de preço");
    const kind = oneOf(b.kind, ["sell", "wanted"], "Tipo de anúncio");
    const out = {
      kind,
      breed: oneOf(b.breed, RACAS, "Raça"),
      sex: oneOf(b.sex, SEXOS, "Sexo"),
      age_months: int(b.ageMonths, "Idade (meses)", 0, 360),
      weight: int(b.weight, "Peso vivo", 1, 2500, true),
      weight_unit: oneOf(b.weightUnit || "kg", ["kg", "t"], "Unidade"),
      qty: int(b.qty, "Quantidade", 1, 1000),
      aptitude: oneOf(b.aptitude, APTIDOES, "Aptidão"),
      regime: oneOf(b.regime, REGIMES, "Regime"),
      herdbook: b.herdbook ? 1 : 0,
      health: oneOf(b.health || "não declarado", SAUDE, "Estado sanitário"),
      district: oneOf(b.district, DISTRITOS, "Distrito"),
      municipality: cleanText(b.municipality, 60, "Concelho/ilha"),
      price_mode: priceMode,
      price_cents: priceMode === "request" ? null : int(b.priceEuros, "Preço (€)", 1, 1000000) * 100,
      negotiable: b.negotiable ? 1 : 0,
      description: cleanText(b.description, 1500, "Descrição"),
      contact_mode: oneOf(b.contactMode || "platform", ["platform", "phone", "email"], "Contacto"),
    };
    if (!out.municipality) throw bad("Concelho/ilha obrigatório");
    if (out.weight_unit === "t" && out.weight > 3) throw bad("Peso em toneladas demasiado elevado");
    return out;
  }
  const FIELDS = ["kind","breed","sex","age_months","weight","weight_unit","qty","aptitude","regime","herdbook","health","district","municipality","price_mode","price_cents","negotiable","description","contact_mode"];
  function search(params, viewer) {
    const w = ["l.status='ativo'", "u.status='ativo'"], a = [];
    const eq = (col, v) => { if (v) { w.push(`${col}=?`); a.push(v); } };
    eq("l.breed", params.breed); eq("l.district", params.district); eq("l.sex", params.sex); eq("l.kind", params.kind); eq("l.aptitude", params.aptitude);
    const num = (col, v, op) => { if (v !== undefined && v !== "" && Number.isFinite(Number(v))) { w.push(`${col}${op}?`); a.push(Number(v)); } };
    num("l.age_months", params.ageMin, ">="); num("l.age_months", params.ageMax, "<=");
    num("l.weight", params.weightMin, ">="); num("l.weight", params.weightMax, "<=");
    num("l.price_cents", params.priceMin !== undefined && params.priceMin !== "" ? Number(params.priceMin) * 100 : undefined, ">=");
    num("l.price_cents", params.priceMax !== undefined && params.priceMax !== "" ? Number(params.priceMax) * 100 : undefined, "<=");
    num("l.qty", params.qtyMin, ">="); num("l.qty", params.qtyMax, "<=");
    if (params.q) { w.push("(l.description LIKE ? ESCAPE '\\' OR l.municipality LIKE ? ESCAPE '\\' OR l.breed LIKE ? ESCAPE '\\')"); const like = `%${String(params.q).slice(0, 60).replace(/[\\%_]/g, "\\$&")}%`; a.push(like, like, like); }
    const order = { new: "l.created DESC", price_asc: "l.price_cents IS NULL, l.price_cents ASC", price_desc: "l.price_cents DESC", weight_desc: "l.weight DESC", age_asc: "l.age_months ASC" }[params.sort] || "l.created DESC";
    const page = Math.max(1, Number(params.page) || 1), size = 12;
    const base = `FROM listings l JOIN users u ON u.id=l.user_id WHERE ${w.join(" AND ")}`;
    const total = q1(`SELECT COUNT(*) c ${base}`, ...a).c;
    const rows = q(`SELECT l.* ${base} ORDER BY ${order} LIMIT ${size} OFFSET ${(page - 1) * size}`, ...a);
    return { total, page, pages: Math.max(1, Math.ceil(total / size)), items: rows.map((r) => shape(r, viewer)) };
  }

  // ---------- imagens ----------
  async function storeImage(buf) {
    if (buf.length === 0 || buf.length > 8 * 1024 * 1024) throw bad("Imagem: máximo 8 MB");
    let meta;
    try { meta = await sharp(buf, { limitInputPixels: 50e6 }).metadata(); } catch { throw bad("Ficheiro de imagem inválido"); }
    if (!["jpeg", "png", "webp"].includes(meta.format)) throw bad("Só JPG, PNG ou WebP");
    if ((meta.width || 0) < 400 || (meta.height || 0) < 300) throw bad("Imagem demasiado pequena (mínimo 400×300)");
    const id = rnd(16);
    // re-codificação remove EXIF/GPS/ICC (sharp não preserva metadados por omissão) e qualquer payload escondido
    const out = await sharp(buf, { limitInputPixels: 50e6 }).rotate().resize({ width: 1800, height: 1800, fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
    fs.writeFileSync(path.join(dataDir, "uploads", `${id}.webp`), out);
    return id;
  }
  const rmImage = (id) => { try { fs.unlinkSync(path.join(dataDir, "uploads", `${id}.webp`)); } catch {} };

  // ---------- rotas ----------
  const routes = [];
  const R = (method, pattern, fn, opts = {}) => routes.push({ method, re: new RegExp("^" + pattern.replace(/:(\w+)/g, "(?<$1>[^/]+)") + "$"), fn, opts });
  const ownListing = (u, id) => {
    const l = q1("SELECT * FROM listings WHERE id=?", Number(id));
    if (!l) throw new HttpErr(404, "Anúncio não encontrado");
    if (l.user_id !== u.id && !u.is_admin) throw new HttpErr(403, "Sem permissão");
    return l;
  };

  R("GET", "/api/meta", () => ({ racas: RACAS, distritos: DISTRITOS, aptidoes: APTIDOES, regimes: REGIMES, saude: SAUDE, sexos: SEXOS, ambiente: "TESTE PRIVADO — dados sintéticos" }));

  R("POST", "/api/register", async ({ body, ip }) => {
    if (limited(`reg:${ip}`, 5, 3600e3)) throw new HttpErr(429, "Demasiados registos; tente mais tarde");
    const email = String(body.email || "").trim().toLowerCase();
    if (!EMAIL.test(email)) throw bad("Email inválido");
    const pw = String(body.password || "");
    if (pw.length < 10 || pw.length > 200) throw bad("Palavra-passe: 10 a 200 caracteres");
    if (!body.consent) throw bad("É necessário aceitar os termos e a política de privacidade");
    const name = cleanText(body.name, 40, "Nome público");
    if (name.length < 2) throw bad("Nome público demasiado curto");
    if (q1("SELECT 1 x FROM users WHERE email=?", email)) throw bad("Não foi possível criar a conta com estes dados");
    const { salt, hash } = hashPw(pw);
    const r = run("INSERT INTO users(email,name,salt,pw_hash,is_admin,created,consent_at,district) VALUES(?,?,?,?,?,?,?,?)", email, name, salt, hash, email === adminEmail ? 1 : 0, now(), now(), body.district && DISTRITOS.includes(body.district) ? body.district : null);
    const tok = rnd(24);
    run("INSERT INTO verify_tokens(token_hash,user_id,expires) VALUES(?,?,?)", sha(tok), r.lastInsertRowid, now() + 48 * 3600e3);
    run("INSERT INTO outbox(to_email,subject,body,created) VALUES(?,?,?,?)", email, "Confirme o seu email", `Abra para confirmar: /#/verificar/${tok}`, now());
    return { ok: true, message: "Conta criada. Confirme o email (em teste: ver a caixa de saída de desenvolvimento)." };
  });
  R("POST", "/api/verify", ({ body }) => {
    const t = q1("SELECT * FROM verify_tokens WHERE token_hash=? AND expires>?", sha(String(body.token || "")), now());
    if (!t) throw bad("Ligação inválida ou expirada");
    run("UPDATE users SET verified=1 WHERE id=?", t.user_id);
    run("DELETE FROM verify_tokens WHERE user_id=?", t.user_id);
    return { ok: true };
  });
  R("POST", "/api/login", ({ body, ip, res }) => {
    const email = String(body.email || "").trim().toLowerCase();
    if (limited(`login:${ip}`, 10, 900e3) || limited(`loginE:${email}`, 6, 900e3)) throw new HttpErr(429, "Demasiadas tentativas; aguarde 15 minutos");
    const u = q1("SELECT * FROM users WHERE email=? AND status='ativo'", email);
    const calc = hashPw(String(body.password || ""), u ? u.salt : "0".repeat(32)).hash; // custo igual com/sem utilizador
    if (!u || !safeEq(calc, u.pw_hash)) throw new HttpErr(401, "Email ou palavra-passe incorretos");
    const tok = rnd(32);
    run("INSERT INTO sessions(token_hash,user_id,expires) VALUES(?,?,?)", sha(tok), u.id, now() + 7 * 86400e3);
    res.setHeader("Set-Cookie", `sid=${tok}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${7 * 86400}`);
    return { user: pubUser(u) };
  });
  R("POST", "/api/logout", ({ req, res }) => {
    const c = /(?:^|;\s*)sid=([\w-]+)/.exec(req.headers.cookie || "");
    if (c) run("DELETE FROM sessions WHERE token_hash=?", sha(c[1]));
    res.setHeader("Set-Cookie", "sid=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0");
    return { ok: true };
  });
  R("GET", "/api/me", ({ user }) => ({ user: pubUser(user) }));
  R("PATCH", "/api/me", ({ user, body }) => {
    needAuth(user);
    const name = cleanText(body.name ?? user.name, 40, "Nome público");
    const district = body.district && DISTRITOS.includes(body.district) ? body.district : null;
    const phone = body.phone ? String(body.phone).replace(/[^\d+ ]/g, "").slice(0, 20) : null;
    run("UPDATE users SET name=?,district=?,phone=? WHERE id=?", name, district, phone, user.id);
    return { ok: true };
  });
  R("GET", "/api/me/export", ({ user }) => {
    needAuth(user);
    const u = q1("SELECT id,email,name,district,phone,created,consent_at FROM users WHERE id=?", user.id);
    return { conta: u, anuncios: q("SELECT * FROM listings WHERE user_id=?", user.id), favoritos: q("SELECT listing_id FROM favourites WHERE user_id=?", user.id), pesquisas: q("SELECT name,query FROM saved_searches WHERE user_id=?", user.id), mensagens: q("SELECT listing_id,body,created FROM messages WHERE from_id=?", user.id), denuncias: q("SELECT listing_id,reason,created FROM reports WHERE reporter_id=?", user.id) };
  });
  R("DELETE", "/api/me", ({ user, body, res }) => {
    needAuth(user);
    const calc = hashPw(String(body.password || ""), user.salt).hash;
    if (!safeEq(calc, user.pw_hash)) throw new HttpErr(403, "Palavra-passe incorreta");
    for (const i of q("SELECT i.id FROM images i JOIN listings l ON l.id=i.listing_id WHERE l.user_id=?", user.id)) rmImage(i.id);
    run("DELETE FROM images WHERE listing_id IN (SELECT id FROM listings WHERE user_id=?)", user.id);
    for (const t of ["favourites", "saved_searches", "sessions", "verify_tokens"]) run(`DELETE FROM ${t} WHERE user_id=?`, user.id);
    run("DELETE FROM favourites WHERE listing_id IN (SELECT id FROM listings WHERE user_id=?)", user.id);
    run("DELETE FROM messages WHERE from_id=? OR to_id=?", user.id, user.id);
    run("DELETE FROM reports WHERE reporter_id=? OR listing_id IN (SELECT id FROM listings WHERE user_id=?)", user.id, user.id);
    run("DELETE FROM listings WHERE user_id=?", user.id);
    run("DELETE FROM users WHERE id=?", user.id);
    res.setHeader("Set-Cookie", "sid=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0");
    return { ok: true };
  });

  R("GET", "/api/listings", ({ query, user }) => search(query, user));
  R("GET", "/api/listings/:id", ({ params, user }) => {
    const l = q1("SELECT * FROM listings WHERE id=?", Number(params.id));
    if (!l) throw new HttpErr(404, "Anúncio não encontrado");
    const mine = user && (user.id === l.user_id || user.is_admin);
    if (l.status !== "ativo" && l.status !== "vendido" && !mine) throw new HttpErr(404, "Anúncio não encontrado");
    if (l.status === "removido" && !mine) throw new HttpErr(404, "Anúncio não encontrado");
    return shape(l, user);
  });
  R("GET", "/api/my/listings", ({ user }) => { needAuth(user); return { items: q("SELECT * FROM listings WHERE user_id=? AND status!='removido' ORDER BY updated DESC", user.id).map((l) => shape(l, user)) }; });
  R("POST", "/api/listings", ({ user, body, ip }) => {
    needVerified(user);
    if (limited(`new:${user.id}`, 10, 3600e3)) throw new HttpErr(429, "Limite de novos anúncios por hora");
    const v = validateListing(body);
    const r = run(`INSERT INTO listings(user_id,${FIELDS.join(",")},status,created,updated) VALUES(?,${FIELDS.map(() => "?").join(",")},'rascunho',?,?)`, user.id, ...FIELDS.map((f) => v[f]), now(), now());
    return { id: Number(r.lastInsertRowid) };
  });
  R("PUT", "/api/listings/:id", ({ user, body, params }) => {
    needVerified(user);
    const l = ownListing(user, params.id);
    const v = validateListing(body);
    run(`UPDATE listings SET ${FIELDS.map((f) => `${f}=?`).join(",")},updated=? WHERE id=?`, ...FIELDS.map((f) => v[f]), now(), l.id);
    return { ok: true };
  });
  R("POST", "/api/listings/:id/status", ({ user, body, params }) => {
    needVerified(user);
    const l = ownListing(user, params.id);
    const to = oneOf(body.status, ["ativo", "pausado", "vendido", "retirado"], "Estado");
    if (to === "ativo") {
      if (l.status === "removido") throw new HttpErr(403, "Anúncio removido pela moderação");
      if (imgs(l.id).length < 1) throw bad("Adicione pelo menos 1 fotografia antes de publicar");
    }
    run("UPDATE listings SET status=?,updated=? WHERE id=?", to, now(), l.id);
    return { ok: true };
  });
  R("DELETE", "/api/listings/:id", ({ user, params }) => {
    needVerified(user);
    const l = ownListing(user, params.id);
    for (const i of imgs(l.id)) rmImage(i.id);
    run("DELETE FROM images WHERE listing_id=?", l.id); run("DELETE FROM favourites WHERE listing_id=?", l.id);
    run("DELETE FROM messages WHERE listing_id=?", l.id); run("DELETE FROM reports WHERE listing_id=?", l.id);
    run("DELETE FROM listings WHERE id=?", l.id);
    return { ok: true };
  });
  R("POST", "/api/listings/:id/images", async ({ user, params, rawBody, ip }) => {
    needVerified(user);
    if (limited(`img:${user.id}`, 40, 3600e3)) throw new HttpErr(429, "Limite de uploads por hora");
    const l = ownListing(user, params.id);
    if (imgs(l.id).length >= 8) throw bad("Máximo 8 fotografias");
    const id = await storeImage(rawBody);
    const pos = (q1("SELECT COALESCE(MAX(pos),-1)+1 p FROM images WHERE listing_id=?", l.id)).p;
    run("INSERT INTO images(id,listing_id,pos) VALUES(?,?,?)", id, l.id, pos);
    run("UPDATE listings SET updated=? WHERE id=?", now(), l.id);
    return { id, url: `/uploads/${id}.webp` };
  }, { raw: true });
  R("PUT", "/api/listings/:id/images/order", ({ user, params, body }) => {
    needVerified(user);
    const l = ownListing(user, params.id);
    const have = imgs(l.id).map((i) => i.id), want = Array.isArray(body.order) ? body.order : [];
    if (want.length !== have.length || !want.every((x) => have.includes(x))) throw bad("Ordem inválida");
    want.forEach((id, i) => run("UPDATE images SET pos=? WHERE id=?", i, id)); // primeira = capa
    return { ok: true };
  });
  R("DELETE", "/api/listings/:id/images/:img", ({ user, params }) => {
    needVerified(user);
    const l = ownListing(user, params.id);
    const im = q1("SELECT * FROM images WHERE id=? AND listing_id=?", params.img, l.id);
    if (!im) throw new HttpErr(404, "Imagem não encontrada");
    run("DELETE FROM images WHERE id=?", im.id); rmImage(im.id);
    return { ok: true };
  });
  R("GET", "/api/listings/:id/contact", ({ user, params }) => {
    needVerified(user);
    const l = q1("SELECT * FROM listings WHERE id=? AND status='ativo'", Number(params.id));
    if (!l) throw new HttpErr(404, "Anúncio não encontrado");
    if (limited(`ct:${user.id}`, 30, 3600e3)) throw new HttpErr(429, "Limite de pedidos de contacto");
    const o = q1("SELECT email,phone FROM users WHERE id=?", l.user_id);
    if (l.contact_mode === "phone" && o.phone) return { mode: "phone", value: o.phone };
    if (l.contact_mode === "email") return { mode: "email", value: o.email };
    return { mode: "platform" };
  });
  R("POST", "/api/listings/:id/messages", ({ user, params, body }) => {
    needVerified(user);
    if (limited(`msg:${user.id}`, 20, 3600e3)) throw new HttpErr(429, "Limite de mensagens por hora");
    const l = q1("SELECT * FROM listings WHERE id=? AND status='ativo'", Number(params.id));
    if (!l) throw new HttpErr(404, "Anúncio não encontrado");
    if (l.user_id === user.id) throw bad("Não pode enviar mensagem a si próprio");
    const text = cleanText(body.body, 800, "Mensagem");
    if (text.length < 2) throw bad("Mensagem vazia");
    run("INSERT INTO messages(listing_id,from_id,to_id,body,created) VALUES(?,?,?,?,?)", l.id, user.id, l.user_id, text, now());
    return { ok: true };
  });
  R("GET", "/api/inbox", ({ user }) => {
    needAuth(user);
    return { items: q("SELECT m.id,m.listing_id,m.body,m.created,m.from_id,m.to_id,u.name from_name FROM messages m JOIN users u ON u.id=m.from_id WHERE m.to_id=? OR m.from_id=? ORDER BY m.created DESC LIMIT 100", user.id, user.id) };
  });

  R("GET", "/api/favourites", ({ user }) => { needAuth(user); return { items: q("SELECT l.* FROM favourites f JOIN listings l ON l.id=f.listing_id WHERE f.user_id=? AND l.status IN ('ativo','vendido')", user.id).map((l) => shape(l, user)) }; });
  R("POST", "/api/favourites/:id", ({ user, params }) => {
    needAuth(user);
    const l = q1("SELECT id FROM listings WHERE id=? AND status IN ('ativo','vendido')", Number(params.id));
    if (!l) throw new HttpErr(404, "Anúncio não encontrado");
    run("INSERT OR IGNORE INTO favourites(user_id,listing_id) VALUES(?,?)", user.id, l.id);
    return { ok: true };
  });
  R("DELETE", "/api/favourites/:id", ({ user, params }) => { needAuth(user); run("DELETE FROM favourites WHERE user_id=? AND listing_id=?", user.id, Number(params.id)); return { ok: true }; });

  R("GET", "/api/saved-searches", ({ user }) => { needAuth(user); return { items: q("SELECT id,name,query FROM saved_searches WHERE user_id=?", user.id).map((s) => ({ ...s, query: JSON.parse(s.query) })) }; });
  R("POST", "/api/saved-searches", ({ user, body }) => {
    needAuth(user);
    if (q1("SELECT COUNT(*) c FROM saved_searches WHERE user_id=?", user.id).c >= 20) throw bad("Máximo 20 pesquisas guardadas");
    const name = cleanText(body.name, 50, "Nome");
    const allowed = ["breed", "district", "sex", "kind", "aptitude", "ageMin", "ageMax", "weightMin", "weightMax", "priceMin", "priceMax", "qtyMin", "qtyMax", "q", "sort"];
    const qq = Object.fromEntries(Object.entries(body.query || {}).filter(([k, v]) => allowed.includes(k) && v !== "" && typeof v !== "object").map(([k, v]) => [k, String(v).slice(0, 60)]));
    run("INSERT INTO saved_searches(user_id,name,query) VALUES(?,?,?)", user.id, name || "Pesquisa", JSON.stringify(qq));
    return { ok: true };
  });
  R("DELETE", "/api/saved-searches/:id", ({ user, params }) => { needAuth(user); run("DELETE FROM saved_searches WHERE id=? AND user_id=?", Number(params.id), user.id); return { ok: true }; });

  R("POST", "/api/listings/:id/report", ({ user, params, body }) => {
    needVerified(user);
    if (limited(`rep:${user.id}`, 10, 3600e3)) throw new HttpErr(429, "Limite de denúncias");
    const l = q1("SELECT id FROM listings WHERE id=?", Number(params.id));
    if (!l) throw new HttpErr(404, "Anúncio não encontrado");
    const reason = oneOf(body.reason, ["fraude", "animal-inexistente", "conteudo-impróprio", "dados-pessoais", "outro"], "Motivo");
    run("INSERT INTO reports(listing_id,reporter_id,reason,detail,created) VALUES(?,?,?,?,?)", l.id, user.id, reason, cleanText(body.detail || "", 500, "Detalhe"), now());
    return { ok: true };
  });

  const needAdmin = (u) => { needAuth(u); if (!u.is_admin) throw new HttpErr(403, "Apenas moderação"); };
  R("GET", "/api/admin/reports", ({ user }) => { needAdmin(user); return { items: q("SELECT r.*, l.breed, l.status, l.user_id seller_id FROM reports r JOIN listings l ON l.id=r.listing_id WHERE r.resolved=0 ORDER BY r.created DESC") }; });
  R("POST", "/api/admin/reports/:id", ({ user, params, body }) => {
    needAdmin(user);
    const r = q1("SELECT * FROM reports WHERE id=?", Number(params.id));
    if (!r) throw new HttpErr(404, "Denúncia não encontrada");
    const action = oneOf(body.action, ["dismiss", "remove", "suspend-user"], "Ação");
    if (action === "remove" || action === "suspend-user") run("UPDATE listings SET status='removido',updated=? WHERE id=?", now(), r.listing_id);
    if (action === "suspend-user") { const l = q1("SELECT user_id FROM listings WHERE id=?", r.listing_id); run("UPDATE users SET status='suspenso' WHERE id=? AND is_admin=0", l.user_id); run("DELETE FROM sessions WHERE user_id=?", l.user_id); }
    run("UPDATE reports SET resolved=1,resolution=? WHERE id=?", action, r.id);
    return { ok: true };
  });
  R("GET", "/api/dev/outbox", ({ user }) => ({ items: q("SELECT to_email,subject,body,created FROM outbox ORDER BY id DESC LIMIT 20") }));

  // ---------- servidor ----------
  const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".webp": "image/webp", ".svg": "image/svg+xml" };
  const SEC = {
    "X-Robots-Tag": "noindex, nofollow, noarchive", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "X-Frame-Options": "DENY",
    "Content-Security-Policy": "default-src 'self'; img-src 'self' data: blob:; style-src 'self'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  };
  const readBody = (req, max) => new Promise((ok, ko) => {
    const parts = []; let n = 0;
    req.on("data", (c) => { n += c.length; if (n > max) { ko(new HttpErr(413, "Pedido demasiado grande")); req.destroy(); } else parts.push(c); });
    req.on("end", () => ok(Buffer.concat(parts))); req.on("error", ko);
  });

  const server = http.createServer(async (req, res) => {
    for (const [k, v] of Object.entries(SEC)) res.setHeader(k, v);
    const url = new URL(req.url, "http://localhost");
    const ip = req.socket.remoteAddress || "?";
    const send = (status, obj) => { res.statusCode = status; res.setHeader("Content-Type", "application/json; charset=utf-8"); res.setHeader("Cache-Control", "no-store"); res.end(JSON.stringify(obj)); };
    try {
      if (url.pathname.startsWith("/api/")) {
        const mutating = !["GET", "HEAD"].includes(req.method);
        if (mutating) { // CSRF: cabeçalho personalizado + Origin do próprio servidor
          if (req.headers["x-mercado"] !== "1") throw new HttpErr(403, "Pedido recusado");
          const o = req.headers.origin; if (o && new URL(o).host !== req.headers.host) throw new HttpErr(403, "Origem recusada");
        }
        if (limited(`all:${ip}`, 600, 60e3)) throw new HttpErr(429, "Demasiados pedidos");
        let route, params;
        for (const r of routes) { if (r.method !== req.method) continue; const m = r.re.exec(url.pathname); if (m) { route = r; params = m.groups || {}; break; } }
        if (!route) throw new HttpErr(404, "Não encontrado");
        const user = sessionUser(req);
        let body = {}, rawBody = null;
        if (mutating) {
          if (route.opts.raw) rawBody = await readBody(req, 9 * 1024 * 1024);
          else { const b = await readBody(req, 64 * 1024); if (b.length) { try { body = JSON.parse(b.toString("utf8")); } catch { throw bad("JSON inválido"); } } if (typeof body !== "object" || body === null || Array.isArray(body)) throw bad("Corpo inválido"); }
        }
        const out = await route.fn({ req, res, user, params, query: Object.fromEntries(url.searchParams), body, rawBody, ip });
        return send(200, out);
      }
      if (url.pathname.startsWith("/uploads/")) {
        const f = path.join(dataDir, "uploads", path.basename(url.pathname));
        if (!/^[\w-]+\.webp$/.test(path.basename(f)) || !fs.existsSync(f)) { res.statusCode = 404; return res.end(); }
        res.setHeader("Content-Type", "image/webp"); res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
        return fs.createReadStream(f).pipe(res);
      }
      const rel = url.pathname === "/" ? "index.html" : path.basename(url.pathname);
      const f = path.join(HERE, "public", rel);
      if (!fs.existsSync(f) || !MIME[path.extname(f)]) { res.statusCode = 404; return res.end("Não encontrado"); }
      res.setHeader("Content-Type", MIME[path.extname(f)]);
      res.end(fs.readFileSync(f));
    } catch (e) {
      if (e instanceof HttpErr) return send(e.status, { error: e.message });
      console.error(e);
      send(500, { error: "Erro interno" });
    }
  });
  return { server, db, close: () => { server.closeAllConnections?.(); server.close(); try { db.close(); } catch {} } };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.env.MERCADO_TEST !== "1") { console.error("Recusado: defina MERCADO_TEST=1 (ambiente de teste privado)."); process.exit(1); }
  const port = Number(process.env.PORT || 4400);
  const dataDir = process.env.MERCADO_DATA || path.join(HERE, ".data");
  const app = createApp({ dataDir });
  app.server.listen(port, "127.0.0.1", () => console.log(`Mercado TESTE em http://127.0.0.1:${port}/ (apenas local, noindex)`));
}
