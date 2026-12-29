// SPA sem dependências. Nenhum dado de utilizador entra via innerHTML: tudo é textContent/atributos.
const $ = (s, r = document) => r.querySelector(s);
function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v == null) continue;
    if (k === "style") { for (const d of String(v).split(";")) { const [a, b] = d.split(":"); if (b) e.style.setProperty(a.trim(), b.trim()); } } else if (k === "class") e.className = v; else if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else if (k === "value") e.value = v; else e.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
}
let me = null, meta = null;
async function api(method, url, body, raw) {
  const o = { method, headers: { "X-Mercado": "1" } };
  if (body && !raw) { o.headers["Content-Type"] = "application/json"; o.body = JSON.stringify(body); } else if (raw) o.body = body;
  const r = await fetch(url, o); let j = {}; try { j = await r.json(); } catch {}
  if (!r.ok) { const e = new Error(j.error || "Erro"); e.status = r.status; throw e; }
  return j;
}
const eur = (c) => new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(c / 100);
const priceTxt = (l) => l.priceMode === "request" ? "Preço sob consulta" : `${eur(l.priceCents)} ${l.priceMode === "head" ? "/ cabeça" : "/ lote"}${l.negotiable ? " · negociável" : ""}`;
const ageTxt = (m) => m < 24 ? `${m} meses` : `${(m / 12).toFixed(m % 12 ? 1 : 0).replace(".", ",")} anos`;
const wTxt = (l) => l.weight ? `${l.weight} ${l.weightUnit} (peso vivo declarado)` : "não indicado";
const msg = (cls, t) => h("p", { class: cls, role: cls === "err" ? "alert" : "status" }, t);

async function refreshMe() { me = (await api("GET", "/api/me")).user; nav(); }
function nav() {
  const n = $("#nav"); n.replaceChildren();
  const L = (t, hash, cls = "") => h("a", { class: "btn sm " + cls, href: hash }, t);
  n.append(L("Anúncios", "#/"), L("Publicar", "#/publicar", "pri"));
  if (me) {
    n.append(L("Os meus", "#/meus"), L("Favoritos", "#/favoritos"), L("Pesquisas", "#/pesquisas"), L("Mensagens", "#/mensagens"), L("Perfil", "#/perfil"));
    if (me.admin) n.append(L("Moderação", "#/moderacao"));
    n.append(h("button", { class: "btn sm", onclick: async () => { await api("POST", "/api/logout"); me = null; nav(); location.hash = "#/"; } }, `Sair (${me.name})`));
  } else n.append(L("Entrar", "#/conta/entrar"), L("Criar conta", "#/conta/registar"));
  n.append(L("Caixa de saída (dev)", "#/dev"));
}
const sel = (name, opts, val, any) => h("select", { name, id: "f-" + name }, any ? h("option", { value: "" }, any) : null, opts.map((o) => h("option", { value: o, selected: o === val }, o)));
const field = (label, input, id) => h("div", {}, h("label", { for: id }, label), input);

