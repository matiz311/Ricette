// =============================================================================
// Modello dati del ricettario
// -----------------------------------------------------------------------------
// Legge README.md, FONTI_NUTRIZIONALI.md e le schede Markdown e restituisce
// oggetti pronti per l'interfaccia. Le schede Markdown restano l'unica fonte:
// qui non si duplicano ricette né valori.
//
// Struttura di una ricetta restituita da parse():
//   { path, slug, title, meta, intro, cat, md, v: [variante], parts? }
// Struttura di una variante:
//   { key, label, n: [kcal, carboidrati, proteine, grassi] per porzione,
//     servings, m (etichetta di servizio), recommended, notes,
//     groups: [{ title, role: "impasto" | "condimento" | "", recommended, items }],
//     steps:  [{ title, md }],
//     base?, top? (solo ricette componibili: indice impasto / condimento, -1 = nessuno) }
//
// Ricette componibili (es. pizza): una scheda con le sezioni "## Impasti" e
// "## Condimenti", ciascuna con sottosezioni "### Nome" che contengono
// ingredienti, preparazione e una tabella con le righe "Ricetta intera" e
// "1 porzione". Ogni abbinamento impasto + condimento diventa una variante.
// Un impasto può indicare "**Condimento consigliato:** Nome".
// =============================================================================

