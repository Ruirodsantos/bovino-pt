// Dados 100% sintéticos para o ambiente de teste. Imagens geradas (não são fotografias de animais reais).
import path from "node:path";
import fs from "node:fs";
import crypto from "node:crypto";
import sharp from "sharp";
import { createApp, RACAS } from "./server.mjs";
const HERE = path.dirname(new URL(import.meta.url).pathname);
export async function seed(dataDir) {
  const app = createApp({ dataDir, rate: false }); const db = app.db;
  const pw = (p) => { const salt = crypto.randomBytes(16).toString("hex"); return [salt, crypto.scryptSync(p, salt, 64).toString("hex")]; };
  const user = (email, name, admin = 0, district = null) => { const [s, h] = pw("teste-teste-123"); return Number(db.prepare("INSERT INTO users(email,name,salt,pw_hash,verified,is_admin,created,consent_at,district) VALUES(?,?,?,?,1,?,?,?,?)").run(email, name, s, h, admin, Date.now(), Date.now(), district).lastInsertRowid); };
  const A = user("vendedor@teste.invalid", "Vendedor Fictício", 0, "Bragança"), B = user("comprador@teste.invalid", "Comprador Fictício", 0, "Braga"); user("admin@teste.invalid", "Moderação Fictícia", 1);
  const hues = [95, 80, 110, 70, 120, 60, 100];
  async function pic(breed, i, tone) {
    const hue = hues[i % hues.length], c = `hsl(${hue},35%,${tone}%)`;
    const coats = ["#8a4b2a", "#2b2420", "#c9a36b", "#6e4a34", "#b57a4a"]; const coat = coats[(breed.length + i) % coats.length];
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1200" viewBox="0 0 1600 1200"><defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#cfe3f0"/><stop offset="1" stop-color="#f1ead6"/></linearGradient></defs><rect width="1600" height="1200" fill="url(#s)"/><ellipse cx="500" cy="860" rx="1100" ry="260" fill="${c}"/><ellipse cx="1250" cy="920" rx="900" ry="220" fill="hsl(${hue + 10},30%,${tone - 8}%)"/><g fill="${coat}"><ellipse cx="780" cy="720" rx="260" ry="130"/><rect x="560" y="780" width="36" height="160" rx="12"/><rect x="640" y="790" width="36" height="150" rx="12"/><rect x="900" y="790" width="36" height="150" rx="12"/><rect x="980" y="780" width="36" height="160" rx="12"/><ellipse cx="1060" cy="650" rx="70" ry="52"/><ellipse cx="1130" cy="680" rx="62" ry="44"/><rect x="1035" y="585" width="12" height="46" rx="6"/><rect x="1095" y="590" width="12" height="40" rx="6"/></g><rect x="0" y="1090" width="1600" height="110" fill="#000a"/><text x="800" y="1160" font-family="sans-serif" font-size="46" font-weight="700" fill="#fff" text-anchor="middle">EXEMPLO FICTÍCIO · ${breed.replace(/&/g, "")} · imagem gerada</text></svg>`;
    const id = crypto.randomBytes(16).toString("base64url");
    await sharp(Buffer.from(svg)).webp({ quality: 80 }).toFile(path.join(dataDir, "uploads", `${id}.webp`)); return id;
  }
  const items = [
    [A,"Mirandesa","fêmea",30,480,2,"carne","extensivo",1,"Bragança","Miranda do Douro","head",1500,1],
    [A,"Barrosã","macho",9,310,4,"carne","extensivo",1,"Braga","Montalegre","head",1100,0],
    [A,"Arouquesa","fêmea",42,560,1,"mista","semi-extensivo",1,"Viseu","Arouca","head",2200,1],
    [A,"Maronesa","fêmea",60,520,3,"carne","extensivo",0,"Vila Real","Montalegre","lot",6500,1],
    [A,"Alentejana","macho",14,420,6,"carne","extensivo",1,"Évora","Évora","head",1350,0],
    [A,"Cachena","fêmea",36,330,2,"carne","extensivo",1,"Viana do Castelo","Arcos de Valdevez","head",1700,0],
    [B,"Mertolenga","macho",20,470,2,"carne","extensivo",1,"Beja","Mértola","head",1600,1],
    [B,"Ramo Grande","fêmea",48,540,1,"mista","semi-extensivo",1,"R.A. Açores","Terceira","request",null,0],
    [B,"Preta","fêmea",30,500,2,"carne","extensivo",0,"Setúbal","Alcácer do Sal","head",1450,1],
    [B,"Cruzado","macho",10,350,12,"carne","intensivo",0,"Santarém","Coruche","lot",14000,1],
    [B,"Marinhoa","fêmea",40,480,1,"mista","semi-extensivo",1,"Leiria","Marinha Grande","head",1900,0],
    [B,"Outra raça pura","fêmea",28,610,5,"leite","intensivo",0,"Aveiro","Ílhavo","head",1800,1],
    [A,"Minhota","macho",12,380,3,"carne","semi-extensivo",1,"Braga","Vieira do Minho","head",1250,1],
    [A,"Jarmelista","fêmea",34,430,2,"carne","extensivo",1,"Guarda","Pinhel","head",1550,0],
  ];
  let n = 0;
  for (const [u, breed, sex, age, w, qty, apt, reg, hb, dist, mun, pm, price, neg] of items) {
    const r = db.prepare("INSERT INTO listings(user_id,kind,breed,sex,age_months,weight,weight_unit,qty,aptitude,regime,herdbook,health,district,municipality,price_mode,price_cents,negotiable,description,contact_mode,status,synthetic,created,updated) VALUES(?,?,?,?,?,?,'kg',?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?)")
      .run(u, "sell", breed, sex, age, w, qty, apt, reg, hb, "não declarado", dist, mun, pm, price ? price * 100 : null, neg, `ANÚNCIO FICTÍCIO para testes. ${qty > 1 ? "Lote de " + qty + " animais" : "Um animal"} criado em regime ${reg}; informação meramente ilustrativa.`, "platform", "ativo", Date.now() - n * 3600e3 * 7, Date.now());
    const id = Number(r.lastInsertRowid);
    for (let k = 0; k < 3; k++) db.prepare("INSERT INTO images(id,listing_id,pos) VALUES(?,?,?)").run(await pic(breed, n + k, 52 + k * 4), id, k);
    n++;
  }
  db.prepare("INSERT INTO listings(user_id,kind,breed,sex,age_months,weight,weight_unit,qty,aptitude,regime,herdbook,health,district,municipality,price_mode,price_cents,negotiable,description,contact_mode,status,synthetic,created,updated) VALUES(?,'wanted','Barrosã','fêmea',24,NULL,'kg',2,'reprodução','extensivo',1,'não declarado','Braga','Barcelos','request',NULL,0,'PROCURA FICTÍCIA para testes.','platform','ativo',1,?,?)").run(B, Date.now(), Date.now());
  const wid = Number(db.prepare("SELECT MAX(id) m FROM listings").get().m); db.prepare("INSERT INTO images(id,listing_id,pos) VALUES(?,?,0)").run(await pic("Procura Barrosã", 3, 56), wid);
  app.close(); return { vendedor: "vendedor@teste.invalid", comprador: "comprador@teste.invalid", admin: "admin@teste.invalid", password: "teste-teste-123" };
}
if (process.argv[1] === new URL(import.meta.url).pathname) {
  const dir = process.env.MERCADO_DATA || path.join(HERE, ".data"); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(path.join(dir, "uploads"), { recursive: true });
  console.log(await seed(dir));
}