// ---------- cards / lista ----------
function card(l, onFav) {
  const cover = l.images[0];
  const a = h("a", { class: "card", href: `#/anuncio/${l.id}`, "aria-label": `${l.breed}, ${priceTxt(l)}` },
    h("div", { class: "ph" }, cover ? h("img", { src: cover.url, alt: `Fotografia do anúncio: ${l.breed}`, loading: "lazy" }) : null),
    h("div", { class: "bd" },
      h("div", {}, l.kind === "wanted" ? h("span", { class: "tag want" }, "Procura-se") : null, l.status === "vendido" ? h("span", { class: "tag sold" }, "Vendido") : null, l.synthetic ? h("span", { class: "tag syn" }, "Fictício") : null),
      h("h3", {}, `${l.qty > 1 ? l.qty + "× " : ""}${l.breed}`),
      h("div", { class: "price" }, priceTxt(l)),
      h("div", { class: "meta" }, `${l.sex} · ${ageTxt(l.ageMonths)} · ${l.weight ? l.weight + " " + l.weightUnit : "peso n/i"}`),
      h("div", { class: "meta" }, `${l.municipality}, ${l.district}`)));
  const wrap = h("div", { style: "position:relative" }, a);
  if (me) wrap.append(h("button", { class: "fav", "aria-pressed": String(l.fav), "aria-label": l.fav ? "Remover dos favoritos" : "Guardar nos favoritos", onclick: async (e) => { e.preventDefault(); await api(l.fav ? "DELETE" : "POST", `/api/favourites/${l.id}`); l.fav = !l.fav; onFav?.(); route(); } }, l.fav ? "♥" : "♡"));
  return wrap;
}
const FKEYS = ["kind", "breed", "district", "sex", "aptitude", "ageMin", "ageMax", "weightMin", "weightMax", "priceMin", "priceMax", "qtyMin", "q", "sort"];
async function viewList(qs) {
  const p = Object.fromEntries(new URLSearchParams(qs));
  const app = $("#app"); app.replaceChildren(h("h1", {}, "Bovinos à venda em Portugal"), h("p", { class: "meta" }, "Anúncios classificados com contacto direto. Não há intermediação de animais, pagamentos nem transporte."));
  const f = h("form", { class: "filters", "aria-label": "Filtros", onsubmit: (e) => { e.preventDefault(); const d = new FormData(f); const u = new URLSearchParams(); for (const k of FKEYS) if (d.get(k)) u.set(k, d.get(k)); location.hash = "#/?" + u; } },
    field("Pesquisar", h("input", { name: "q", id: "f-q", value: p.q || "", maxlength: 60 }), "f-q"),
    field("Tipo", sel("kind", ["sell", "wanted"], p.kind, "Todos"), "f-kind"),
    field("Raça", sel("breed", meta.racas, p.breed, "Todas"), "f-breed"),
    field("Distrito / região", sel("district", meta.distritos, p.district, "Todos"), "f-district"),
    field("Sexo", sel("sex", meta.sexos, p.sex, "Todos"), "f-sex"),
    field("Aptidão", sel("aptitude", meta.aptidoes, p.aptitude, "Todas"), "f-aptitude"),
    h("div", { class: "row2" }, field("Idade mín. (meses)", h("input", { name: "ageMin", id: "f-ageMin", type: "number", min: 0, value: p.ageMin || "" }), "f-ageMin"), field("máx.", h("input", { name: "ageMax", id: "f-ageMax", type: "number", min: 0, value: p.ageMax || "" }), "f-ageMax")),
    h("div", { class: "row2" }, field("Peso vivo mín. (kg)", h("input", { name: "weightMin", id: "f-weightMin", type: "number", min: 0, value: p.weightMin || "" }), "f-weightMin"), field("máx.", h("input", { name: "weightMax", id: "f-weightMax", type: "number", min: 0, value: p.weightMax || "" }), "f-weightMax")),
    h("div", { class: "row2" }, field("Preço mín. (€)", h("input", { name: "priceMin", id: "f-priceMin", type: "number", min: 0, value: p.priceMin || "" }), "f-priceMin"), field("máx.", h("input", { name: "priceMax", id: "f-priceMax", type: "number", min: 0, value: p.priceMax || "" }), "f-priceMax")),
    field("Lote: mínimo de animais", h("input", { name: "qtyMin", id: "f-qtyMin", type: "number", min: 1, value: p.qtyMin || "" }), "f-qtyMin"),
    h("label", { for: "f-sort" }, "Ordenar"),
    h("select", { name: "sort", id: "f-sort" }, [["new", "Mais recentes"], ["price_asc", "Preço ↑"], ["price_desc", "Preço ↓"], ["weight_desc", "Peso ↓"], ["age_asc", "Idade ↑"]].map(([v, t]) => h("option", { value: v, selected: v === p.sort }, t))),
    h("div", { style: "display:flex;gap:8px;margin-top:14px;flex-wrap:wrap" }, h("button", { class: "btn pri sm", type: "submit" }, "Filtrar"), h("a", { class: "btn sm", href: "#/" }, "Limpar"),
      me ? h("button", { class: "btn sm", type: "button", onclick: async () => { const name = prompt("Nome da pesquisa"); if (!name) return; const d = new FormData(f); const query = {}; for (const k of FKEYS) if (d.get(k)) query[k] = d.get(k); try { await api("POST", "/api/saved-searches", { name, query }); alert("Pesquisa guardada"); } catch (e) { alert(e.message); } } }, "Guardar pesquisa") : null));
  const out = h("div", { "aria-live": "polite" }, h("p", { class: "meta" }, "A carregar…"));
  const det = h("details", { class: "fdet" }, h("summary", { class: "btn sm" }, "Filtros e ordenação"), f); if (!matchMedia("(max-width:860px)").matches) det.open = true;
  app.append(h("div", { class: "layout" }, det, out));
  const r = await api("GET", "/api/listings?" + new URLSearchParams(p));
  out.replaceChildren(h("p", { class: "meta" }, `${r.total} anúncio${r.total === 1 ? "" : "s"}`),
    r.items.length ? h("div", { class: "grid" }, r.items.map((l) => card(l))) : h("div", { class: "empty" }, "Sem resultados. Experimente retirar filtros."),
    r.pages > 1 ? h("div", { class: "pager" }, r.page > 1 ? h("a", { class: "btn sm", href: "#/?" + new URLSearchParams({ ...p, page: r.page - 1 }) }, "← Anterior") : null, h("span", { class: "meta" }, `${r.page}/${r.pages}`), r.page < r.pages ? h("a", { class: "btn sm", href: "#/?" + new URLSearchParams({ ...p, page: r.page + 1 }) }, "Seguinte →") : null) : null);
}

