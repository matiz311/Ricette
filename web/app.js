"use strict";
// =============================================================================
// Ricettario · interfaccia in stile app
// -----------------------------------------------------------------------------
// Viste, gestite dall'indirizzo (hash):
//   #/                              catalogo (home)
//   #/?cat=<categoria>              catalogo filtrato
//   #/r/<categoria>/<scheda>?v=<k>  scheda prodotto della ricetta, versione k
//   #/preferiti  #/menu  #/spesa    preferiti, menu del giorno, lista della spesa
// I dati arrivano da web/model.js. Preferiti, menu, voti, note e
// personalizzazioni restano nel browser (localStorage).
// =============================================================================

const REPO = "https://github.com/matiz311/Ricette";
const RAW = "https://raw.githubusercontent.com/matiz311/Ricette/main/";
const ISSUES_API = "https://api.github.com/repos/matiz311/Ricette/issues?state=open&per_page=100";
const PREVIEW = /\/pr-preview\/pr-\d+\//.test(location.pathname);
const STORAGE = "ricettario:v2:" + (PREVIEW ? location.pathname.replace(/index\.html$/, "") + ":" : "");

const CATEGORIES = {
  "pasta": { name: "Pasta", emoji: "🍝" },
  "risotti": { name: "Risotti", emoji: "🍚" },
  "piatti-unici": { name: "In padella", emoji: "🍳" },
  "pizze-e-piadine": { name: "Pizze e piadine", emoji: "🍕" },
  "zuppe": { name: "Zuppe e minestre", emoji: "🥣" },
  "al-forno": { name: "Al forno", emoji: "🍲" },
};
// Illustrazione di ogni ricetta, scelta dal nome del file.
const EMOJI = [[/pizza/, "🍕"], [/piadina/, "🌯"], [/risotto|zucca/, "🎃"], [/scoglio/, "🦐"], [/chili/, "🌶️"],
  [/tofu-mediterraneo/, "🫒"], [/tacchino/, "🥦"], [/borlotti/, "🫘"], [/farfalle|strozzapreti|pasta/, "🍝"]];
// [etichetta, unità, indice nei valori n = [kcal, carboidrati, proteine, grassi], colore]
const MACROS = [["Proteine", "g", 2, "prot"], ["Carboidrati", "g", 1, "carb"], ["Grassi", "g", 3, "fat"]];

const $ = id => document.getElementById(id);

const state = {
  recipes: [], profiles: [],
  target: [1500, 110, 91, 73],   // riferimenti giornalieri, letti dal README se presenti
  filters: { q: "", cat: "", protein: false, sort: "title" },
  active: null, original: null, items: [], servings: 1, editing: false, tab: "ingredienti",
  homeScroll: 0, comments: null,
};

// ---------------------------------------------------------------------------
// Archivio locale
// ---------------------------------------------------------------------------

const store = {
  get(key, fallback) {
    try { const v = JSON.parse(localStorage.getItem(STORAGE + key)); return v ?? fallback; } catch { return fallback; }
  },
  set(key, value) {
    try {
      if (value === null || value === undefined) localStorage.removeItem(STORAGE + key);
      else localStorage.setItem(STORAGE + key, JSON.stringify(value));
    } catch { /* archiviazione non disponibile: vale solo per questa visita */ }
  },
};
const favorites = () => new Set(store.get("preferiti", []));
const today = () => { const d = new Date(); return [d.getFullYear(), String(d.getMonth()+1).padStart(2,"0"), String(d.getDate()).padStart(2,"0")].join("-"); };
const menuKey = () => "menu:" + today();
const shopKey = () => "spesa:" + today();
const menu = () => {
  let m = store.get(menuKey(), null);
  if (m === null) {
    m = store.get("menu", []);
    if (Array.isArray(m) && m.length) { store.set(menuKey(), m); store.set("menu", null); }
  }
  return Array.isArray(m) ? m : [];
};

// ---------------------------------------------------------------------------
// Utilità
// ---------------------------------------------------------------------------

/** Crea un elemento con testo, classe e figli. */
function el(tag, text, cls, ...children) {
  const n = document.createElement(tag);
  if (text !== undefined && text !== null) n.textContent = text;
  if (cls) n.className = cls;
  n.append(...children);
  return n;
}
function button(text, cls, onclick, label) {
  const b = el("button", text, cls);
  b.type = "button";
  if (onclick) b.onclick = onclick;
  if (label) b.setAttribute("aria-label", label);
  return b;
}

/** Numeri all'italiana: kcal intere, grammi con un decimale. */
function fmt(n, digits = 1) {
  return Number.isFinite(n) ? new Intl.NumberFormat("it-IT", { maximumFractionDigits: digits }).format(n) : "—";
}
const kcal = n => fmt(n, 0);
/** Valore da incollare in un campo numerico: sempre lo stesso arrotondamento. */
const exact = (n, i) => i === 0 ? String(Math.round(n)) : (Math.round(n * 10) / 10).toFixed(1).replace(".", ",");

const categoryName = cat => CATEGORIES[cat]?.name || cat.replaceAll("-", " ");
const emojiOf = r => EMOJI.find(([re]) => re.test(r.slug))?.[1] || CATEGORIES[r.cat]?.emoji || "🍽️";
const recipeUrl = (r, key) => "#/r/" + r.slug + (key !== undefined ? "?v=" + encodeURIComponent(key) : "");
const absoluteUrl = hash => location.href.split("#")[0] + hash;

/** Carica un file dal sito; fuori da un'anteprima, se manca usa GitHub. */
async function load(path) {
  try {
    const r = await fetch("./" + path);
    if (r.ok) { const s = await r.text(); if (s.trimStart().startsWith("#")) return s; }
  } catch { /* prova la copia remota */ }
  if (PREVIEW) throw Error("File mancante nell’anteprima: " + path);
  const r = await fetch(RAW + path);
  if (!r.ok) throw Error(path);
  return r.text();
}

async function copy(text, message = "Copiato") {
  try { await navigator.clipboard.writeText(text); toast(message); }
  catch { openSheet("Copia manualmente", el("textarea", text, "copy-area")); }
}

let toastTimer;
function toast(message, action) {
  const t = $("toast");
  t.replaceChildren(el("span", message));
  if (action) t.append(button(action[0], "toast-action", () => { t.hidden = true; action[1](); }));
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, action ? 5000 : 2200);
}

// Pannello dal basso
function openSheet(title, content) {
  $("sheet-title").textContent = title;
  $("sheet-content").replaceChildren(content);
  $("sheet").hidden = false;
  document.body.classList.add("locked");
  $("sheet").querySelector(".sheet-panel button, .sheet-panel input, .sheet-panel textarea")?.focus();
}
function closeSheet() { $("sheet").hidden = true; document.body.classList.remove("locked"); }
$("sheet").addEventListener("click", e => { if (e.target.closest("[data-close]")) closeSheet(); });
document.addEventListener("keydown", e => { if (e.key === "Escape" && !$("sheet").hidden) closeSheet(); });

/** Stepper −/+ riutilizzabile. */
function stepper(value, { min = 1, max = 100, step = 1, label = "", onchange }) {
  const input = el("input");
  Object.assign(input, { type: "number", min, max, step, value, inputMode: "decimal" });
  input.setAttribute("aria-label", label);
  const set = v => { v = Math.round(v / step) * step; if (v >= min && v <= max) { input.value = v; onchange(v); } };
  input.oninput = () => { const v = Number(input.value); if (v >= min && v <= max) onchange(v); };
  return el("div", null, "stepper",
    button("−", "", () => set(Number(input.value) - step), label + ": meno"),
    input,
    button("+", "", () => set(Number(input.value) + step), label + ": più"));
}

