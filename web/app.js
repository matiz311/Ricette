"use strict";
// =============================================================================
// Interfaccia del ricettario
// -----------------------------------------------------------------------------
// Due viste gestite dall'indirizzo (hash):
//   #/                         elenco con ricerca e filtri
//   #/r/<categoria>/<scheda>?v=<versione>   scheda della ricetta
// I dati arrivano da web/model.js, i piatti illustrati da web/plate.js; questo file si occupa solo di mostrarli
// e di gestire le personalizzazioni (salvate in localStorage).
// =============================================================================

const REPO = "https://github.com/matiz311/Ricette";
const RAW = "https://raw.githubusercontent.com/matiz311/Ricette/main/";
const PREVIEW = /\/pr-preview\/pr-\d+\//.test(location.pathname);
const STORAGE = "ricettario:v2:" + (PREVIEW ? location.pathname.replace(/index\.html$/, "") + ":" : "");
const CATEGORIES = { "pasta": "Pasta", "risotti": "Risotti", "piatti-unici": "Piatti in padella", "al-forno": "Piatti al forno", "zuppe": "Zuppe e minestre", "pizze-e-piadine": "Pizze e piadine" };
const MACROS = [["Energia", "kcal", 0], ["Proteine", "g", 2], ["Carboidrati", "g", 1], ["Grassi", "g", 3]];

// Rispetta la preferenza di sistema "riduci movimento".
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const scrollMode = () => calm() ? "auto" : "smooth";

/** Aggiorna la pagina con una transizione animata, se il browser la supporta. */
function transition(change, after = () => {}) {
  if (!document.startViewTransition || calm()) { change(); after(); return; }
  const t = document.startViewTransition(change);
  t.ready.catch(() => {}); // transizione saltata (es. scheda in secondo piano): la modifica avviene comunque
  t.finished.finally(after);
}

const $ = id => document.getElementById(id);

const state = {
  recipes: [], profiles: [],
  filters: { q: "", cat: "", protein: false, sort: "title" },
  active: null,     // ricetta aperta
  original: null,   // variante selezionata, valori della scheda
  items: [],        // ingredienti modificabili
  servings: 1,
  listScroll: 0,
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

/** Icona definita in index.html; nessuna se la categoria non ne ha una. */
function icon(name) {
  if (!$("i-" + name)) return "";
  const ns = "http://www.w3.org/2000/svg", svg = document.createElementNS(ns, "svg"), use = document.createElementNS(ns, "use");
  svg.setAttribute("class", "icon");
  svg.setAttribute("aria-hidden", "true");
  use.setAttribute("href", "#i-" + name);
  svg.append(use);
  return svg;
}

function options(select, values) {
  select.replaceChildren(...values.map(([value, name]) => { const o = el("option", name); o.value = value; return o; }));
}

/** Numero all'italiana; kcal intere, grammi con un decimale. */
function fmt(n, digits = 1) {
  return Number.isFinite(n) ? new Intl.NumberFormat("it-IT", { maximumFractionDigits: digits }).format(n) : "—";
}
const kcal = n => fmt(n, 0);

function categoryName(cat) { return CATEGORIES[cat] || cat.replaceAll("-", " "); }

/** Carica un file dal sito; se non c'è (es. anteprima locale) usa GitHub. */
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
  try {
    const [index, sources] = await Promise.all([load("README.md"), load("FONTI_NUTRIZIONALI.md")]);
    state.profiles = catalog(sources);
    const list = paths(index);
    const all = await Promise.allSettled(list.map(async p => parse(p, await load(p), state.profiles)));
    state.recipes = all.filter(x => x.status === "fulfilled").map(x => x.value);
    all.filter(x => x.status === "rejected").forEach(x => console.error(x.reason));
    buildFilters();
    renderList();
    ideas();
    const errors = all.length - state.recipes.length;
    if (errors) $("status").textContent += " · " + errors + " schede non leggibili: controlla il README e il formato Markdown.";
    route(true);
  } catch (e) {
    $("recipes").replaceChildren();
    $("status").textContent = "Impossibile caricare il ricettario. Consulta la repository e riprova.";
    console.error(e);
  }
}