/** Percorsi delle schede citate nell'indice README (senza duplicati). */
function paths(md) {
  return [...new Set([...md.matchAll(/\]\((ricette\/[^)#\s]+\.md)(?:#[^)]*)?\)/g)].map(m => m[1]))];
}

/** Tutte le tabelle Markdown, con l'ultimo titolo che le precede. */
function tables(md) {
  const out = [];
  let heading = "", block = null;
  for (const line of md.split(/\r?\n/)) {
    if (/^#{1,6} /.test(line)) heading = line.replace(/^#+ /, "");
    if (/^\s*\|/.test(line)) {
      const cells = line.trim().replace(/^\||\|$/g, "").split("|").map(x => x.trim());
      if (!block) { block = { heading, head: cells, rows: [] }; out.push(block); }
      else if (!cells.every(c => /^:?-+:?$/.test(c))) block.rows.push(cells);
    } else block = null;
  }
  return out;
}

/** Numero all'italiana: "1.896" → 1896, "92,3" → 92.3. */
function num(s) {
  return Number(String(s).replace(/\*\*/g, "").replace(/\.(?=\d{3}(?:[.,]|$))/g, "").replace(",", "."));
}

/** Testo normalizzato per confronti e ricerca. */
function norm(s) {
  return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[’']/g, " ");
}

/** Identificativo leggibile per l'URL: "pizze-e-piadine/pizza-di-ceci…". */
function slugOf(path) {
  return path.replace(/^ricette\//, "").replace(/\.md$/, "");
}

/** Riferimenti nutrizionali per 100 g / 100 ml. */
function catalog(md) {
  const fromSources = tables(md)
    .flatMap(t => t.rows)
    .filter(r => r.length === 6 && r.slice(1, 5).every(x => Number.isFinite(num(x))))
    .map(r => ({ name: r[0], n: r.slice(1, 5).map(num), unit: r[0].includes("100 ml") ? "ml" : "g", source: r[5] }));
  // Riferimenti aggiuntivi non presenti nella tabella delle fonti.
  const extra = [
    { name: "Acqua", n: [0, 0, 0, 0], unit: "both", source: "Acqua: nessun apporto energetico" },
    { name: "Sale", n: [0, 0, 0, 0], unit: "g", source: "Sale: nessun apporto energetico; sodio non conteggiato" },
    { name: "Riso brillato a crudo", n: [334, 80.4, 6.7, .4], unit: "g", source: "https://www.alimentinutrizione.it/tabelle-nutrizionali/000100" },
    { name: "Zucca gialla fresca", n: [29, 3.5, 1.1, .1], unit: "g", source: "https://www.alimentinutrizione.it/tabelle-nutrizionali/005720" },
    { name: "Guanciale", n: [661, 0, 10, 69], unit: "g", source: "https://spesaonline.conad.it/p/sapori-e-dintorni-conad-guanciale-100-g--402454" },
    { name: "Philadelphia Light", n: [159, 4.4, 6.2, 13], unit: "g", source: "https://www.philadelphia.eu/it/i-prodotti/philadelphia-light-vaschetta/index.html" },
    { name: "Burro", n: [758, 1.1, .8, 83.4], unit: "g", source: "https://www.alimentinutrizione.it/tabelle-nutrizionali/190010 (verificare etichetta; stima)" },
  ];
  // I nuovi riferimenti vengono accodati dopo quelli storici per mantenere gli indici delle personalizzazioni salvate.
  const appended = /^(Patate crude|Amido di mais|Gorgonzola|Noci secche|Vino bianco|Minestrone surgelato|Fiocchi di latte light|Lievito istantaneo per salati)/;
  return fromSources.filter(x => !appended.test(x.name)).concat(extra, fromSources.filter(x => appended.test(x.name)));
}

// Famiglia nutrizionale/culinaria, non macro predominante.
const FOOD_CLASSES = [
  ["Proteine", "Carne", /\b(pollo|tacchino|manzo|scottona|vitello|maiale|suino|luganega|salsiccia|pancetta|guanciale|hamburger|bovino|prosciutto)\b/],
  ["Proteine", "Pesce e frutti di mare", /\b(tonno|salmone|scoglio|misto mare|merluzzo|gamberi|pesce|sardine|sgombro)\b/],
  ["Proteine", "Uova", /\b(uov[ao]|albume|tuorlo)\b/],
  ["Proteine", "Latticini freschi cremosi", /\b(skyr|yogurt|philadelphia|fiocchi di latte|ricotta|formaggio spalmabile)\b/],
  ["Proteine", "Formaggi", /\b(mozzarella|parmigiano|scamorza|gorgonzola|grana|pecorino|formaggio)\b/],
  ["Proteine", "Legumi", /\b(borlotti|cannellini|fagioli|lenticchie|ceci|piselli)\b/],
  ["Proteine", "Proteine vegetali concentrate", /\b(tofu|tempeh|seitan|glutine vitale)\b/],
  ["Carboidrati", "Farine e amidi", /\b(farina|amido|fecola)\b/],
  ["Carboidrati", "Pasta e cereali", /\b(pasta|farfalle|spaghetti|strozzapreti|riso|couscous|orzo|farro)\b/],
  ["Carboidrati", "Pane e prodotti da forno", /\b(pane|panino|panini|pangrattato|piadina|cracker)\b/],
  ["Carboidrati", "Tuberi", /\b(patat[ae]|batat[ae])\b/],
  ["Grassi", "Oli e grassi da cottura", /\b(olio|burro|margarina)\b/],
  ["Grassi", "Frutta secca e semi", /\b(noci|mandorle|nocciole|pistacchi|semi)\b/],
  ["Grassi", "Olive", /\b(olive)\b/],
  ["Verdure e fibre", "Funghi", /\b(funghi|champignon)\b/],
  ["Verdure e fibre", "Verdure e ortaggi", /\b(aglio|broccoli|carot[ae]|cipoll[ae]|scalogno|peperon[ei]|pomodor[oi]|pomodorini|passata|spinaci|spinacino|rucola|zucca|zucchin[ae]|minestrone|sedano|insalata)\b/],
  ["Condimenti e altri", "Erbe e spezie", /\b(basilico|cumino|origano|paprika|pepe|peperoncino|prezzemolo|rosmarino|erbe|spezie|timo|alloro|salvia|noce moscata)\b/],
  ["Condimenti e altri", "Salse e insaporitori", /\b(besciamella|senape|capperi|dashi|brodo|limone|aceto|salsa)\b/],
  ["Condimenti e altri", "Lieviti", /\b(lievito)\b/],
  ["Condimenti e altri", "Liquidi di cottura", /\b(acqua|vino)\b/],
  ["Condimenti e altri", "Sale", /\bsale\b/],
];
const FOOD_MACROS = ["Proteine", "Carboidrati", "Grassi", "Verdure e fibre", "Condimenti e altri", "Non classificati"];
function foodClass(name) {
  const x = norm(name);
  const special = [
    [/^farina\b|^amido\b|^fecola\b/, "Farine e amidi"],
    [/^olio\b|^burro\b/, "Oli e grassi da cottura"],
    [/^lievito\b/, "Lieviti"],
    [/^misto (mare|allo scoglio|scoglio)/, "Pesce e frutti di mare"],
    [/^acqua\b|^vino\b/, "Liquidi di cottura"],
    [/^brodo\b|^dashi\b|^salsa\b/, "Salse e insaporitori"],
    [/^sale\b/, "Sale"],
  ].find(([re]) => re.test(x));
  const row = special ? FOOD_CLASSES.find(r => r[1] === special[1]) : FOOD_CLASSES.find(([, , re]) => re.test(x));
  return row ? { macro: row[0], category: row[1] } : { macro: "Non classificati", category: "Altri ingredienti" };
}
function compatibleProfile(name, unit, profile) {
  if (!profile || (profile.unit !== unit && profile.unit !== "both")) return false;
  const a = foodClass(name), b = foodClass(profile.name);
  return a.macro !== "Non classificati" && a.macro === b.macro && a.category === b.category;
}
function groupFoods(items, nameOf = x => x.name) {
  const by = new Map();
  for (const item of items) {
    const {macro, category} = foodClass(nameOf(item));
    if (!by.has(macro)) by.set(macro, new Map());
    const categories = by.get(macro);
    if (!categories.has(category)) categories.set(category, []);
    categories.get(category).push(item);
  }
  return FOOD_MACROS.filter(m => by.has(m)).map(macro => ({macro, categories: [...by.get(macro)].map(([category, items]) => ({category, items})).sort((a,b) => a.category.localeCompare(b.category, "it"))}));
}

// Nome dell'ingrediente nella scheda → riferimento nel catalogo.
const INGREDIENT_RULES = [
  [/^acqua/, "Acqua"], [/^sale/, "Sale"], [/^olio/, "Olio extravergine"],
  [/^farina 00 caputo/, "Farina 00 Caputo"], [/^farina di frumento/, "Farina di frumento"], [/^farina di ceci/, "Farina di ceci"],
  [/^farfalle|^spaghetti/, "Pasta di semola"], [/^strozzapreti/, "Strozzapreti"],
  [/^borlotti/, "Borlotti"], [/^cannellini/, "Cannellini"], [/^fagioli rossi/, "Fagioli rossi"],
  [/^parmigiano/, "Parmigiano"], [/^pancetta/, "Pancetta"], [/^passata/, "Passata"],
  [/^aghi di rosmarino|^rosmarino/, "Rosmarino"], [/^pepe/, "Pepe nero"], [/^peperoncino/, "Peperoncino"], [/^peperone/, "Peperoni"],
  [/^dashi/, "Dashi"], [/^misto allo scoglio/, "Misto scoglio"], [/^petto di pollo/, "Petto di pollo"], [/^zucchin/, "Zucchine"],
  [/^besciamella/, "Besciamella"], [/^manzo/, "Manzo"], [/^paprika/, "Paprika"], [/^origano/, "Origano"], [/^tofu/, "Tofu"],
  [/^champignon/, "Funghi champignon"], [/^fesa di tacchino/, "Fesa di tacchino"], [/^broccoli/, "Broccoli"],
  [/^yogurt greco/, "Yogurt greco"], [/^olive/, "Olive nere"], [/^capperi/, "Capperi"], [/^uova/, "Uovo di gallina"], [/^albume/, "Albume"],
  [/^philadelphia protein/, "Formaggio spalmabile Philadelphia Protein"], [/^pomodoro da insalata/, "Pomodori freschi"],
  [/^spinacino/, "Spinaci"], [/^mozzarella vaccina/, "Mozzarella vaccina"], [/^mozzarella leggera/, "Mozzarella leggera"],
  [/^lievito di birra fresco/, "Lievito di birra fresco"], [/^lievito di birra secco/, "Lievito di birra secco"], [/^lievito istantaneo/, "Lievito istantaneo per salati"], [/^glutine vitale/, "Glutine vitale"],
  [/^skyr/, "Skyr"], [/^tonno(?! surgelato)/, "Tonno"], [/^riso/, "Riso brillato"], [/^zucca/, "Zucca gialla"],
  [/^cipolla/, "Cipolla cruda"], [/^philadelphia light/, "Philadelphia Light"], [/^prezzemolo/, "Prezzemolo"], [/^paprika/, "Paprika"], [/^scamorza bianca/, "Scamorza bianca"], [/^pomodorini/, "Pomodori freschi"], [/^patate/, "Patate crude"], [/^amido di mais/, "Amido di mais"], [/^gorgonzola/, "Gorgonzola"], [/^noci/, "Noci secche"], [/^vino bianco/, "Vino bianco"], [/^minestrone/, "Minestrone surgelato"], [/^scalogno/, "Cipolla cruda"], [/^guanciale/, "Guanciale"], [/^burro/, "Burro"], [/^basilico/, "Basilico"],
];

/** Indice del riferimento nutrizionale per un ingrediente, -1 se assente. */
function matchIngredient(name, c) {
  const x = norm(name);
  // Non confondere il pesce crudo/surgelato con il tonno in scatola.
  if (/^tonno surgelato|^hamburger|^burger|^luganega|^salmone|^pane integrale|^scamorza affumicata/.test(x)) return -1;
  if (/^(paprika|aglio|limone)[,;].*\b(sale|rosmarino|paprika|aglio)\b/.test(x)) return -1;
  const key = INGREDIENT_RULES.find(([r]) => r.test(x))?.[1];
  const byKey = c.findIndex(i => norm(i.name).startsWith(norm(key || name)));
  if (byKey >= 0) return byKey;
  return c.findIndex(i => compatibleProfile(name, i.unit === "both" ? "g" : i.unit, i) && x.startsWith(norm(i.name.split(",")[0])));
}

/** Riga di ingrediente: "300 g", "10–30 g", "5 g (oppure …)". */
function ingredient(name, quantity, c) {
  const q = quantity.match(/^([\d.,]+)(?:\s*[–-]\s*([\d.,]+))?\s*(g|ml)\b/i);
  return {
    name, quantity,
    amount: q ? num(q[1]) : null,
    max: q?.[2] ? num(q[2]) : null,
    unit: q?.[3] || "g",
    profile: matchIngredient(name, c),
  };
}

/** Ruolo di un gruppo di ingredienti in base al titolo della tabella. */
function roleOf(title) {
  const t = norm(title || "");
  if (/condiment|farcitur|topping/.test(t)) return "condimento";
  if (/impast|^base\b/.test(t)) return "impasto";
  return "";
}

/** Gruppo di ingredienti da una tabella. */
function groupFrom(table, c, title = table.heading) {
  return {
    title: /^ingredienti$/i.test(title) ? "" : title,
    role: roleOf(title),
    recommended: /consigliat/i.test(title || ""),
    items: table.rows.map(([n, q]) => ingredient(n, q || "", c)),
  };
}

/** Sezioni di primo livello dopo un titolo: { titolo: testo }. */
function sections(md, level) {
  const re = new RegExp("^#{" + level + "} (.+)$", "m");
  const parts = md.split(new RegExp("^(?=#{" + level + "} )", "m"));
  return parts.filter(p => re.test(p)).map(p => ({ title: p.match(re)[1].trim(), body: p.replace(re, "").trim() }));
}

/** Testo sotto un titolo "Preparazione" o "Procedimento" (qualsiasi livello). */
function procedures(md) {
  return md.split(/^#{2,4} (?:Preparazione|Procedimento)\s*$/m).slice(1).map(s => s.split(/^#{1,4} /m)[0].trim());
}

/** Paragrafi di testo (note, commenti della scheda), esclusi titoli, tabelle, elenchi e righe di servizio. */
function paragraphs(md) {
  const out = [];
  let cur = [];
  const flush = () => { if (cur.length) out.push(cur.join(" ")); cur = []; };
  for (const line of md.split(/\r?\n/)) {
    const t = line.trim();
    const skip = !t || /^(#|\||\d+\. |[-*] )/.test(t) || /^\*\*[^*]+\*\* ·/.test(t) ||
      /^\*\*Condimento consigliato:\*\*/.test(t) || /^\[Fonti e metodo di calcolo\]/.test(t);
    if (skip) flush(); else cur.push(t);
  }
  flush();
  return out;
}

/** Prima riga in grassetto con i dati di servizio: "**Pranzo** · 4 porzioni · …". */
function metaLine(md) {
  return md.match(/^\*\*[^*]+\*\* ·.*$/m)?.[0].replace(/\*\*/g, "") || "";
}

// -----------------------------------------------------------------------------
// Ricette componibili: impasti × condimenti
// -----------------------------------------------------------------------------

function isComposable(md) {
  return /^## Impasti\s*$/m.test(md) && /^## Condimenti\s*$/m.test(md);
}

function component(sec, c) {
  const meta = metaLine(sec.body);
  const t = tables(sec.body);
  const rows = t.filter(x => x.head.some(y => /Energia/.test(y))).flatMap(x => x.rows);
  const whole = rows.find(r => /^Ricetta intera/i.test(r[0]));
  const servings = +(meta.match(/(\d+) porzion/) || meta.match(/(\d+) (?:pizz|panett)/))?.[1] || 0;
  if (!whole || !servings) throw Error("Componente incompleto: " + sec.title);
  return {
    title: sec.title,
    meta,
    meal: meta.split(" · ")[0],
    servings,
    whole: whole.slice(1, 5).map(num),
    portion: rows.find(r => /^1 porzione/i.test(r[0]))?.slice(1, 5).map(num),
    tables: t.filter(x => /^Ingrediente$/i.test(x.head[0])),
    procedure: procedures(sec.body)[0] || "",
    notes: paragraphs(sec.body),
    suggests: sec.body.match(/^\*\*Condimento consigliato:\*\*\s*(.+)$/m)?.[1].trim() || "",
  };
}

function parseComposable(path, md, c, base) {
  const h2 = sections(md, 2);
  const block = name => h2.find(s => s.title === name)?.body || "";
  const impasti = sections(block("Impasti"), 3).map(s => component(s, c));
  const condimenti = sections(block("Condimenti"), 3).map(s => component(s, c));
  if (!impasti.length || !condimenti.length) throw Error("Impasti o condimenti mancanti: " + path);
  // Il condimento consigliato è indicato per prefisso ("Tonno e mozzarella leggera, …").
  const suggested = imp => {
    const key = norm(imp.suggests.split(",")[0]);
    return condimenti.map((x, i) => key && norm(x.title).startsWith(key) ? i : -1).filter(i => i >= 0);
  };
  // Valori già arrotondati nella scheda, se presenti: tabella degli abbinamenti
  // (righe nell'ordine impasto × condimento) e riga "1 porzione" del solo impasto.
  const combos = tables(block("Valori per porzione degli abbinamenti")).flatMap(x => x.rows);
  const general = h2.filter(x => !["Impasti", "Condimenti"].includes(x.title)).flatMap(x => paragraphs(x.body));
  const fromSheet = (computed, row) => {
    const n = row?.slice(1, 5).map(num);
    if (!n || n.some(x => !Number.isFinite(x))) return computed;
    if (Math.abs(n[0] - computed[0]) > 1.5) { console.warn("Abbinamento non coerente con i componenti, uso il calcolo:", row[0]); return computed; }
    return n;
  };
  const v = [];
  impasti.forEach((imp, b) => {
    const rec = suggested(imp);
    [-1, ...condimenti.keys()].forEach(t => {
      const top = condimenti[t];
      if (top && top.servings !== imp.servings) throw Error("Porzioni diverse tra impasto e condimento: " + path);
      const computed = imp.whole.map((x, j) => (x + (top ? top.whole[j] : 0)) / imp.servings);
      const n = top ? fromSheet(computed, combos[b * condimenti.length + t]) : fromSheet(computed, imp.portion && ["", ...imp.portion]);
      const groups = [{ title: imp.title, role: "impasto", recommended: false,
        items: imp.tables.flatMap(tb => tb.rows.map(([nm, q]) => ingredient(nm, q || "", c))) }];
      if (top) groups.push({ title: "Condimento: " + top.title, role: "condimento", recommended: rec.includes(t),
        items: top.tables.flatMap(tb => tb.rows.map(([nm, q]) => ingredient(nm, q || "", c))) });
      v.push({
        key: b + "-" + t,
        base: b, top: t,
        label: imp.title + " + " + (top ? top.title : "senza condimento"),
        n, servings: imp.servings,
        m: top ? top.meal : "Base",
        recommended: rec.includes(t) || (!rec.length && t === 0),
        notes: top ? "" : "Solo impasto: aggiungi un condimento per completare la pizza.",
        groups,
        sheetNotes: [...imp.notes, ...(top ? top.notes : []), ...general],
        steps: [{ title: imp.title, md: imp.procedure }].concat(top ? [{ title: "Condimento: " + top.title, md: top.procedure }] : []),
      });
    });
  });
  return { ...base, v, parts: { impasti, condimenti } };
}

// -----------------------------------------------------------------------------
// Scheda generica e mapping delle varianti con tabelle non standard
// -----------------------------------------------------------------------------

function parse(path, md, c) {
  const title = md.match(/^# (.+)$/m)?.[1] || path;
  const meta = metaLine(md);
  const intro = md.split(/^## /m)[0].split(/\r?\n/).filter(l => l.trim() && !/^#|^\*\*/.test(l)).join("\n");
  const base = { path, slug: slugOf(path), title, meta, intro, cat: path.split("/")[1], md };
  if (isComposable(md)) return parseComposable(path, md, c, base);

  const t = tables(md);
  const it = t.filter(x => /^Ingrediente$/i.test(x.head[0]));
  const rows = t.filter(x => x.head.some(y => /Energia/.test(y))).flatMap(x => x.rows);
  const count = +(meta.match(/(\d+) porzion/)?.[1] || 1);
  const meal = meta.split(" · ")[0];
  const prep = procedures(md);
  const introParas = paragraphs(md.split(/^## /m)[0]);
  const sheetNotes = paragraphs(md).filter(p => !introParas.includes(p));
  const v = [];

  const group = i => groupFrom(it[i], c);
  const find = re => rows.find(r => re.test(r[0]));
  const steps = text => [{ title: "", md: text || "" }];
  // Sostituisce un ingrediente in un gruppo.
  const replace = (g, re, n, q) => ({ ...g, items: g.items.map(x => re.test(x.name) ? ingredient(n, q, c) : x) });
  const without = (g, re) => ({ ...g, items: g.items.filter(x => !re.test(x.name)) });
  const titled = (g, title) => ({ ...g, title });

  function add(label, groups, row, servings = count, procedure = prep[0], m = meal, notes = "") {
    if (!row || row.slice(1, 5).some(x => !Number.isFinite(num(x)))) throw Error("Valori assenti: " + path + " " + label);
    v.push({ key: String(v.length), label, groups, sheetNotes, n: row.slice(1, 5).map(num), servings, steps: steps(procedure), m, notes, recommended: true });
  }

  if (path.includes("farfalle-cremose")) {
    add("Parmigiano e rosmarino", [titled(group(0), "")], find(/rosmarino, per porzione/));
    add("Pancetta", [titled(group(1), "")], find(/pancetta, per porzione/));
  } else if (path.includes("borlotti-aglio")) {
    add("Contorno", [titled(group(0), "")], rows[0]);
    add("Con pollo e zucchine", [titled(group(1), "")], rows[1]);
  } else if (path.includes("pasta-allo-scoglio")) {
    add("Misto con brodo (Arbi)", [group(0)], rows[0]);
    add("Misto mare (Selex)", [replace(group(0), /^misto allo scoglio/i, "Misto mare surgelato", "300 g")], rows[1]);
  } else if (path.includes("minestrone-cannellini-olio-erbe")) {
    const baseGroup = group(0);
    add("Originale", [baseGroup], find(/^1 porzione$/));
    const withCheese = {...baseGroup, items: baseGroup.items.concat(ingredient("Fiocchi di latte light, Exquisa HighPro", "500 g", c))};
    add("Con fiocchi di latte light", [withCheese], find(/^1 porzione con fiocchi/), count, prep[0] + "\n\n5. Aggiungere 100 g di fiocchi di latte per porzione al servizio.", meal);
  } else if (path.includes("risotto-cremoso")) {
    const full = titled(group(0), ""), noParm = without(full, /^Parmigiano/i);
    const essential = titled(group(1), "");
    add("Philadelphia Protein e Parmigiano", [full], rows[0]);
    add("Senza Parmigiano · 100 g Protein", [noParm], find(/Senza Parmigiano.*100 g/), 1, prep[0], "Piatto", "Omettere Parmigiano, mantecare con Philadelphia Protein e acqua.");
    add("Senza Parmigiano · 140 g Protein", [replace(noParm, /Philadelphia Protein/i, "Philadelphia Protein", "140 g")], find(/Senza Parmigiano.*140 g/), 1, prep[0], "Piatto", "Omettere Parmigiano, usare 140 g di Philadelphia Protein.");
    add("Essenziale · burro", [without(essential, /^Guanciale/i)], find(/Solo riso/), 1, prep[1]);
    add("Essenziale · burro e guanciale", [essential], find(/Con anche/), 1, prep[1]);
    add("Philadelphia Light · 3 persone", [titled(group(2), "")], find(/Una porzione/), 3, prep[0], "Piatto", "Usare Philadelphia Light al posto di Protein.");
  } else {
    const nt = t.filter(x => x.head.some(y => /Energia/.test(y)));
    if (nt.length > 1) throw Error("Varianti non standard: aggiornare il mapping in web/model.js per " + path);
    const per = find(/^(?:1|Una) porzione/i) || rows[0];
    add("Originale", it.map((_, i) => group(i)), per);
  }
  return { ...base, v };
}