// ---------------------------------------------------------------------------
// Mini-renderer Markdown (titoli, elenchi, tabelle, grassetto, link)
// Costruisce nodi DOM: nessun innerHTML, quindi nessun rischio di iniezione.
// ---------------------------------------------------------------------------

function resolveLink(href, base) {
  if (/^https?:/.test(href)) return { href, external: true };
  if (href.startsWith("#")) return { href: REPO + "/blob/main/" + base + href, external: true };
  const url = new URL(href, "https://x/" + base);
  const path = url.pathname.slice(1);
  if (state.recipes.some(r => r.path === path)) return { href: "#/r/" + slugOf(path), external: false };
  return { href: REPO + "/blob/main/" + path + url.hash, external: true };
}

function inline(text, base) {
  const out = document.createDocumentFragment();
  const re = /\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    out.append(text.slice(last, m.index));
    if (m[1]) out.append(el("strong", m[1]));
    else {
      const { href, external } = resolveLink(m[3], base);
      const a = el("a", m[2]); a.href = href;
      if (external) { a.target = "_blank"; a.rel = "noopener"; }
      out.append(a);
    }
    last = re.lastIndex;
  }
  out.append(text.slice(last));
  return out;
}

function markdown(md, base, { headingShift = 1, checklist = false } = {}) {
  const root = document.createDocumentFragment();
  const lines = md.split(/\r?\n/);
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    const h = line.match(/^(#{1,6}) (.+)$/);
    if (h) { root.append(el("h" + Math.min(6, h[1].length + headingShift), null, null, inline(h[2], base))); i++; continue; }
    if (/^\s*\|/.test(line)) {
      const table = el("table"), body = el("tbody");
      let first = true;
      while (i < lines.length && /^\s*\|/.test(lines[i])) {
        const cells = lines[i].trim().replace(/^\||\|$/g, "").split("|").map(x => x.trim());
        if (!cells.every(c => /^:?-+:?$/.test(c))) {
          const tr = el("tr");
          cells.forEach(c => tr.append(el(first ? "th" : "td", null, null, inline(c, base))));
          if (first) table.append(el("thead", null, null, tr)); else body.append(tr);
          first = false;
        }
        i++;
      }
      table.append(body);
      root.append(el("div", null, "scroll", table));
      continue;
    }
    const ordered = /^\d+\. /.test(line), bullet = /^[-*] /.test(line);
    if (ordered || bullet) {
      const list = el(ordered ? "ol" : "ul", null, checklist && ordered ? "checklist" : "");
      while (i < lines.length && (ordered ? /^\d+\. /.test(lines[i]) : /^[-*] /.test(lines[i]))) {
        const li = el("li", null, null, inline(lines[i].replace(/^(\d+\.|[-*]) /, ""), base));
        if (checklist && ordered) {
          li.tabIndex = 0;
          li.setAttribute("role", "checkbox");
          li.setAttribute("aria-checked", "false");
          const toggle = e => { if (e.target.closest("a")) return; const on = li.classList.toggle("done"); li.setAttribute("aria-checked", on); };
          li.onclick = toggle;
          li.onkeydown = e => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); toggle(e); } };
        }
        list.append(li);
        i++;
      }
      root.append(list);
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,6} |\s*\||\d+\. |[-*] )/.test(lines[i])) para.push(lines[i++]);
    root.append(el("p", null, null, inline(para.join(" "), base)));
  }
  return root;
}

// ---------------------------------------------------------------------------
// Avvio e instradamento
// ---------------------------------------------------------------------------

async function start() {
  greet();
  try {
    const [index, sources] = await Promise.all([load("README.md"), load("FONTI_NUTRIZIONALI.md")]);
    state.profiles = catalog(sources);
    const t = index.match(/\*\*([\d.]+) kcal · (\d+) g di carboidrati · (\d+) g di proteine · (\d+) g di grassi\*\*/);
    if (t) state.target = t.slice(1).map(num);
    const all = await Promise.allSettled(paths(index).map(async p => parse(p, await load(p), state.profiles)));
    state.recipes = all.filter(x => x.status === "fulfilled").map(x => x.value);
    all.filter(x => x.status === "rejected").forEach(x => console.error(x.reason));
    buildFilters();
    renderHome();
    const errors = all.length - state.recipes.length;
    if (errors) $("status").textContent += " · " + errors + " schede non leggibili: controlla il README e il formato Markdown.";
    updateBadges();
    route();
  } catch (e) {
    $("status").textContent = "Impossibile caricare il ricettario. Controlla la connessione e riprova.";
    console.error(e);
  }
}

function greet() {
  const h = new Date().getHours();
  $("greeting").textContent = h < 12 ? "Buongiorno 👋" : h < 18 ? "Buon pomeriggio 👋" : "Buonasera 👋";
}