// ---------- detalhe ----------
async function viewDetail(id) {
  const l = await api("GET", `/api/listings/${id}`); const app = $("#app");
  const main = h("div", { class: "main" }, l.images[0] ? h("img", { src: l.images[0].url, alt: `${l.breed} — fotografia 1`, id: "mainimg" }) : null);
  const th = h("div", { class: "thumbs" }, l.images.map((im, i) => h("img", { src: im.url, alt: `Miniatura ${i + 1}`, class: i === 0 ? "on" : "", tabindex: 0, onclick: (e) => { $("#mainimg").src = im.url; th.querySelectorAll("img").forEach((x) => x.classList.remove("on")); e.target.classList.add("on"); } })));
  const contact = h("div", {});
  const share = h("button", { class: "btn sm", onclick: async () => { const u = location.href; try { if (navigator.share) await navigator.share({ title: l.breed, url: u }); else { await navigator.clipboard.writeText(u); alert("Ligação copiada"); } } catch {} } }, "Partilhar");
  const side = h("div", { class: "panel" },
    h("div", {}, l.kind === "wanted" ? h("span", { class: "tag want" }, "Procura-se") : null, l.status !== "ativo" ? h("span", { class: "tag sold" }, l.status) : null, l.synthetic ? h("span", { class: "tag syn" }, "Fictício") : null),
    h("h1", {}, `${l.qty > 1 ? l.qty + "× " : ""}${l.breed}`), h("div", { class: "price" }, priceTxt(l)),
    h("dl", { class: "specs" }, ...[["Sexo", l.sex], ["Idade", ageTxt(l.ageMonths)], ["Peso", wTxt(l)], ["Quantidade/lote", l.qty], ["Aptidão", l.aptitude], ["Regime", l.regime], ["Livro genealógico", l.herdbook ? "Sim (declarado)" : "Não / não declarado"], ["Estado sanitário", l.health], ["Local", `${l.municipality}, ${l.district}`]].flatMap(([a, b]) => [h("dt", {}, a), h("dd", {}, b)])),
    h("p", {}, l.description), h("p", { class: "meta" }, `Anunciante: ${l.seller.name}${l.seller.verified ? " · email confirmado" : ""} · membro desde ${new Date(l.seller.since).toLocaleDateString("pt-PT")}`),
    h("p", { class: "meta" }, "Informação declarada pelo anunciante; não verificada. Identificação e documentos do animal só se tratam diretamente, fora da plataforma."),
    contact, h("div", { style: "display:flex;gap:8px;flex-wrap:wrap;margin-top:10px" }, share,
      me && !l.mine ? h("button", { class: "btn sm", onclick: () => reportDlg(l.id) }, "Denunciar") : null,
      me && !l.mine ? h("button", { class: "btn sm", onclick: async () => { await api(l.fav ? "DELETE" : "POST", `/api/favourites/${l.id}`); route(); } }, l.fav ? "♥ Nos favoritos" : "♡ Favorito") : null,
      l.mine ? h("a", { class: "btn sm", href: `#/editar/${l.id}` }, "Editar") : null));
  if (l.status === "ativo" && !l.mine) {
    if (!me) contact.append(h("p", {}, h("a", { href: "#/conta/entrar" }, "Entre"), " para contactar o anunciante."));
    else {
      const ta = h("textarea", { rows: 3, maxlength: 800, id: "m-body", "aria-label": "Mensagem" }), st = h("div", {});
      contact.append(h("button", { class: "btn pri", onclick: async () => { try { const c = await api("GET", `/api/listings/${l.id}/contact`); contact.querySelector(".rv")?.remove(); contact.append(h("p", { class: "rv okmsg" }, c.mode === "platform" ? "O anunciante prefere mensagens na plataforma (abaixo)." : `${c.mode === "phone" ? "Telefone" : "Email"}: ${c.value}`)); } catch (e) { st.replaceChildren(msg("err", e.message)); } } }, "Ver contacto"), h("div", { style: "margin-top:10px" }, h("label", { for: "m-body", class: "meta" }, "Enviar mensagem (sem telefones, emails ou ligações)"), ta, h("button", { class: "btn sm", style: "margin-top:6px", onclick: async () => { try { await api("POST", `/api/listings/${l.id}/messages`, { body: ta.value }); ta.value = ""; st.replaceChildren(msg("okmsg", "Mensagem enviada.")); } catch (e) { st.replaceChildren(msg("err", e.message)); } } }, "Enviar")), st);
    }
  }
  app.replaceChildren(h("p", {}, h("a", { href: "#/" }, "← Voltar")), h("div", { class: "detail" }, h("div", { class: "gallery" }, main, th), side));
}
function reportDlg(id) {
  const d = $("#dlg"); const sel2 = h("select", { id: "rp", "aria-label": "Motivo" }, ["fraude", "animal-inexistente", "conteudo-impróprio", "dados-pessoais", "outro"].map((x) => h("option", { value: x }, x))); const det = h("textarea", { rows: 3, maxlength: 500, "aria-label": "Detalhe" }); const st = h("div", {});
  d.replaceChildren(h("h2", {}, "Denunciar anúncio"), sel2, det, st, h("div", { style: "display:flex;gap:8px;margin-top:10px" }, h("button", { class: "btn pri sm", onclick: async () => { try { await api("POST", `/api/listings/${id}/report`, { reason: sel2.value, detail: det.value }); st.replaceChildren(msg("okmsg", "Denúncia enviada à moderação.")); } catch (e) { st.replaceChildren(msg("err", e.message)); } } }, "Enviar"), h("button", { class: "btn sm", onclick: () => d.close() }, "Fechar"))); d.showModal();
}