function parseHash() {
  const [path, query] = location.hash.replace(/^#\/?/, "").split("?");
  const params = new URLSearchParams(query || "");
  if (path.startsWith("r/")) return { view: "recipe", slug: path.slice(2), v: params.get("v") };
  return { view: "list", cat: params.get("cat") };
}

function route(first) {
  if (!state.recipes.length) return;
  const h = parseHash();
  if (h.view === "recipe") {
    const r = state.recipes.find(x => x.slug === h.slug);
    if (r) {
      if (first || $("list-view").hidden) return showRecipe(r, h.v);
      // Titolo e piatto della scheda in elenco diventano quelli della pagina.
      const shared = morph(r.slug);
      return transition(() => { shared.forEach(n => { n.style.viewTransitionName = ""; }); showRecipe(r, h.v); });
    }
  }
  if ($("detail-view").hidden) return showList(h.cat);
  const slug = state.active?.slug;
  let shared = [];
  transition(() => { showList(h.cat); shared = morph(slug); }, () => shared.forEach(n => { n.style.viewTransitionName = ""; }));
}

/** Collega titolo e piatto di una scheda visibile alla pagina della ricetta, per la transizione. */
function morph(slug) {
  const c = [...document.querySelectorAll("#recipes .card")].find(c => c.dataset.slug === slug);
  const box = c?.getBoundingClientRect();
  if (!box || box.bottom < 0 || box.top > innerHeight) return [];
  return [[".card-title", "recipe-title"], [".plate", "recipe-plate"]].map(([selector, name]) => {
    const n = c.querySelector(selector);
    n.style.viewTransitionName = name;
    return n;
  });
}

function showList(cat) {
  const wasDetail = !$("detail-view").hidden;
  const changed = (cat || "") !== state.filters.cat;
  if (changed) { state.filters.cat = cat || ""; buildFilters(); renderList(); }
  $("detail-view").hidden = true;
  $("list-view").hidden = false;
  document.title = "Ricettizzo";
  state.active = null;
  if (wasDetail) window.scrollTo(0, changed ? 0 : state.listScroll);
  if (state.focusSearch) { state.focusSearch = false; $("search").focus(); }
}

window.addEventListener("hashchange", () => route(false));

// I link interni alla pagina (indice, "vai al contenuto") scorrono senza cambiare vista.
document.addEventListener("click", e => {
  const a = e.target.closest('a[href^="#"]');
  if (!a || a.getAttribute("href").startsWith("#/")) return;
  const target = document.getElementById(a.getAttribute("href").slice(1));
  if (target) { e.preventDefault(); target.scrollIntoView({ behavior: scrollMode(), block: "start" }); }
});

// ---------------------------------------------------------------------------
// Elenco
// ---------------------------------------------------------------------------

/** Versioni consigliate che rispettano i filtri. */
function eligible(r) {
  const { protein } = state.filters;
  return r.v.filter(v => v.recommended && (!protein || v.n[2] >= 30));
}

function buildFilters() {
  const f = state.filters;
  const counts = {};
  state.recipes.forEach(r => { counts[r.cat] = (counts[r.cat] || 0) + 1; });
  const chip = (value, label) => {
    const b = el("button", null, "chip", icon(value), label);
    b.type = "button";
    b.dataset.cat = value;
    b.onclick = () => {
      f.cat = f.cat === value ? "" : value;
      // La categoria resta nell'indirizzo: "indietro" ritrova l'elenco com'era.
      history.replaceState(null, "", f.cat ? "#/?cat=" + f.cat : "#/");
      refilter();
      const bar = $("category-chips"), top = bar.previousElementSibling.getBoundingClientRect().bottom + scrollY - 56;
      if (scrollY > top) window.scrollTo({ top, behavior: scrollMode() });
    };
    return b;
  };
  // I pulsanti si creano una volta sola: poi cambia lo stato, senza perdere il focus.
  if (!$("category-chips").children.length) $("category-chips").append(
    chip("", "Tutte · " + state.recipes.length),
    ...Object.keys(CATEGORIES).filter(k => counts[k]).concat(Object.keys(counts).filter(k => !CATEGORIES[k]))
      .map(k => chip(k, categoryName(k) + " · " + counts[k])));
  for (const b of $("category-chips").children) {
    const on = f.cat === b.dataset.cat;
    b.setAttribute("aria-pressed", on);
    if (on) reveal(b);
  }
  $("protein").checked = f.protein;
  $("sort").value = f.sort;
  $("search").value = f.q;
}

/** Porta un elemento al centro della sua barra a scorrimento orizzontale. */
function reveal(item) {
  const bar = item.parentElement;
  bar.scrollTo({ left: item.offsetLeft - (bar.clientWidth - item.offsetWidth) / 2, behavior: scrollMode() });
}

/** Applica i filtri spostando le schede verso la nuova posizione. */
function refilter() {
  const name = on => document.querySelectorAll("#recipes .card").forEach(c => { c.style.viewTransitionName = on ? "card-" + c.dataset.slug.replaceAll("/", "-") : ""; });
  name(true);
  transition(() => { buildFilters(); renderList(); name(true); }, () => name(false));
}

function range(vs, i) {
  const a = vs.map(v => v.n[i]), lo = Math.min(...a), hi = Math.max(...a), f = i ? fmt : kcal;
  return f(lo) + (Math.round(lo) === Math.round(hi) ? "" : "–" + f(hi));
}

/** Barra: quota di calorie da proteine, carboidrati e grassi (4, 4 e 9 kcal/g). */
function macroBar([, carbs, protein, fat]) {
  const parts = [["protein", "proteine", protein * 4], ["carbs", "carboidrati", carbs * 4], ["fat", "grassi", fat * 9]];
  const total = parts.reduce((s, p) => s + p[2], 0);
  const bar = el("span", null, "macro-bar");
  if (!(total > 0) || parts.some(p => p[2] < 0)) return bar;
  bar.setAttribute("role", "img");
  bar.setAttribute("aria-label", "Calorie da " + parts.map(p => p[1] + " " + Math.round(p[2] / total * 100) + "%").join(", "));
  bar.append(...parts.map(([cls, , v]) => { const s = el("span", null, cls); s.style.flexGrow = v / total; return s; }));
  return bar;
}

/** Tempo indicato nella riga di servizio della scheda, se c'è. */
function timeOf(r) {
  const t = r.meta.split(" · ").find(x => /\d\s*(min|h\b|or[ae])/.test(x));
  return t ? t.replace(/ circa$/, "").replace("minuti", "min") : "";
}

/** Piatto illustrato di una versione. */
function platedVersion(r, v) {
  return plate(r.cat, v.groups.flatMap(g => g.items), v.servings);
}

/** Tre piatti a caso, di categorie diverse, nella testata dell'elenco. */
function ideas() {
  const mixed = state.recipes.map(r => [Math.random(), r]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  const picks = mixed.filter((r, i) => mixed.findIndex(x => x.cat === r.cat) === i).slice(0, 3);
  $("hero-art").replaceChildren(...picks.map(r => {
    const a = el("a", null, null, platedVersion(r, r.v.find(v => v.recommended) || r.v[0]));
    a.href = "#/r/" + r.slug;
    a.title = r.title;
    a.setAttribute("aria-label", r.title);
    return a;
  }));
}

function card(r, vs = eligible(r)) {
  const a = el("a", null, "card");
  a.href = "#/r/" + r.slug + "?v=" + encodeURIComponent(vs[0].key);
  a.dataset.slug = r.slug;
  a.dataset.cat = r.cat;
  const time = timeOf(r);
  const kinds = r.parts ? r.parts.impasti.length + (r.parts.impasti.length === 1 ? " impasto · " : " impasti · ") + r.parts.condimenti.length + (r.parts.condimenti.length === 1 ? " condimento" : " condimenti")
    : r.v.length > 1 ? r.v.length + " versioni" : "";
  a.append(el("span", null, "card-art", platedVersion(r, vs[0])), el("span", null, "card-body",
    el("strong", r.title, "card-title"),
    time ? el("span", null, "card-time", icon("tempo"), time) : "",
    el("span", null, "card-nums",
      el("span", range(vs, 0) + " kcal"),
      el("span", range(vs, 2) + " g proteine")),
    macroBar(vs[0].n),
    el("small", "per porzione" + (kinds ? " · " + kinds : ""), "muted")));
  return a;
}

function renderList() {
  const f = state.filters, q = norm(f.q.trim());
  const filtered = state.recipes.filter(r => (!f.cat || r.cat === f.cat) && eligible(r).length && (!q || norm(r.title + " " + r.md).includes(q)));
  const metric = (r, i, fn) => fn(...eligible(r).map(v => v.n[i]));
  filtered.sort((a, b) => f.sort === "protein" ? metric(b, 2, Math.max) - metric(a, 2, Math.max)
    : f.sort === "energy" ? metric(a, 0, Math.min) - metric(b, 0, Math.min)
    : a.title.localeCompare(b.title, "it"));
  const order = [...Object.keys(CATEGORIES), ...new Set(filtered.map(r => r.cat))];
  const cats = [...new Set(order)].filter(c => filtered.some(r => r.cat === c));
  $("recipes").replaceChildren(...cats.map(c => {
    const items = filtered.filter(r => r.cat === c);
    return el("section", null, "group",
      el("h2", null, "group-title", icon(c), categoryName(c), el("span", " " + items.length, "count")),
      el("div", null, "grid", ...items.map(r => card(r))));
  }));
  const versions = filtered.reduce((s, r) => s + eligible(r).length, 0);
  $("status").textContent = filtered.length + " di " + state.recipes.length + " ricette" + (versions > filtered.length ? " · " + versions + " versioni consigliate" : "");
  $("clear").hidden = !(f.q || f.cat || f.protein);
  if (!filtered.length) $("recipes").append(el("p", "Nessuna ricetta corrisponde. Prova un altro ingrediente o azzera i filtri.", "empty"));
}

$("search").addEventListener("input", e => { state.filters.q = e.target.value; renderList(); });
$("sort").addEventListener("input", e => { state.filters.sort = e.target.value; refilter(); });
$("protein").addEventListener("input", e => { state.filters.protein = e.target.checked; refilter(); });
$("clear").onclick = () => { Object.assign(state.filters, { q: "", cat: "", protein: false }); history.replaceState(null, "", "#/"); refilter(); };
document.addEventListener("keydown", e => {
  if (e.key === "/" && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) {
    e.preventDefault();
    goSearch();
  }
});

/** Porta alla ricerca da qualsiasi pagina. */
function goSearch() {
  if (!$("list-view").hidden) $("search").focus();
  else { state.focusSearch = true; location.hash = "#/"; }
}
$("go-search").onclick = goSearch;
document.querySelector(".brand").addEventListener("click", () => {
  if (!$("list-view").hidden) window.scrollTo({ top: 0, behavior: scrollMode() });
});

// ---------------------------------------------------------------------------
// Scheda ricetta
// ---------------------------------------------------------------------------

function showRecipe(r, key) {
  if (!$("list-view").hidden) state.listScroll = window.scrollY;
  const variant = r.v.find(v => v.key === key) || r.v.find(v => v.recommended) || r.v[0];
  const sameRecipe = state.active === r;
  state.active = r;
  $("list-view").hidden = true;
  $("detail-view").hidden = false;
  document.title = r.title + " · Ricettizzo";
  if (!sameRecipe) {
    $("detail-title").textContent = r.title;
    $("crumb-cat").textContent = categoryName(r.cat);
    $("crumb-cat").href = "#/?cat=" + r.cat;
    $("intro").replaceChildren(markdown(r.intro || "", r.path));
    $("intro").hidden = !r.intro;
    $("edit").href = REPO + "/edit/main/" + r.path;
    $("full").replaceChildren(markdown(r.md.replace(/^# .+$/m, ""), r.path));
    $("copy-status").textContent = "";
    related();
    setEditing(false);
  }
  selectVariant(variant);
  if (!sameRecipe) expandIntro(false);
  spy();
  if (!sameRecipe) { window.scrollTo(0, 0); $("detail-title").focus({ preventScroll: true }); }
}

/** Le introduzioni lunghe partono accorciate, così gli ingredienti restano vicini. */
function expandIntro(on) {
  const box = $("intro"), b = $("more-intro");
  box.classList.toggle("short", !on);
  b.setAttribute("aria-expanded", on);
  b.textContent = on ? "Riduci" : "Leggi tutto";
  if (!on) b.hidden = box.scrollHeight <= box.clientHeight + 2;
}
$("more-intro").onclick = () => expandIntro($("more-intro").getAttribute("aria-expanded") !== "true");

/** Evidenzia nell'indice la sezione che si sta leggendo. */
function spy() {
  if ($("detail-view").hidden) return;
  const links = [...document.querySelectorAll(".toc a")];
  const atEnd = scrollY > 0 && innerHeight + scrollY >= document.documentElement.scrollHeight - 2;
  const current = atEnd ? links.at(-1)
    : links.filter(a => document.querySelector(a.hash).getBoundingClientRect().top < innerHeight * .35).at(-1);
  for (const a of links) {
    if (a === current && !a.hasAttribute("aria-current")) { a.setAttribute("aria-current", "true"); reveal(a); }
    else if (a !== current) a.removeAttribute("aria-current");
  }
}
window.addEventListener("scroll", spy, { passive: true });

/** Selettore: impasto + condimento per le ricette componibili, altrimenti versione. */
function chooser() {
  const r = state.active, v = state.original, box = $("chooser");
  box.replaceChildren();
  if (r.parts) {
    const base = el("select"); base.id = "base";
    options(base, r.parts.impasti.map((x, i) => [i, x.title]));
    base.value = v.base;
    const top = el("select"); top.id = "top";
    const rec = t => r.v.find(x => x.base === v.base && x.top === t)?.recommended;
    options(top, [...r.parts.condimenti.map((x, i) => [i, x.title + (rec(i) ? " ★ consigliato" : "")]), [-1, "Nessun condimento (solo impasto)"]]);
    top.value = v.top;
    base.onchange = () => {
      // Cambiando impasto passa al suo condimento consigliato.
      const b = Number(base.value);
      const next = r.v.find(x => x.base === b && x.recommended) || r.v.find(x => x.base === b);
      selectVariant(next);
    };
    top.onchange = () => selectVariant(r.v.find(x => x.base === v.base && x.top === Number(top.value)));
    const suggested = r.v.filter(x => x.base === v.base && x.recommended).map(x => r.parts.condimenti[x.top]?.title).filter(Boolean);
    box.append(
      el("label", "Impasto", "field", base),
      el("label", "Condimento", "field", top),
      el("p", suggested.length ? "Consigliato con questo impasto: " + suggested.join(" oppure ") + "." : "", "hint"));
  } else if (r.v.length > 1) {
    const sel = el("select"); sel.id = "variant";
    options(sel, r.v.map(x => [x.key, x.label]));
    sel.value = v.key;
    sel.onchange = () => selectVariant(r.v.find(x => x.key === sel.value));
    box.append(el("label", "Versione", "field", sel));
  }
}

function selectVariant(v) {
  state.original = v;
  history.replaceState(null, "", "#/r/" + state.active.slug + "?v=" + encodeURIComponent(v.key));
  const r = state.active;
  // Etichette di servizio.
  const meta = r.parts
    ? [v.m === "Base" ? "Solo impasto" : "Piatto", v.servings + " porzioni", ...r.parts.impasti[v.base].meta.split(" · ").slice(2)]
    : r.meta.split(" · ").map((t, i) => i === 0 && /pranzo|cena/i.test(t) ? "Piatto" : t);
  $("badges").replaceChildren(...meta.filter(t => t && t !== "Piatto").map(t => el("li", t, "badge")));
  if (v.recommended && r.parts) $("badges").append(el("li", "★ Abbinamento consigliato", "badge rec"));
  chooser();
  loadItems();
  steps();
  comparison();
}

/** Ingredienti della variante, con le eventuali modifiche salvate. */
function loadItems(ignoreSaved = false) {
  const v = state.original;
  state.servings = v.servings;
  state.items = v.groups.flatMap((g, gi) => g.items.map(i => ({ ...i, g: gi, oldAmount: i.amount, oldProfile: i.profile, removed: false })));
  state.items.forEach((i, k) => { i.index = k; });
  const saved = ignoreSaved ? null : readSaved();
  if (saved && saved.key === v.key && Array.isArray(saved.items) && Array.isArray(saved.added) && saved.items.length === state.items.length && Number.isInteger(saved.servings) && saved.servings >= 1 && saved.servings <= 100) {
    state.servings = saved.servings;
    saved.items.forEach((s, k) => Object.assign(state.items[k], s));
    saved.added.forEach(a => state.items.push({ ...a, g: -1, index: -1, oldAmount: 0, oldProfile: -1, max: null, quantity: "q.b." }));
  }
  $("servings").value = state.servings;
  draw();
}

function storageKey() {
  return STORAGE + state.active.slug + ":" + state.original.key;
}

function readSaved() {
  try { return JSON.parse(localStorage.getItem(storageKey())); } catch { return null; }
}

function isModified() {
  return state.servings !== state.original.servings ||
    state.items.some(i => i.index === -1 || i.removed || i.amount !== i.oldAmount || i.profile !== i.oldProfile);
}

function save() {
  try {
    const key = storageKey();
    if (!isModified()) { localStorage.removeItem(key); return; }
    const base = state.items.filter(i => i.index !== -1);
    localStorage.setItem(key, JSON.stringify({
      key: state.original.key, servings: state.servings,
      items: base.map(i => ({ amount: i.amount, profile: i.profile, removed: i.removed })),
      added: state.items.filter(i => i.index === -1).map(i => ({ name: i.name, amount: i.amount, unit: i.unit, profile: i.profile })),
    }));
  } catch { /* archiviazione non disponibile: le modifiche valgono solo per questa visita */ }
}

/** Quantità leggibile per le porzioni scelte; mantiene l'intervallo della scheda se la dose è originale. */
function qtyText(i, factor) {
  if (i.amount === null) return i.quantity;
  return fmt(i.amount * factor) + (i.max != null && i.amount === i.oldAmount ? "–" + fmt(i.max * factor) : "") + " " + i.unit;
}

/** Passa dalla lista da leggere ai campi modificabili. */
function setEditing(on) {
  $("sec-ingredienti").className = on ? "editing" : "reading";
  $("edit-items").setAttribute("aria-pressed", on);
  $("edit-items").textContent = on ? "Fine modifiche" : "Modifica dosi e ingredienti";
}
$("edit-items").onclick = () => transition(() => setEditing($("edit-items").getAttribute("aria-pressed") !== "true"));

/** Tabella degli ingredienti, raggruppata per sezione. */
function draw() {
  const v = state.original, factor = state.servings / v.servings, table = $("ingredients");
  table.replaceChildren(el("thead", null, null, el("tr", null, null,
    el("th", "Ingrediente"), el("th", "Quantità"), el("th", "Riferimento nutrizionale"), el("th", null, "sr-only-cell", el("span", "Azioni", "sr-only")))));
  const groups = v.groups.map((g, gi) => ({ ...g, gi })).concat([{ title: "Ingredienti aggiunti", role: "", gi: -1 }]);
  for (const g of groups) {
    const rows = state.items.filter(i => i.g === g.gi);
    if (!rows.length) continue;
    const body = el("tbody", null, g.role ? "role-" + g.role : "");
    if (g.title || g.role) body.append(groupHeader(g, rows));
    rows.forEach(i => body.append(row(i, factor)));
    table.append(body);
  }
  update();
}

function groupHeader(g, rows) {
  const th = el("th", null, "group-head");
  th.colSpan = 4;
  const title = el("span", g.title || (g.role === "condimento" ? "Condimento" : "Impasto"), "group-name");
  th.append(title);
  if (g.role === "condimento") {
    const r = state.active;
    if (g.recommended) th.append(el("span", "★ Consigliato", "pill rec"));
    else if (r.parts) th.append(el("span", "Abbinamento libero", "pill"));
    // Per le schede non componibili il condimento si può escludere con un clic.
    if (!r.parts) {
      const all = rows.every(i => i.removed);
      const b = el("button", all ? "Includi il condimento" : "Escludi il condimento", "link");
      b.type = "button";
      b.onclick = () => { rows.forEach(i => { i.removed = !all; }); draw(); };
      th.append(b);
    }
  }
  return el("tr", null, null, th);
}

function row(i, factor) {
  const p = state.profiles;
  const tr = el("tr", null, i.removed ? "removed" : "");
  // Nome
  const swapped = i.profile !== i.oldProfile && p[i.profile] && i.index !== -1;
  const name = el("td", null, "name", el("i", null, "swatch"), el("span", i.name));
  name.firstChild.style.background = foodColor(swapped ? p[i.profile].name : i.name);
  if (swapped) name.append(el("small", "→ sostituito con " + p[i.profile].name, "swap"));
  if (i.removed) name.append(el("small", "rimosso", "swap"));
  // Quantità
  const qty = el("td", null, "qty");
  const input = el("input");
  Object.assign(input, { type: "number", min: 0, step: "any", inputMode: "decimal", disabled: i.removed });
  input.setAttribute("aria-label", "Quantità di " + i.name + " in " + i.unit);
  input.value = i.amount === null ? "" : +(i.amount * factor).toFixed(2);
  input.oninput = () => { i.amount = input.value === "" ? null : Math.max(0, Number(input.value)) / factor; update(); };
  input.onchange = () => draw();
  qty.append(el("span", qtyText(i, factor), "qty-text"), el("span", null, "qty-line", input, el("span", i.amount === null ? "" : i.unit, "unit")));
  if (i.amount === null) qty.append(el("small", i.quantity, "edit-only"));
  else if (i.max != null) qty.append(el("small", "Scheda: " + fmt(i.oldAmount * factor) + "–" + fmt(i.max * factor) + " " + i.unit, "edit-only"));
  else if (/\(/.test(i.quantity)) qty.append(el("small", i.quantity.replace(/^[^(]*/, "")));
  // Riferimento nutrizionale / sostituzione
  const ref = el("td", null, "ref");
  const sel = el("select");
  sel.setAttribute("aria-label", "Riferimento nutrizionale per " + i.name);
  const candidates = p.map((x, j) => [j, x.name]).filter(([j]) => p[j].unit === i.unit || p[j].unit === "both");
  const reference = p[i.oldProfile], family = reference && familyOf(reference.name);
  const better = family ? candidates.filter(([j]) => j !== i.oldProfile && familyOf(p[j].name) === family && p[j].n[2] > reference.n[2])
    .sort((a, b) => p[b[0]].n[2] - p[a[0]].n[2]) : [];
  options(sel, [[-1, "Nessun riferimento"], ...better.map(([j, n]) => [j, "↑ più proteine: " + n]), ...candidates.filter(([j]) => !better.some(([k]) => j === k))]);
  sel.value = i.profile;
  sel.disabled = i.removed;
  sel.onchange = () => { i.profile = Number(sel.value); if (i.index === -1) i.name = p[i.profile]?.name || "Ingrediente aggiunto"; draw(); };
  ref.append(sel);
  const info = p[i.profile];
  if (info) {
    const cap = el("small", fmt(info.n[0], 0) + " kcal · " + fmt(info.n[2]) + " g proteine per 100 " + (i.unit === "ml" ? "ml" : "g"));
    const url = info.source.match(/https?:\/\/[^\s)]+/)?.[0];
    if (url) { const a = el("a", "fonte"); Object.assign(a, { href: url, target: "_blank", rel: "noopener" }); cap.append(" · ", a); }
    ref.append(cap);
  }
  // Azioni
  const act = el("td", null, "act");
  const b = el("button", i.index === -1 ? "Elimina" : i.removed ? "Ripristina" : "Rimuovi", "small");
  b.type = "button";
  b.onclick = () => { if (i.index === -1) state.items.splice(state.items.indexOf(i), 1); else i.removed = !i.removed; draw(); };
  act.append(b);
  tr.append(name, qty, ref, act);
  return tr;
}

/** Famiglie per suggerire alternative più proteiche. */
function familyOf(name) {
  const x = norm(name);
  if (/philadelphia|yogurt greco|skyr/.test(x)) return "latticini cremosi";
  if (/mozzarella|scamorza|parmigiano/.test(x)) return "formaggi";
  if (/petto di pollo|fesa di tacchino|manzo macinato|tofu|tonno al naturale/.test(x)) return "fonti proteiche";
  if (/borlotti|cannellini|fagioli rossi/.test(x)) return "legumi";
  if (/farina|glutine vitale/.test(x)) return "farine e glutine";
  return null;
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

function update() {
  const { n, issues } = totals(), o = state.original, bad = issues.length > 0;
  const before = [...$("metrics").querySelectorAll("b")].map(b => b.textContent);
  const oldBar = [...$("metrics").querySelectorAll(".macro-bar span")].map(s => s.style.flexGrow);
  $("metrics").replaceChildren(...MACROS.map(([label, unit, i]) => el("div", null, "metric " + ["main", "carbs", "protein", "fat"][i],
    el("small", label),
    el("b", bad ? "—" : (i ? fmt(n[i]) : kcal(n[i])) + " " + unit),
    el("small", bad ? "calcolo incompleto" : "totale " + (i ? fmt(n[i] * state.servings) : kcal(n[i] * state.servings)) + " " + unit))));
  if (!bad) $("metrics").firstChild.append(macroBar(n));
  if (!calm()) {
    // I valori cambiati si notano; la barra scorre dalla vecchia alla nuova proporzione.
    $("metrics").querySelectorAll("b").forEach((b, k) => {
      if (before[k] && before[k] !== b.textContent) b.animate([{ transform: "translateY(6px)", opacity: .2 }, { transform: "none", opacity: 1 }], { duration: 260, easing: "ease-out" });
    });
    $("metrics").querySelectorAll(".macro-bar span").forEach((s, k) => {
      if (oldBar[k]) s.animate([{ flexGrow: oldBar[k] }, { flexGrow: s.style.flexGrow }], { duration: 450, easing: "cubic-bezier(.2, .8, .2, 1)" });
    });
  }
  $("limits").replaceChildren();
  // Il piatto segue le modifiche: un ingrediente tolto sparisce, uno sostituito cambia.
  $("plate").replaceChildren(plate(state.active.cat, state.items.map(i => ({ ...i, name: i.profile !== i.oldProfile && state.profiles[i.profile]?.name || i.name })), o.servings));
  const modified = isModified();
  $("notice").textContent = [o.notes, bad ? "Valori non calcolabili per: " + issues.join(", ") + "." : "",
    modified && state.items.some(i => i.removed || i.profile !== i.oldProfile || i.index === -1) ? "Ricetta personalizzata: verifica il procedimento." : ""].filter(Boolean).join(" ");
  $("saved").textContent = modified ? "Modifiche salvate in questo browser." : "";
  $("reset").hidden = !modified;
  save();
}

function steps() {
  const r = state.active, v = state.original, box = $("steps");
  box.replaceChildren(...v.steps.filter(s => s.md).map(s => el("section", null, "step-block",
    ...(s.title ? [el("h3", s.title)] : []),
    markdown(s.md, r.path, { headingShift: 2, checklist: true }))));
  if (!box.children.length) box.append(el("p", "Consulta la scheda completa."));
}

function comparison() {
  const r = state.active, cur = state.original;
  $("comparison").replaceChildren(...r.v.map(v => {
    const a = el("a", (r.parts && v.recommended ? "★ " : "") + v.label);
    a.href = "#/r/" + r.slug + "?v=" + encodeURIComponent(v.key);
    a.onclick = e => { e.preventDefault(); selectVariant(v); document.querySelector(".side").scrollIntoView({ behavior: scrollMode(), block: "start" }); };
    const tr = el("tr", null, v === cur ? "current" : "", el("td", null, null, a));
    [0, 2, 1, 3].forEach(i => tr.append(el("td", i ? fmt(v.n[i]) + " g" : kcal(v.n[i]))));
    return tr;
  }));
}

function related() {
  const r = state.active;
  const others = state.recipes.filter(x => x !== r && x.cat === r.cat)
    .sort((a, b) => Math.max(...b.v.map(v => v.n[2])) - Math.max(...a.v.map(v => v.n[2])));
  $("related").replaceChildren(...others.map(r => card(r, r.v.filter(v => v.recommended))));
  $("sec-altre").hidden = !others.length;
}

// Controlli della scheda
function setServings(n) {
  if (Number.isInteger(n) && n >= 1 && n <= 100) { state.servings = n; $("servings").value = n; draw(); }
}
$("servings").oninput = () => setServings(Number($("servings").value));
$("less").onclick = () => setServings(state.servings - 1);
$("more").onclick = () => setServings(state.servings + 1);
$("reset").onclick = () => { try { localStorage.removeItem(storageKey()); } catch { } loadItems(true); };
$("add").onclick = () => {
  state.items.push({ name: "Ingrediente aggiunto", amount: 0, oldAmount: 0, unit: "g", max: null, quantity: "q.b.", profile: -1, oldProfile: -1, index: -1, g: -1 });
  draw();
  const inputs = $("ingredients").querySelectorAll("tbody:last-child select");
  inputs[inputs.length - 1]?.focus();
};
$("print").onclick = () => window.print();
$("copy").onclick = async () => {
  const factor = state.servings / state.original.servings, p = state.profiles;
  const lines = [state.active.title + " · " + state.original.label + " · " + state.servings + " porzioni", ""];
  const groups = state.original.groups.map((g, gi) => [g.title, gi]).concat([["Ingredienti aggiunti", -1]]);
  for (const [title, gi] of groups) {
    const items = state.items.filter(i => i.g === gi && !i.removed);
    if (!items.length) continue;
    if (title) lines.push(title.toUpperCase());
    items.forEach(i => lines.push("- " + (i.profile !== i.oldProfile && p[i.profile] ? p[i.profile].name : i.name) + ": " +
      qtyText(i, factor)));
    lines.push("");
  }
  const s = lines.join("\n").trim();
  try { await navigator.clipboard.writeText(s); $("copy-status").textContent = "Lista copiata negli appunti."; }
  catch { $("copy-status").textContent = s; }
};

start();