function parseHash() {
  const [path, query] = location.hash.replace(/^#\/?/, "").split("?");
  const params = new URLSearchParams(query || "");
  if (path.startsWith("r/")) return { view: "recipe", slug: path.slice(2), v: params.get("v") };
  if (["preferiti", "menu", "spesa"].includes(path)) return { view: path };
  return { view: "home", cat: params.get("cat") };
}

function showView(name) {
  const leavingHome = !$("view-home").hidden && name !== "home";
  if (leavingHome) state.homeScroll = window.scrollY;
  for (const v of ["home", "recipe", "preferiti", "menu", "spesa"]) $("view-" + v).hidden = v !== name;
  document.body.dataset.view = name;
  for (const a of $("tabbar").querySelectorAll("a")) {
    if (a.dataset.view === name) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  }
  if (name !== "recipe") state.active = null;
  closeSheet();
}

function route() {
  if (!state.recipes.length) return;
  const h = parseHash();
  if (h.view === "recipe") {
    const r = state.recipes.find(x => x.slug === h.slug);
    if (r) return showRecipe(r, h.v);
  }
  if (h.view === "preferiti") { showView("preferiti"); renderFavorites(); window.scrollTo(0, 0); document.title = "Preferiti · Ricette"; return; }
  if (h.view === "menu") { showView("menu"); renderMenu(); window.scrollTo(0, 0); document.title = "Il mio menu · Ricette"; return; }
  if (h.view === "spesa") { showView("spesa"); renderSpesa(); window.scrollTo(0, 0); document.title = "Lista della spesa · Ricette"; return; }
  const fromElsewhere = $("view-home").hidden;
  showView("home");
  document.title = "Ricette · il ricettario di casa";
  if (h.cat !== null && h.cat !== state.filters.cat) { state.filters.cat = h.cat; buildFilters(); }
  renderHome();
  if (fromElsewhere) window.scrollTo(0, state.homeScroll);
}

window.addEventListener("hashchange", route);

// I link interni alla pagina ("vai al contenuto") scorrono senza cambiare vista.
document.addEventListener("click", e => {
  const a = e.target.closest('a[href^="#"]');
  if (!a || a.getAttribute("href").startsWith("#/") || a.getAttribute("href") === "#") return;
  const target = document.getElementById(a.getAttribute("href").slice(1));
  if (target) { e.preventDefault(); target.scrollIntoView({ behavior: "smooth", block: "start" }); }
});

// ---------------------------------------------------------------------------
// Catalogo
// ---------------------------------------------------------------------------

/** Versioni consigliate che rispettano i filtri. */
function eligible(r, filters = state.filters) {
  const { protein } = filters;
  return r.v.filter(v => v.recommended && (!protein || v.n[2] >= 30));
}

function chip(label, pressed, onclick) {
  const b = button(label, "chip", onclick);
  b.setAttribute("aria-pressed", pressed);
  return b;
}

function buildFilters() {
  const f = state.filters;
  const counts = {};
  state.recipes.forEach(r => { counts[r.cat] = (counts[r.cat] || 0) + 1; });
  const cats = [...Object.keys(CATEGORIES).filter(k => counts[k]), ...Object.keys(counts).filter(k => !CATEGORIES[k])];
  $("category-chips").replaceChildren(
    chip("✨ Tutte", !f.cat, () => { f.cat = ""; buildFilters(); renderHome(); }),
    ...cats.map(k => chip((CATEGORIES[k]?.emoji || "🍽️") + " " + categoryName(k), f.cat === k,
      () => { f.cat = f.cat === k ? "" : k; buildFilters(); renderHome(); })));
  $("filter-chips").replaceChildren(
    chip("💪 30 g+ proteine", f.protein, () => { f.protein = !f.protein; buildFilters(); renderHome(); }),
    ...(f.q || f.cat || f.protein ? [button("Azzera", "chip clear", () => {
      Object.assign(f, { q: "", cat: "", protein: false }); $("search").value = ""; buildFilters(); renderHome();
    })] : []));
  $("sort").value = f.sort;
}

function range(vs, i) {
  const a = vs.map(v => v.n[i]), lo = Math.min(...a), hi = Math.max(...a), f = i ? fmt : kcal;
  return f(lo) + (Math.round(lo) === Math.round(hi) ? "" : "–" + f(hi));
}

/** Scheda prodotto nel catalogo. */
function card(r, vs = eligible(r)) {
  if (!vs.length) vs = r.v.filter(v => v.recommended);
  const rating = store.get("voto:" + r.slug, 0);
  const category = categoryName(r.cat);
  const link = el("a", null, "card-link");
  link.href = recipeUrl(r, vs[0].key);
  link.append(
    el("div", null, "tile cat-" + r.cat, el("span", emojiOf(r), "emoji"), el("span", range(vs, 0) + " kcal", "price-tag")),
    el("div", null, "card-body",
      el("span", category, "card-meal"),
      el("strong", r.title, "card-title"),
      el("span", null, "card-foot",
        el("span", range(vs, 2) + " g proteine", "pill prot"),
        ...(rating ? [el("span", "★ " + rating, "pill star")] : []))));
  const fav = favorites().has(r.slug);
  const favBtn = button("", "card-fav", () => toggleFavorite(r, favBtn), fav ? "Togli dai preferiti" : "Aggiungi ai preferiti");
  favBtn.setAttribute("aria-pressed", fav);
  favBtn.append(heartIcon());
  const add = button("+", "card-add", () => quickAdd(r, vs[0]), "Aggiungi " + r.title + " al menu");
  return el("article", null, "card", link, favBtn, add);
}

function heartIcon() {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  p.setAttribute("d", "M12 20s-7-4.4-9.2-8.7C1.3 8.2 3.2 4.8 6.6 4.8c2 0 3.4 1.1 4.2 2.4h2.4c.8-1.3 2.2-2.4 4.2-2.4 3.4 0 5.3 3.4 3.8 6.5C19 15.6 12 20 12 20z");
  svg.append(p);
  return svg;
}

function toggleFavorite(r, btn) {
  const f = favorites();
  const on = !f.has(r.slug);
  if (on) f.add(r.slug); else f.delete(r.slug);
  store.set("preferiti", [...f]);
  if (btn) { btn.setAttribute("aria-pressed", on); btn.setAttribute("aria-label", on ? "Togli dai preferiti" : "Aggiungi ai preferiti"); }
  toast(on ? "Aggiunta ai preferiti ♥" : "Tolta dai preferiti");
}

function renderHome() {
  const f = state.filters, q = norm(f.q.trim());
  const filtered = state.recipes.filter(r => (!f.cat || r.cat === f.cat) && eligible(r).length && (!q || norm(r.title + " " + r.md).includes(q)));
  const metric = (r, i, fn) => fn(...eligible(r).map(v => v.n[i]));
  filtered.sort((a, b) => f.sort === "protein" ? metric(b, 2, Math.max) - metric(a, 2, Math.max)
    : f.sort === "energy" ? metric(a, 0, Math.min) - metric(b, 0, Math.min)
    : a.title.localeCompare(b.title, "it"));
  $("recipes").replaceChildren(...filtered.map(r => card(r)));
  $("status").textContent = filtered.length === state.recipes.length ? filtered.length + " ricette" : filtered.length + " di " + state.recipes.length + " ricette";
  if (!filtered.length) $("recipes").append(el("p", "Nessuna ricetta con questi filtri. Prova ad azzerarli.", "empty"));

  // Suggerimenti per i riferimenti giornalieri residui, indipendenti dall'ora.
  const totals = dayTotals(), left = state.target.map((x,j) => Math.max(0, x-totals[j]));
  const fit = v => v.n.every((x,j) => x <= left[j]+0.01);
  const score = v => Math.min(v.n[2], left[2]) / Math.max(1,left[2]) - 0.1*v.n[0]/Math.max(1,left[0]);
  const picks = state.recipes.map(r => ({r, vs: eligible(r,{protein:false}).filter(fit).sort((a,b)=>score(b)-score(a))})).filter(x=>x.vs.length)
    .sort((a,b)=>score(b.vs[0])-score(a.vs[0])).slice(0,6);
  $("suggested").hidden = Boolean(f.q || f.cat || f.protein) || !picks.length;
  $("suggested-title").textContent = "Consigliati per i valori residui";
  $("suggested-list").replaceChildren(...picks.map(({r,vs}) => card(r,vs)));
  updateBadges();
}

$("search").addEventListener("input", e => { state.filters.q = e.target.value; buildFilters(); renderHome(); });
$("sort").addEventListener("input", e => { state.filters.sort = e.target.value; renderHome(); });
document.addEventListener("keydown", e => {
  if (e.key === "/" && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) {
    e.preventDefault();
    if ($("view-home").hidden) location.hash = "#/";
    setTimeout(() => $("search").focus(), 0);
  }
});

function renderFavorites() {
  const f = favorites();
  const list = state.recipes.filter(r => f.has(r.slug));
  $("fav-list").replaceChildren(...list.map(r => card(r, r.v.filter(v => v.recommended))));
  if (!list.length) $("fav-list").append(emptyState("💛", "Ancora nessun preferito", "Tocca il cuore su una ricetta per ritrovarla qui."));
}

function emptyState(emoji, title, text) {
  const a = el("a", "Sfoglia le ricette", "button primary");
  a.href = "#/";
  return el("div", null, "empty-state", el("span", emoji, "empty-emoji"), el("strong", title), el("p", text, "muted"), a);
}

// ---------------------------------------------------------------------------
// Scheda prodotto
// ---------------------------------------------------------------------------

function showRecipe(r, key) {
  const variant = r.v.find(v => v.key === key) || r.v.find(v => v.recommended) || r.v[0];
  const sameRecipe = state.active === r;
  showView("recipe");
  state.active = r;
  document.title = r.title + " · Ricette";
  if (!sameRecipe) {
    state.editing = false;
    $("detail-title").textContent = r.title;
    $("appbar-title").textContent = r.title;
    $("detail-cat").textContent = (CATEGORIES[r.cat]?.emoji || "") + " " + categoryName(r.cat);
    $("hero").className = "hero-tile cat-" + r.cat;
    $("hero-emoji").textContent = emojiOf(r);
    $("intro").replaceChildren(markdown(r.intro || "", r.path));
    $("intro").hidden = !r.intro;
    $("edit").href = REPO + "/edit/main/" + r.path;
    $("full").replaceChildren(markdown(r.md.replace(/^# .+$/m, ""), r.path));
    const fav = favorites().has(r.slug);
    $("fav").setAttribute("aria-pressed", fav);
    notesTab();
    related();
    selectTab("ingredienti", false);
  }
  selectVariant(variant);
  if (!sameRecipe) { window.scrollTo(0, 0); $("detail-title").focus({ preventScroll: true }); }
}

/** Selettore a chip: impasto + condimento per le ricette componibili, altrimenti versione. */
function chooser() {
  const r = state.active, v = state.original, box = $("chooser");
  box.replaceChildren();
  const row = (title, chips, hint) => el("div", null, "choice", el("span", title, "label"), el("div", null, "chips", ...chips), ...(hint ? [el("p", hint, "hint")] : []));
  if (r.parts) {
    const impasti = r.parts.impasti.map((x, i) => chip(x.title.replace(/^Impasto /, ""), v.base === i, () => {
      // Cambiando impasto passa al suo condimento consigliato.
      selectVariant(r.v.find(y => y.base === i && y.recommended) || r.v.find(y => y.base === i));
    }));
    const rec = t => r.v.find(x => x.base === v.base && x.top === t)?.recommended;
    const condimenti = [...r.parts.condimenti.map((x, i) => [i, x.title]), [-1, "Senza condimento"]].map(([t, name]) =>
      chip((rec(t) ? "★ " : "") + name, v.top === t, () => selectVariant(r.v.find(x => x.base === v.base && x.top === t))));
    const suggested = r.v.filter(x => x.base === v.base && x.recommended).map(x => r.parts.condimenti[x.top]?.title).filter(Boolean);
    box.append(row("Impasto", impasti), row("Condimento", condimenti, suggested.length ? "★ = consigliato con questo impasto" : ""));
  } else if (r.v.length > 1) {
    box.append(row("Versione", r.v.map(x => {
      const c = chip(x.label, x === v, () => selectVariant(x));
      c.append(el("small", " · " + kcal(x.n[0]) + " kcal"));
      return c;
    })));
  }
}

function selectVariant(v) {
  state.original = v;
  history.replaceState(null, "", recipeUrl(state.active, v.key));
  const r = state.active;
  const meta = r.parts
    ? [v.m === "Base" ? "Solo impasto" : v.m, v.servings + " porzioni", ...r.parts.impasti[v.base].meta.split(" · ").slice(2)]
    : r.meta.split(" · ");
  $("badges").replaceChildren(...meta.filter(Boolean).map((t, i) => el("li", t, i === 0 ? "badge strong" : "badge")));
  if (v.recommended && r.parts) $("badges").append(el("li", "★ Abbinamento consigliato", "badge rec"));
  chooser();
  loadItems();
  steps();
  sheetNotes();
}

/** Ingredienti della variante, con le eventuali modifiche salvate. */
function loadItems(ignoreSaved = false) {
  const v = state.original;
  state.servings = v.servings;
  state.items = v.groups.flatMap((g, gi) => g.items.map(i => ({ ...i, g: gi, oldAmount: i.amount, oldProfile: i.profile, removed: false })));
  state.items.forEach((i, k) => { i.index = k; });
  const saved = ignoreSaved ? null : store.get(editKey(), null);
  if (saved && saved.key === v.key && Array.isArray(saved.items) && Array.isArray(saved.added) && saved.items.length === state.items.length && Number.isInteger(saved.servings) && saved.servings >= 1 && saved.servings <= 100) {
    state.servings = saved.servings;
    saved.items.forEach((s, k) => {
      const i = state.items[k];
      if (s.profile === i.oldProfile || (i.oldProfile !== -1 && compatibleProfile(i.name, i.unit, state.profiles[s.profile]))) Object.assign(i, s);
    });
    saved.added.filter(a => compatibleProfile(a.name, a.unit, state.profiles[a.profile])).forEach(a => state.items.push({ ...a, g: -1, index: -1, oldAmount: 0, oldProfile: -1, max: null, quantity: "q.b." }));
  }
  $("servings").value = state.servings;
  draw();
}

const editKey = () => state.active.slug + ":" + state.original.key;

function isModified() {
  return state.servings !== state.original.servings || isCustom();
}
function isCustom() {
  return state.items.some(i => i.index === -1 || i.removed || i.amount !== i.oldAmount || i.profile !== i.oldProfile);
}

function save() {
  if (!isModified()) { store.set(editKey(), null); return; }
  store.set(editKey(), {
    key: state.original.key, servings: state.servings,
    items: state.items.filter(i => i.index !== -1).map(i => ({ amount: i.amount, profile: i.profile, removed: i.removed })),
    added: state.items.filter(i => i.index === -1).map(i => ({ name: i.name, amount: i.amount, unit: i.unit, profile: i.profile })),
  });
}

/** Elenco degli ingredienti, raggruppato; in modalità «Personalizza» diventa modificabile. */
function draw() {
  const v = state.original, factor = state.servings / v.servings, box = $("ingredients");
  box.replaceChildren();
  const groups = v.groups.map((g, gi) => ({ ...g, gi })).concat([{ title: "Ingredienti aggiunti", role: "", gi: -1 }]);
  for (const g of groups) {
    const rows = state.items.filter(i => i.g === g.gi);
    if (!rows.length) continue;
    const section = el("section", null, "ing-group" + (g.role ? " role-" + g.role : ""));
    if (g.title || g.role) section.append(groupHeader(g, rows));
    for (const {macro,categories} of groupFoods(rows, displayName)) {
      const block = el("div", null, "food-macro", el("h3", macro, "food-macro-title"));
      for (const {category,items} of categories) {
        const list = el("ul", null, "ing-list");
        items.forEach(i => list.append(state.editing ? editRow(i, factor) : viewRow(i, factor)));
        block.append(el("h4", category, "food-category-title"), list);
      }
      section.append(block);
    }
    box.append(section);
  }
  $("edit-tools").hidden = !state.editing;
  $("edit-toggle").textContent = state.editing ? "✓ Fatto" : "✎ Personalizza";
  $("edit-toggle").setAttribute("aria-pressed", state.editing);
  update();
}

function groupHeader(g, rows) {
  const r = state.active;
  const head = el("div", null, "group-head", el("span", g.title || (g.role === "condimento" ? "Condimento" : "Impasto"), "group-name"));
  if (g.role === "condimento") {
    if (g.recommended) head.append(el("span", "★ Consigliato", "pill rec"));
    else if (r.parts) head.append(el("span", "Abbinamento libero", "pill"));
    // Nelle schede non componibili il condimento si può escludere con un tocco.
    if (!r.parts) {
      const all = rows.every(i => i.removed);
      head.append(button(all ? "Includi" : "Escludi", "link", () => { rows.forEach(i => { i.removed = !all; }); draw(); }));
    }
  }
  return head;
}

function displayName(i) {
  const p = state.profiles[i.profile];
  return i.index !== -1 && i.profile !== i.oldProfile && p ? p.name : i.name;
}
function displayQty(i, factor) {
  if (i.amount === null) return i.quantity;
  return fmt(i.amount * factor) + (i.max != null && i.amount === i.oldAmount ? "–" + fmt(i.max * factor) : "") + " " + i.unit;
}

function viewRow(i, factor) {
  const li = el("li", null, "ing" + (i.removed ? " removed" : ""));
  const name = el("span", displayName(i), "ing-name");
  if (i.index !== -1 && i.profile !== i.oldProfile) name.append(el("small", "al posto di: " + i.name));
  if (/\(/.test(i.quantity) && i.amount !== null) name.append(el("small", i.quantity.replace(/^[^(]*/, "")));
  li.append(name, el("span", i.removed ? "rimosso" : displayQty(i, factor), "ing-qty"));
  return li;
}

function editRow(i, factor) {
  const p = state.profiles;
  const li = el("li", null, "ing edit" + (i.removed ? " removed" : ""));
  // Quantità
  const input = el("input");
  Object.assign(input, { type: "number", min: 0, step: "any", inputMode: "decimal", disabled: i.removed });
  input.setAttribute("aria-label", "Quantità di " + i.name + " in " + i.unit);
  input.value = i.amount === null ? "" : +(i.amount * factor).toFixed(2);
  input.oninput = () => { i.amount = input.value === "" ? null : Math.max(0, Number(input.value)) / factor; update(); };
  // Riferimento nutrizionale / sostituzione
  const sel = el("select");
  sel.setAttribute("aria-label", "Sostituisci " + i.name);
  const reference = p[i.oldProfile] || p[i.profile];
  const candidates = i.oldProfile === -1 && i.index !== -1 ? [] : p.map((x,j)=>[j,x]).filter(([j,x])=> j === i.oldProfile || compatibleProfile(i.name,i.unit,x));
  const opts = candidates.sort((a,b)=> (b[0]===i.oldProfile)-(a[0]===i.oldProfile) || b[1].n[2]-a[1].n[2]);
  if (i.profile === -1) { const opt = el("option", "Nessun riferimento disponibile"); opt.value="-1"; sel.append(opt); }
  for (const [j,x] of opts) {
    const o = el("option", (reference && j !== i.oldProfile && x.n[2]>reference.n[2] ? "↑ più proteine: " : "") + x.name);
    o.value=j; sel.append(o);
  }
  sel.value = i.profile;
  sel.disabled = i.removed || (i.oldProfile === -1 && i.index !== -1) || opts.length <= 1;
  sel.onchange = () => {
    const j = Number(sel.value);
    if (j !== i.oldProfile && !compatibleProfile(i.name,i.unit,p[j])) return;
    if (i.oldProfile === -1 && i.index !== -1) return;
    i.profile=j;
    if (i.index === -1) i.name=p[j].name;
    draw();
  };
  const info = p[i.profile];
  const caption = info ? el("small", fmt(info.n[0], 0) + " kcal · " + fmt(info.n[2]) + " g prot. per 100 " + (i.unit === "ml" ? "ml" : "g")) : el("small", "Senza riferimento i valori non si possono ricalcolare.");
  const remove = button(i.index === -1 ? "Elimina" : i.removed ? "Ripristina" : "Rimuovi", "link",
    () => { if (i.index === -1) state.items.splice(state.items.indexOf(i), 1); else i.removed = !i.removed; draw(); });
  li.append(
    el("div", null, "edit-top", el("span", displayName(i), "ing-name"), remove),
    el("div", null, "edit-fields",
      el("label", null, "qty-field", input, el("span", i.amount === null && i.index !== -1 ? i.quantity : i.unit, "unit")),
      sel),
    caption);
  return li;
}

/** Valori della scheda corretti con la differenza degli ingredienti modificati. */
function totals() {
  const o = state.original, n = o.n.slice(), issues = [];
  for (const i of state.items) {
    const old = i.oldAmount ?? 0, now = i.removed ? 0 : (i.amount ?? 0);
    const op = state.profiles[i.oldProfile], np = state.profiles[i.profile];
    if (old === now && i.oldProfile === i.profile) continue;
    if (i.amount === null && !i.removed) { issues.push(i.name); continue; }
    if ((old && !op) || (now && !np)) { issues.push(i.name); continue; }
    for (let j = 0; j < 4; j++) n[j] += ((np?.n[j] || 0) * now - (op?.n[j] || 0) * old) / 100 / o.servings;
  }
  if (n.some(x => x < -0.05)) issues.push("totali incoerenti con la stima originale");
  return { n, issues };
}

/** Peso indicativo di una porzione: ingredienti pesati a crudo, acqua esclusa. */
function portionWeight() {
  const w = state.items.filter(i => !i.removed && i.amount !== null && !/^acqua/i.test(i.name)).reduce((s, i) => s + i.amount, 0);
  return w / state.original.servings;
}

function update() {
  const { n, issues } = totals(), o = state.original, bad = issues.length > 0;
  state.current = bad ? null : n;
  $("price").textContent = bad ? "— kcal" : kcal(n[0]) + " kcal";
  $("cta-kcal").textContent = bad ? "—" : kcal(n[0]) + " kcal";
  $("macro-pills").replaceChildren(...MACROS.map(([label, unit, i, cls]) =>
    el("span", null, "macro " + cls, el("b", bad ? "—" : fmt(n[i]) + " " + unit), el("small", label))));
  // Ripartizione dell'energia tra i macronutrienti (4 / 4 / 9 kcal per grammo).
  const e = bad ? [0, 0, 0] : [n[2] * 4, n[1] * 4, n[3] * 9], sum = e.reduce((a, b) => a + b, 0) || 1;
  $("macro-bar").replaceChildren(...MACROS.map(([, , , cls], k) => { const s = el("span", null, cls); s.style.width = (e[k] / sum * 100) + "%"; return s; }));
  $("macro-bar").setAttribute("aria-label", "Energia da proteine " + Math.round(e[0] / sum * 100) + "%, carboidrati " + Math.round(e[1] / sum * 100) + "%, grassi " + Math.round(e[2] / sum * 100) + "%");
  $("notice").textContent = [o.notes, bad ? "Valori non calcolabili per: " + issues.join(", ") + "." : "",
    isCustom() ? "Versione personalizzata: verifica il procedimento." : ""].filter(Boolean).join(" ");
  $("saved").textContent = isModified() ? "Le tue modifiche sono salvate su questo dispositivo." : "";
  $("reset").hidden = !isModified();
  save();
  exportCard();
}

function steps() {
  const r = state.active, v = state.original, box = $("steps");
  box.replaceChildren(...v.steps.filter(s => s.md).map(s => el("section", null, "step-block",
    ...(s.title ? [el("h3", s.title)] : []),
    markdown(s.md, r.path, { headingShift: 2, checklist: true }))));
  if (!box.children.length) box.append(el("p", "Consulta la scheda completa."));
}

function related() {
  const r = state.active;
  const others = state.recipes.filter(x => x !== r && x.cat === r.cat)
    .concat(state.recipes.filter(x => x !== r && x.cat !== r.cat).slice(0, 2))
    .slice(0, 6);
  $("related").replaceChildren(...others.map(x => card(x, x.v.filter(v => v.recommended))));
  $("related-box").hidden = !others.length;
}

// Schede (tab)
function selectTab(name, focus = true) {
  state.tab = name;
  for (const b of $("tabs").querySelectorAll("button")) {
    const on = b.dataset.tab === name;
    b.setAttribute("aria-selected", on);
    b.tabIndex = on ? 0 : -1;
    if (on && focus) b.focus();
  }
  for (const t of ["ingredienti", "preparazione", "note", "app"]) $("tab-" + t).hidden = t !== name;
  if (name === "note") loadComments();
}
$("tabs").addEventListener("click", e => { const b = e.target.closest("button[data-tab]"); if (b) selectTab(b.dataset.tab, false); });
$("tabs").addEventListener("keydown", e => {
  if (!["ArrowRight", "ArrowLeft"].includes(e.key)) return;
  const tabs = [...$("tabs").querySelectorAll("button")], i = tabs.findIndex(b => b.dataset.tab === state.tab);
  selectTab(tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length].dataset.tab);
});

// ---------------------------------------------------------------------------
// Note, voto e commenti
// ---------------------------------------------------------------------------

function notesTab() {
  const r = state.active;
  const rating = store.get("voto:" + r.slug, 0);
  $("stars").replaceChildren(...[1, 2, 3, 4, 5].map(k => {
    const b = button(k <= rating ? "★" : "☆", "star" + (k <= rating ? " on" : ""), () => {
      const now = store.get("voto:" + r.slug, 0) === k ? 0 : k;
      store.set("voto:" + r.slug, now || null);
      notesTab();
      toast(now ? "Voto salvato: " + now + "/5" : "Voto tolto");
    }, k + " stelle su 5");
    b.setAttribute("role", "radio");
    b.setAttribute("aria-checked", k === rating);
    return b;
  }));
  $("my-rating").textContent = rating ? "★".repeat(rating) + "☆".repeat(5 - rating) + "  il tuo voto" : "";
  $("my-note").value = store.get("nota:" + r.slug, "");
  const issueTitle = "Commento: " + r.title;
  const issueBody = "Ricetta: " + r.slug + "\n\nScrivi qui il tuo commento (cosa è piaciuto, cosa cambieresti, com'è venuta).\n";
  $("comment-new").href = REPO + "/issues/new?title=" + encodeURIComponent(issueTitle) + "&body=" + encodeURIComponent(issueBody);
  $("comments").replaceChildren(el("p", "I commenti si caricano quando apri questa sezione.", "muted small"));
}
$("my-note").addEventListener("input", e => { if (state.active) store.set("nota:" + state.active.slug, e.target.value.trim() ? e.target.value : null); });

function sheetNotes() {
  const r = state.active, v = state.original;
  const md = [...(v.sheetNotes || [])].join("\n\n");
  $("sheet-notes").replaceChildren(md ? markdown(md, r.path) : el("p", "Nessuna nota per questa versione.", "muted"));
}

/** Commenti pubblici: issue GitHub aperte che citano la ricetta. Una sola richiesta per visita. */
async function loadComments() {
  const r = state.active, box = $("comments");
  if (!r) return;
  try {
    if (!state.comments) {
      box.replaceChildren(el("p", "Caricamento commenti…", "muted small"));
      const res = await fetch(ISSUES_API, { headers: { Accept: "application/vnd.github+json" } });
      if (!res.ok) throw Error("HTTP " + res.status);
      state.comments = (await res.json()).filter(i => !i.pull_request);
    }
    if (state.active !== r) return;
    const mine = state.comments.filter(i => (i.body || "").includes("Ricetta: " + r.slug) || i.title === "Commento: " + r.title);
    box.replaceChildren(...mine.map(i => {
      const text = (i.body || "").replace("Ricetta: " + r.slug, "").replace(/Scrivi qui il tuo commento[^\n]*\n?/, "").trim();
      const a = el("a", i.comments ? i.comments + " risposte" : "Rispondi", "small");
      Object.assign(a, { href: i.html_url, target: "_blank", rel: "noopener" });
      return el("article", null, "comment",
        el("div", null, "comment-head", el("strong", i.user?.login || "anonimo"), el("span", new Date(i.created_at).toLocaleDateString("it-IT"), "muted small")),
        el("p", text.length > 400 ? text.slice(0, 400) + "…" : text || "(senza testo)"),
        a);
    }));
    if (!mine.length) box.append(el("p", "Ancora nessun commento: sii il primo!", "muted"));
  } catch (e) {
    box.replaceChildren(el("p", "Commenti non disponibili in questo momento.", "muted small"));
    console.warn("Commenti", e);
  }
}

// ---------------------------------------------------------------------------
// Esportazione per le app conta calorie
// ---------------------------------------------------------------------------

function foodName(r, v) {
  return r.title + (r.v.length > 1 ? " – " + v.label : "");
}

function exportCard() {
  const r = state.active, v = state.original, n = state.current;
  const box = $("export");
  if (!n) { box.replaceChildren(el("p", "Completa i dati degli ingredienti per esportare i valori.", "muted")); return; }
  const weight = portionWeight();
  const fields = [
    ["Nome", foodName(r, v)],
    ["Porzione", "1 porzione"],
    ["Energia", exact(n[0], 0), "kcal"],
    ["Carboidrati", exact(n[1], 1), "g"],
    ["Proteine", exact(n[2], 2), "g"],
    ["Grassi", exact(n[3], 3), "g"],
  ];
  box.replaceChildren(
    ...(isCustom() ? [el("p", "Valori della tua versione personalizzata.", "pill rec")] : []),
    ...fields.map(([label, value, unit], k) => el("div", null, "field-row" + (k === 0 ? " name" : ""),
      el("span", label, "field-label"),
      el("span", null, "field-value", el("b", value), ...(unit ? [el("small", " " + unit)] : [])),
      button("Copia", "copy-btn", () => copy(value, label + " copiato"), "Copia " + label))),
    ...(weight > 0 ? [el("p", "Peso indicativo di una porzione: circa " + kcal(weight) + " g di ingredienti a crudo, acqua esclusa. Il peso cotto cambia: per l’app usa «1 porzione» come unità.", "muted small")] : []));
}

function exportText(r, v, n, extra = "") {
  return [foodName(r, v), "Porzione: 1 porzione" + extra,
    "Energia: " + exact(n[0], 0) + " kcal", "Carboidrati: " + exact(n[1], 1) + " g",
    "Proteine: " + exact(n[2], 2) + " g", "Grassi: " + exact(n[3], 3) + " g"].join("\n");
}

$("export-copy").onclick = () => { if (state.current) copy(exportText(state.active, state.original, state.current) + "\n" + absoluteUrl(recipeUrl(state.active, state.original.key)), "Valori copiati"); };
$("export-share").onclick = () => share(exportText(state.active, state.original, state.current || state.original.n));
$("share").onclick = () => share(state.active.title + " · " + kcal((state.current || state.original.n)[0]) + " kcal a porzione");

async function share(text) {
  const url = absoluteUrl(recipeUrl(state.active, state.original.key));
  if (navigator.share) { try { await navigator.share({ title: state.active.title, text, url }); return; } catch (e) { if (e.name === "AbortError") return; } }
  copy(text + "\n" + url, "Copiato: puoi incollarlo dove vuoi");
}

// ---------------------------------------------------------------------------
// Menu del giorno (il «carrello»)
// ---------------------------------------------------------------------------

/** Istantanea di una ricetta per il menu: valori per porzione e ingredienti per la spesa. */
function snapshot(r, v, n, items, cook, custom) {
  const factor = 1 / v.servings;
  return {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    slug: r.slug, key: v.key, title: r.title, label: r.v.length > 1 ? v.label : "", emoji: emojiOf(r),
    n: n.map(x => Math.round(x * 10) / 10), custom, cook,
    ingredients: items.filter(i => !i.removed).map(i => ({ name: displayName(i), amount: i.amount === null ? null : i.amount * factor, unit: i.unit, quantity: i.quantity })),
  };
}

function addToMenu(entry, eat) {
  const m = menu();
  m.push({ ...entry, eat, shoppingPerPortion: true });
  store.set(menuKey(), m);
  store.set(shopKey(), null);
  updateBadges();
  if (document.body.dataset.view === "home") renderHome();
  toast("Aggiunto al menu · " + kcal(entry.n[0] * eat) + " kcal", ["Menu", () => { location.hash = "#/menu"; }]);
}

/** Aggiunta rapida dal catalogo: versione consigliata, valori della scheda, 1 porzione. */
function quickAdd(r, v) {
  const items = v.groups.flatMap(g => g.items.map(i => ({ ...i, index: 0, oldProfile: i.profile, removed: false })));
  addToMenu(snapshot(r, v, v.n, items, v.servings, false), 1);
}

/** Pannello «Aggiungi al menu» dalla scheda prodotto. */
$("cta-add").onclick = () => {
  const r = state.active, v = state.original, n = state.current;
  if (!n) { toast("Completa i dati degli ingredienti prima di aggiungere"); return; }
  let eat = 1;
  const total = el("b");
  const refresh = () => { total.textContent = kcal(n[0] * eat) + " kcal"; };
  refresh();
  const add = button("Aggiungi al menu", "primary block", () => {
    addToMenu(snapshot(r, v, n, state.items, state.servings, isCustom()), eat);
    closeSheet();
  });
  openSheet("Aggiungi al menu", el("div", null, "stack",
    el("p", null, "sheet-item", el("span", emojiOf(r), "mini-emoji"), el("span", null, null, el("strong", r.title), el("br"), el("small", r.v.length > 1 ? v.label : "", "muted"))),
    el("div", null, "row-between", el("span", "Porzioni che mangi", "label"),
      stepper(1, { min: 0.5, max: 20, step: 0.5, label: "Porzioni che mangi", onchange: x => { eat = x; refresh(); } })),
    el("div", null, "row-between total-line", el("span", "Totale"), total),
    add));
};

function dayTotals(items = menu()) {
  return items.reduce((t, x) => t.map((s, j) => s + x.n[j] * x.eat), [0, 0, 0, 0]);
}

function updateBadges() {
  const m = menu();
  $("menu-badge").hidden = !m.length;
  $("menu-badge").textContent = m.length;
  const pill = $("day-pill");
  pill.hidden = !m.length;
  if (m.length) pill.textContent = "🍽️ " + kcal(dayTotals(m)[0]) + " / " + kcal(state.target[0]) + " kcal";
}

function ring(value, target) {
  const pct = Math.min(1, value / target), r = 42, c = 2 * Math.PI * r;
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 100 100");
  svg.setAttribute("class", "ring" + (value > target ? " over" : ""));
  svg.setAttribute("aria-hidden", "true");
  const bg = document.createElementNS(ns, "circle"), fg = document.createElementNS(ns, "circle");
  for (const x of [bg, fg]) { x.setAttribute("cx", 50); x.setAttribute("cy", 50); x.setAttribute("r", r); }
  bg.setAttribute("class", "ring-bg");
  fg.setAttribute("class", "ring-fg");
  fg.setAttribute("stroke-dasharray", c);
  fg.setAttribute("stroke-dashoffset", c * (1 - pct));
  svg.append(bg, fg);
  return svg;
}

function renderMenu() {
  const m = menu(), t = dayTotals(m), target = state.target;
  $("menu-actions").hidden = !m.length;
  if (!m.length) {
    $("menu-summary").replaceChildren();
    $("menu-list").replaceChildren(emptyState("🧺", "Il menu è vuoto", "Tocca «+» su una ricetta o «Aggiungi al menu» nella scheda per comporre la giornata."));
    return;
  }
  const left = target[0] - t[0];
  $("menu-summary").replaceChildren(
    el("div", null, "ring-box", ring(t[0], target[0]),
      el("div", null, "ring-text", el("b", kcal(t[0])), el("small", "di " + kcal(target[0]) + " kcal")),
      el("p", left >= 0 ? "Ti restano " + kcal(left) + " kcal" : "Oltre di " + kcal(-left) + " kcal", "ring-caption")),
    el("div", null, "summary-macros", ...MACROS.map(([label, unit, i, cls], k) => {
      const tg = target[[2, 1, 3][k]], val = t[i];
      const bar = el("div", null, "meter " + cls + (val > tg ? " over" : ""), el("span"));
      bar.firstChild.style.width = Math.min(100, val / tg * 100) + "%";
      return el("div", null, "summary-macro", el("div", null, "row-between", el("span", label), el("small", fmt(val) + " / " + fmt(tg) + " " + unit)), bar);
    })));
  const list = $("menu-list");
  list.replaceChildren();
  {
    const items = m;
    for (const x of items) {
      const link = el("a", null, "menu-name", el("strong", x.title), ...(x.label ? [el("small", x.label)] : []), ...(x.custom ? [el("small", "personalizzata", "pill rec")] : []));
      link.href = "#/r/" + x.slug + "?v=" + encodeURIComponent(x.key);
      list.append(el("article", null, "menu-item",
        el("span", x.emoji, "mini-emoji"),
        el("div", null, "menu-main", link,
          el("span", kcal(x.n[0] * x.eat) + " kcal · " + fmt(x.n[2] * x.eat) + " g proteine", "muted small")),
        el("div", null, "menu-side",
          stepper(x.eat, { min: 0.5, max: 20, step: 0.5, label: "Porzioni di " + x.title, onchange: v => setMenu(x.id, { eat: v }) }),
          button("Rimuovi", "link danger", () => removeFromMenu(x.id)))));
    }
  }
}

function setMenu(id, patch) {
  store.set(menuKey(), menu().map(x => x.id === id ? { ...x, ...patch } : x));
  store.set(shopKey(), null);
  updateBadges();
  renderMenu();
}
function removeFromMenu(id) {
  const before = menu();
  store.set(menuKey(), before.filter(x => x.id !== id));
  store.set(shopKey(), null);
  updateBadges();
  renderMenu();
  toast("Rimossa dal menu", ["Annulla", () => { store.set(menuKey(), before); updateBadges(); renderMenu(); }]);
}
$("menu-clear").onclick = () => {
  const before = menu();
  store.set(menuKey(), []);
  store.set(shopKey(), null);
  updateBadges();
  renderMenu();
  toast("Menu svuotato", ["Annulla", () => { store.set(menuKey(), before); updateBadges(); renderMenu(); }]);
};

/** Riepilogo del menu: una scheda per alimento da creare nell'app, più i totali. */
$("menu-export").onclick = () => {
  const m = menu(), t = dayTotals(m);
  const lines = [];
  const box = el("div", null, "stack");
  box.append(el("p", "Per ogni piatto crea (una volta sola) un alimento personalizzato con i valori di 1 porzione, poi registralo nel diario con il numero di porzioni indicato.", "muted small"));
  for (const x of m) {
    const name = x.title + (x.label ? " – " + x.label : "");
    const text = [name, "Porzione: 1 porzione", "Energia: " + exact(x.n[0], 0) + " kcal", "Carboidrati: " + exact(x.n[1], 1) + " g",
      "Proteine: " + exact(x.n[2], 2) + " g", "Grassi: " + exact(x.n[3], 3) + " g"].join("\n");
    lines.push(fmt(x.eat) + (x.eat === 1 ? " porzione" : " porzioni"), text, "");
    box.append(el("article", null, "export-mini",
      el("div", null, "row-between", el("strong", x.emoji + " " + name), el("span", "×" + fmt(x.eat), "pill")),
      el("p", "1 porzione: " + exact(x.n[0], 0) + " kcal · C " + exact(x.n[1], 1) + " g · P " + exact(x.n[2], 2) + " g · G " + exact(x.n[3], 3) + " g", "small"),
      button("Copia questo alimento", "ghost small-btn", () => copy(text, "Alimento copiato"))));
  }
  lines.push("TOTALE GIORNATA", "Energia: " + kcal(t[0]) + " kcal · Carboidrati: " + fmt(t[1]) + " g · Proteine: " + fmt(t[2]) + " g · Grassi: " + fmt(t[3]) + " g");
  box.append(
    el("p", "Totale: " + kcal(t[0]) + " kcal · C " + fmt(t[1]) + " g · P " + fmt(t[2]) + " g · G " + fmt(t[3]) + " g", "total-line"),
    button("Copia tutto il riepilogo", "primary block", () => copy(lines.join("\n"), "Riepilogo copiato")));
  openSheet("Riepilogo per l’app", box);
};

// ---------------------------------------------------------------------------
// Lista della spesa
// ---------------------------------------------------------------------------

function shoppingList() {
  const map = new Map();
  for (const x of menu()) {
    for (const i of x.ingredients || []) {
      if (/^acqua|^sale\b/i.test(i.name)) continue;
      const key = norm(i.name.split(",")[0].replace(/\s+(per|da|nell|ungere).*$/, "")) + "|" + i.unit;
      const base = i.name.split(",")[0];
      const cur = map.get(key) || { name: base.charAt(0).toUpperCase() + base.slice(1), unit: i.unit, amount: 0, qb: false, from: new Set() };
      if (i.amount === null) cur.qb = true; else cur.amount += i.amount * x.eat / (x.shoppingPerPortion ? 1 : (x.cook || 1));
      cur.from.add(x.title);
      map.set(key, cur);
    }
  }
  return [...map.entries()].map(([key, v]) => ({ key, ...v })).sort((a, b) => a.name.localeCompare(b.name, "it"));
}

function renderSpesa() {
  const list = shoppingList(), checks = store.get(shopKey(), {});
  $("spesa-actions").hidden = !list.length;
  if (!list.length) { $("spesa-list").replaceChildren(emptyState("🛒", "Nessun ingrediente", "Aggiungi ricette al menu: qui trovi tutto quello che serve comprare.")); return; }
  const row = i => {
    const box = el("input");
    box.type = "checkbox";
    box.checked = Boolean(checks[i.key]);
    box.onchange = () => { const c = store.get(shopKey(), {}); if (box.checked) c[i.key] = 1; else delete c[i.key]; store.set(shopKey(), c); li.classList.toggle("done", box.checked); };
    const qty = (i.amount ? fmt(i.amount, i.amount < 10 ? 1 : 0) + " " + i.unit : "") + (i.qb ? (i.amount ? " + " : "") + "q.b." : "");
    const li = el("li", null, box.checked ? "done" : "",
      el("label", null, null, box, el("span", null, "shop-name", el("span", i.name), el("small", [...i.from].join(" · "), "muted")), el("b", qty)));
    return li;
  };
  $("spesa-list").replaceChildren(...groupFoods(list).map(({macro,categories}) => {
    const section = el("section",null,"shop-macro",el("h2",macro,"food-macro-title"));
    for (const {category,items} of categories) section.append(el("h3",category,"food-category-title"),el("ul",null,"shop-list",...items.map(row)));
    return section;
  }));
}
$("spesa-copy").onclick = () => copy(shoppingList().map(i => "- " + i.name + ": " + (i.amount ? fmt(i.amount, i.amount < 10 ? 1 : 0) + " " + i.unit : "") + (i.qb ? " q.b." : "")).join("\n"), "Lista copiata");
$("spesa-reset").onclick = () => { store.set(shopKey(), null); renderSpesa(); };

// ---------------------------------------------------------------------------
// Controlli della scheda prodotto
// ---------------------------------------------------------------------------

function setServings(n) {
  if (Number.isInteger(n) && n >= 1 && n <= 100) { state.servings = n; $("servings").value = n; draw(); }
}
$("servings").oninput = () => setServings(Number($("servings").value));
$("less").onclick = () => setServings(state.servings - 1);
$("more").onclick = () => setServings(state.servings + 1);
$("reset").onclick = () => { store.set(editKey(), null); loadItems(true); toast("Ricetta originale ripristinata"); };
$("edit-toggle").onclick = () => { state.editing = !state.editing; draw(); };
$("add").onclick = () => {
  const sel = el("select");
  sel.setAttribute("aria-label","Scegli ingrediente da aggiungere");
  const placeholder = el("option","Seleziona un ingrediente"); placeholder.value=""; sel.append(placeholder);
  for (const {macro,categories} of groupFoods(state.profiles.map((profile,j)=>({...profile,j})))) {
    for (const {category,items} of categories) {
      if (macro === "Non classificati") continue;
      const group = el("optgroup"); group.label=macro+" · "+category;
      for (const p of items) { const opt=el("option",p.name);opt.value=p.j;group.append(opt); }
      sel.append(group);
    }
  }
  const add=button("Aggiungi ingrediente","primary block",()=>{
    if (sel.value==="") return;
    const j=Number(sel.value), p=state.profiles[j];
    state.items.push({name:p.name,amount:0,oldAmount:0,unit:p.unit==="both"?"g":p.unit,max:null,quantity:"q.b.",profile:j,oldProfile:-1,index:-1,g:-1});
    closeSheet();draw();
  });
  openSheet("Aggiungi ingrediente",el("div",null,"stack",sel,add));
};
$("fav").onclick = () => toggleFavorite(state.active, $("fav"));
$("copy-list").onclick = () => {
  const factor = state.servings / state.original.servings;
  const lines = [state.active.title + (state.active.v.length > 1 ? " · " + state.original.label : "") + " · " + state.servings + " porzioni", ""];
  const groups = state.original.groups.map((g, gi) => [g.title, gi]).concat([["Ingredienti aggiunti", -1]]);
  for (const [title, gi] of groups) {
    const items = state.items.filter(i => i.g === gi && !i.removed);
    if (!items.length) continue;
    if (title) lines.push(title.toUpperCase());
    items.forEach(i => lines.push("- " + displayName(i) + ": " + displayQty(i, factor)));
    lines.push("");
  }
  copy(lines.join("\n").trim(), "Lista degli ingredienti copiata");
};

// Titolo nella barra in alto quando il nome della ricetta esce dallo schermo.
window.addEventListener("scroll", () => {
  if ($("view-recipe").hidden) return;
  document.body.classList.toggle("scrolled", $("detail-title").getBoundingClientRect().bottom < 60);
}, { passive: true });

start();