// ---------- conta ----------
function viewLogin() {
  const st = h("div", {}); const em = h("input", { id: "em", type: "email", autocomplete: "email", required: true }), pw = h("input", { id: "pw", type: "password", autocomplete: "current-password", required: true });
  $("#app").replaceChildren(h("h1", {}, "Entrar"), h("form", { class: "form", onsubmit: async (e) => { e.preventDefault(); try { await api("POST", "/api/login", { email: em.value, password: pw.value }); await refreshMe(); location.hash = "#/"; } catch (x) { st.replaceChildren(msg("err", x.message)); } } }, field("Email", em, "em"), field("Palavra-passe", pw, "pw"), st, h("button", { class: "btn pri", type: "submit" }, "Entrar")));
}
function viewRegister() {
  const st = h("div", {}); const i = (id, t, o = {}) => h("input", { id, type: t, required: true, ...o });
  const em = i("em", "email", { autocomplete: "email" }), pw = i("pw", "password", { autocomplete: "new-password", minlength: 10 }), nm = i("nm", "text", { maxlength: 40 }), ck = h("input", { type: "checkbox", id: "ck", required: true });
  $("#app").replaceChildren(h("h1", {}, "Criar conta (teste)"), h("p", { class: "meta" }, "Use dados fictícios. Nome público: não use o nome completo nem da exploração."), h("form", { class: "form", onsubmit: async (e) => { e.preventDefault(); try { const r = await api("POST", "/api/register", { email: em.value, password: pw.value, name: nm.value, consent: ck.checked }); st.replaceChildren(msg("okmsg", r.message), h("a", { href: "#/dev" }, "Abrir caixa de saída de desenvolvimento")); } catch (x) { st.replaceChildren(msg("err", x.message)); } } },
    field("Email", em, "em"), field("Palavra-passe (mín. 10)", pw, "pw"), field("Nome público", nm, "nm"), h("label", {}, ck, " Aceito os termos e a política de privacidade (texto de teste)."), st, h("button", { class: "btn pri", type: "submit" }, "Criar conta")));
}
async function viewVerify(tok) { try { await api("POST", "/api/verify", { token: tok }); $("#app").replaceChildren(h("h1", {}, "Email confirmado"), h("p", {}, h("a", { href: "#/conta/entrar" }, "Entrar"))); } catch (e) { $("#app").replaceChildren(h("h1", {}, "Ligação inválida"), msg("err", e.message)); } }
async function viewDev() { const r = await api("GET", "/api/dev/outbox"); $("#app").replaceChildren(h("h1", {}, "Caixa de saída (apenas teste)"), h("p", { class: "meta" }, "Num serviço real isto seria o envio de email transacional."), h("table", {}, h("tr", {}, h("th", {}, "Para"), h("th", {}, "Assunto"), h("th", {}, "Conteúdo")), r.items.map((x) => h("tr", {}, h("td", {}, x.to_email), h("td", {}, x.subject), h("td", {}, h("a", { href: (/\/#\/\S+/.exec(x.body) || [""])[0].slice(1) || "#/" }, x.body)))))); }
async function viewProfile() {
  if (!me) return location.hash = "#/conta/entrar";
  const st = h("div", {}); const nm = h("input", { id: "pn", value: me.name, maxlength: 40 }), di = sel("district", meta.distritos, me.district, "—"), ph = h("input", { id: "ph", placeholder: "só se escolher contacto por telefone", maxlength: 20 });
  $("#app").replaceChildren(h("h1", {}, "Perfil e privacidade"), h("div", { class: "form" }, field("Nome público", nm, "pn"), field("Distrito", di, "f-district"), field("Telefone (visível só a utilizadores com email confirmado, a pedido)", ph, "ph"), st,
    h("button", { class: "btn pri", onclick: async () => { try { await api("PATCH", "/api/me", { name: nm.value, district: di.value, phone: ph.value }); await refreshMe(); st.replaceChildren(msg("okmsg", "Guardado.")); } catch (e) { st.replaceChildren(msg("err", e.message)); } } }, "Guardar"),
    h("h2", {}, "Os seus dados"), h("a", { class: "btn", href: "/api/me/export", download: "meus-dados.json" }, "Exportar os meus dados (JSON)"),
    h("button", { class: "btn danger", onclick: async () => { const p = prompt("Confirme a palavra-passe para APAGAR a conta e todos os anúncios"); if (!p) return; try { await api("DELETE", "/api/me", { password: p }); me = null; nav(); location.hash = "#/"; } catch (e) { alert(e.message); } } }, "Apagar conta e dados")));
}
async function viewMine() {
  if (!me) return location.hash = "#/conta/entrar";
  const r = await api("GET", "/api/my/listings"); const set = async (id, status) => { try { await api("POST", `/api/listings/${id}/status`, { status }); route(); } catch (e) { alert(e.message); } };
  $("#app").replaceChildren(h("h1", {}, "Os meus anúncios"), h("a", { class: "btn pri", href: "#/publicar" }, "Novo anúncio"), r.items.length ? h("table", {}, h("tr", {}, h("th", {}, "Anúncio"), h("th", {}, "Estado"), h("th", {}, "Ações")), r.items.map((l) => h("tr", {}, h("td", {}, h("a", { href: `#/anuncio/${l.id}` }, `${l.qty}× ${l.breed} — ${priceTxt(l)}`)), h("td", {}, l.status), h("td", { style: "display:flex;gap:4px;flex-wrap:wrap" },
    h("a", { class: "btn sm", href: `#/editar/${l.id}` }, "Editar"), l.status !== "ativo" && l.status !== "removido" ? h("button", { class: "btn sm", onclick: () => set(l.id, "ativo") }, "Publicar") : null, l.status === "ativo" ? [h("button", { class: "btn sm", onclick: () => set(l.id, "pausado") }, "Pausar"), h("button", { class: "btn sm", onclick: () => set(l.id, "vendido") }, "Vendido")] : null, l.status === "ativo" || l.status === "pausado" ? h("button", { class: "btn sm", onclick: () => set(l.id, "retirado") }, "Retirar") : null,
    h("button", { class: "btn sm danger", onclick: async () => { if (confirm("Apagar definitivamente?")) { await api("DELETE", `/api/listings/${l.id}`); route(); } } }, "Apagar"))))) : h("div", { class: "empty" }, "Ainda não tem anúncios."));
}
// ---------- formulário publicar/editar ----------
async function viewForm(id) {
  if (!me) return location.hash = "#/conta/entrar";
  if (!me.verified) return $("#app").replaceChildren(h("h1", {}, "Confirme o email"), h("p", {}, "Para publicar é necessário confirmar o email. "), h("a", { href: "#/dev" }, "Caixa de saída (teste)"));
  const l = id ? await api("GET", `/api/listings/${id}`) : { kind: "sell", breed: meta.racas[0], sex: "fêmea", ageMonths: 24, weight: "", weightUnit: "kg", qty: 1, aptitude: "carne", regime: "extensivo", herdbook: false, health: "não declarado", district: me.district || "", municipality: "", priceMode: "head", priceCents: null, negotiable: false, description: "", contactMode: "platform", images: [] };
  const st = h("div", { "aria-live": "polite" }); const F = {};
  const I = (name, type, val, o = {}) => (F[name] = h("input", { id: "x-" + name, type, value: val ?? "", ...o }));
  const S = (name, opts, val) => (F[name] = h("select", { id: "x-" + name }, opts.map((o) => Array.isArray(o) ? h("option", { value: o[0], selected: o[0] === val }, o[1]) : h("option", { value: o, selected: o === val }, o))));
  F.herdbook = h("input", { type: "checkbox", id: "x-herdbook", checked: l.herdbook }); F.negotiable = h("input", { type: "checkbox", id: "x-negotiable", checked: l.negotiable });
  F.description = h("textarea", { id: "x-description", rows: 5, maxlength: 1500 }, l.description);
  const pics = h("div", { class: "pics" }); let cur = l.id || null, images = [...l.images];
  const drawPics = () => pics.replaceChildren(...images.map((im, i) => h("div", { class: "pic" }, h("img", { src: im.url, alt: `Fotografia ${i + 1}` }), i === 0 ? h("span", { class: "tag cover" }, "Capa") : null,
    h("div", { class: "acts" }, i > 0 ? h("button", { class: "btn sm", type: "button", "aria-label": "Tornar capa", onclick: async () => { images.unshift(images.splice(i, 1)[0]); await api("PUT", `/api/listings/${cur}/images/order`, { order: images.map((x) => x.id) }); drawPics(); } }, "★ Capa") : null,
      i > 0 ? h("button", { class: "btn sm", type: "button", "aria-label": "Mover para a esquerda", onclick: async () => { [images[i - 1], images[i]] = [images[i], images[i - 1]]; await api("PUT", `/api/listings/${cur}/images/order`, { order: images.map((x) => x.id) }); drawPics(); } }, "←") : null,
      h("button", { class: "btn sm danger", type: "button", onclick: async () => { await api("DELETE", `/api/listings/${cur}/images/${im.id}`); images.splice(i, 1); drawPics(); } }, "✕")))));
  drawPics();
  const pick = h("input", { type: "file", accept: "image/jpeg,image/png,image/webp", multiple: true, id: "x-files", onchange: async () => {
    try { if (!cur) await save(false); for (const f of pick.files) { if (f.size > 8 * 1024 * 1024) throw new Error(`${f.name}: máximo 8 MB`); const prev = URL.createObjectURL(f); const r = await api("POST", `/api/listings/${cur}/images`, await f.arrayBuffer(), true).catch((e) => { URL.revokeObjectURL(prev); throw e; }); URL.revokeObjectURL(prev); images.push({ id: r.id, url: r.url }); drawPics(); } st.replaceChildren(msg("okmsg", "Fotografias carregadas (metadados EXIF/GPS removidos no servidor).")); } catch (e) { st.replaceChildren(msg("err", e.message)); } pick.value = ""; } });
  const body = () => ({ kind: F.kind.value, breed: F.breed.value, sex: F.sex.value, ageMonths: F.ageMonths.value, weight: F.weight.value, weightUnit: F.weightUnit.value, qty: F.qty.value, aptitude: F.aptitude.value, regime: F.regime.value, herdbook: F.herdbook.checked, health: F.health.value, district: F.district.value, municipality: F.municipality.value, priceMode: F.priceMode.value, priceEuros: F.priceMode.value === "request" ? undefined : F.priceEuros.value, negotiable: F.negotiable.checked, description: F.description.value, contactMode: F.contactMode.value });
  async function save(publish) { try { if (cur) await api("PUT", `/api/listings/${cur}`, body()); else cur = (await api("POST", "/api/listings", body())).id; if (publish) { await api("POST", `/api/listings/${cur}/status`, { status: "ativo" }); location.hash = `#/anuncio/${cur}`; } else st.replaceChildren(msg("okmsg", "Rascunho guardado.")); } catch (e) { st.replaceChildren(msg("err", e.message)); throw e; } }
  $("#app").replaceChildren(h("h1", {}, id ? "Editar anúncio" : "Novo anúncio"), h("form", { class: "form", onsubmit: (e) => { e.preventDefault(); save(true).catch(() => {}); } },
    h("div", { class: "grid2" }, field("Tipo", S("kind", [["sell", "Vendo"], ["wanted", "Procuro"]], l.kind), "x-kind"), field("Raça (17 autóctones, outras e cruzados)", S("breed", meta.racas, l.breed), "x-breed"), field("Sexo", S("sex", meta.sexos, l.sex), "x-sex"), field("Idade (meses)", I("ageMonths", "number", l.ageMonths, { min: 0, max: 360, required: true }), "x-ageMonths")),
    h("div", { class: "grid2" }, field("Peso vivo (declarado)", I("weight", "number", l.weight, { min: 1 }), "x-weight"), field("Unidade", S("weightUnit", ["kg", "t"], l.weightUnit), "x-weightUnit"), field("Quantidade / lote", I("qty", "number", l.qty, { min: 1, required: true }), "x-qty"), field("Aptidão", S("aptitude", meta.aptidoes, l.aptitude), "x-aptitude")),
    h("div", { class: "grid2" }, field("Regime", S("regime", meta.regimes, l.regime), "x-regime"), field("Estado sanitário (declarado)", S("health", meta.saude, l.health), "x-health"), field("Distrito / região", S("district", meta.distritos, l.district), "x-district"), field("Concelho / ilha", I("municipality", "text", l.municipality, { maxlength: 60, required: true }), "x-municipality")),
    h("div", { class: "grid2" }, field("Preço", S("priceMode", [["head", "€ por cabeça"], ["lot", "€ pelo lote"], ["request", "Sob consulta"]], l.priceMode), "x-priceMode"), field("Valor (€)", I("priceEuros", "number", l.priceCents ? l.priceCents / 100 : "", { min: 1 }), "x-priceEuros"), field("Contacto escolhido", S("contactMode", [["platform", "Mensagens na plataforma"], ["phone", "Telefone (a pedido)"], ["email", "Email (a pedido)"]], l.contactMode), "x-contactMode")),
    h("div", {}, h("label", {}, F.herdbook, " Inscrito em livro genealógico "), h("label", {}, F.negotiable, " Preço negociável")),
    field("Descrição (sem telefones, emails, ligações nem brincos completos)", F.description, "x-description"),
    h("div", {}, h("label", { for: "x-files" }, "Fotografias — JPG/PNG/WebP, até 8 MB e 8 imagens; a primeira é a capa. Metadados são removidos."), pick, pics),
    st, h("div", { style: "display:flex;gap:8px;flex-wrap:wrap" }, h("button", { class: "btn", type: "button", onclick: () => save(false).catch(() => {}) }, "Guardar rascunho"), h("button", { class: "btn pri", type: "submit" }, "Publicar"))));
}
async function viewFavs() { if (!me) return location.hash = "#/conta/entrar"; const r = await api("GET", "/api/favourites"); $("#app").replaceChildren(h("h1", {}, "Favoritos"), r.items.length ? h("div", { class: "grid" }, r.items.map((l) => card(l))) : h("div", { class: "empty" }, "Sem favoritos.")); }
async function viewSearches() { if (!me) return location.hash = "#/conta/entrar"; const r = await api("GET", "/api/saved-searches"); $("#app").replaceChildren(h("h1", {}, "Pesquisas guardadas"), r.items.length ? h("table", {}, r.items.map((s) => h("tr", {}, h("td", {}, h("a", { href: "#/?" + new URLSearchParams(s.query) }, s.name)), h("td", {}, h("button", { class: "btn sm danger", onclick: async () => { await api("DELETE", `/api/saved-searches/${s.id}`); route(); } }, "Apagar"))))) : h("div", { class: "empty" }, "Ainda sem pesquisas guardadas.")); }
async function viewInbox() { if (!me) return location.hash = "#/conta/entrar"; const r = await api("GET", "/api/inbox"); $("#app").replaceChildren(h("h1", {}, "Mensagens"), r.items.length ? h("table", {}, h("tr", {}, h("th", {}, "De"), h("th", {}, "Anúncio"), h("th", {}, "Mensagem")), r.items.map((m) => h("tr", {}, h("td", {}, m.from_id === me.id ? "Eu" : m.from_name), h("td", {}, h("a", { href: `#/anuncio/${m.listing_id}` }, "#" + m.listing_id)), h("td", {}, m.body)))) : h("div", { class: "empty" }, "Sem mensagens.")); }
async function viewMod() { if (!me?.admin) return location.hash = "#/"; const r = await api("GET", "/api/admin/reports"); const act = async (id, action) => { await api("POST", `/api/admin/reports/${id}`, { action }); route(); }; $("#app").replaceChildren(h("h1", {}, "Moderação"), r.items.length ? h("table", {}, h("tr", {}, h("th", {}, "Anúncio"), h("th", {}, "Motivo"), h("th", {}, "Detalhe"), h("th", {}, "Ação")), r.items.map((x) => h("tr", {}, h("td", {}, h("a", { href: `#/anuncio/${x.listing_id}` }, `#${x.listing_id} ${x.breed}`)), h("td", {}, x.reason), h("td", {}, x.detail), h("td", { style: "display:flex;gap:4px;flex-wrap:wrap" }, h("button", { class: "btn sm", onclick: () => act(x.id, "dismiss") }, "Arquivar"), h("button", { class: "btn sm danger", onclick: () => act(x.id, "remove") }, "Remover anúncio"), h("button", { class: "btn sm danger", onclick: () => act(x.id, "suspend-user") }, "Suspender conta"))))) : h("div", { class: "empty" }, "Sem denúncias pendentes.")); }

async function route() {
  const hash = location.hash.slice(1) || "/"; const [pathPart, qs = ""] = hash.split("?"); const seg = pathPart.split("/").filter(Boolean);
  try {
    if (!meta) { meta = await api("GET", "/api/meta"); await refreshMe(); }
    const k = seg[0];
    if (!k) await viewList(qs); else if (k === "anuncio") await viewDetail(seg[1]); else if (k === "conta" && seg[1] === "registar") viewRegister(); else if (k === "conta") viewLogin();
    else if (k === "verificar") await viewVerify(seg[1]); else if (k === "publicar") await viewForm(); else if (k === "editar") await viewForm(seg[1]); else if (k === "meus") await viewMine();
    else if (k === "favoritos") await viewFavs(); else if (k === "pesquisas") await viewSearches(); else if (k === "mensagens") await viewInbox(); else if (k === "perfil") await viewProfile(); else if (k === "moderacao") await viewMod(); else if (k === "dev") await viewDev(); else await viewList("");
  } catch (e) { $("#app").replaceChildren(h("h1", {}, "Erro"), msg("err", e.message)); }
  if (!window.__first) window.__first = true; else $("#app").focus({ preventScroll: true });
}
addEventListener("hashchange", () => { window.scrollTo(0, 0); route(); }); route();
