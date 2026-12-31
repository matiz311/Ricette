"use strict";
// =============================================================================
// Piatto illustrato
// -----------------------------------------------------------------------------
// Disegna una ricetta vista dall'alto partendo dai suoi ingredienti: forma e
// colore vengono dal nome, il numero di pezzi dai grammi per porzione.
// È un'illustrazione indicativa. Un ingrediente non riconosciuto non si disegna:
// per aggiungerlo basta una riga in FOODS.
// =============================================================================

// [nome, forma, colore, colore secondario, grammi per pezzo]. Vale la prima riga che corrisponde.
// "bed" e "sauce" riempiono il piatto; null = ingrediente senza disegno (sale, spezie, acqua).
const FOODS = [
  [/^(sale|pepe|acqua|lievito|skyr|burro|amido|dashi|paprika|cumino|origano|peperoncino|farina|glutine|vino|brodo|senape|alloro)\b|^aglio, |^limone, /, null],
  [/spaghetti|linguine/, "swirl", "#f0c75e", "#d9a93a"],
  [/farfalle/, "bow", "#f3cd6b", "#d6a63c", 9],
  [/strozzapreti/, "twist", "#f1cb70", "#d6a63c", 8],
  [/riso /, "bed", "#fbeecb", "#e8d3a0"],
  [/minestrone/, "bed", "#a9b957", "#7f9440"],
  [/passata/, "sauce", "#d6432c", "#b93320"],
  [/besciamella/, "sauce", "#fbf1da", "#eadbb8"],
  [/yogurt|philadelphia|fiocchi di latte/, "dollop", "#ffffff", "#dfe5ee", 45],
  [/mozzarella|scamorza bianca/, "blob", "#fffaf0", "#e8dcc4", 14],
  [/scamorza/, "blob", "#f3d9a4", "#cf9d55", 12],
  [/gorgonzola/, "blob", "#eef0e2", "#7d97a8", 11],
  [/parmigiano/, "crumb", "#f6e3a4", "#dcbf6a", 3],
  [/pomodor/, "slice", "#dd4a33", "#f7a58f", 18],
  [/peperone/, "strip", "#e8532f", "#c23c1f", 18],
  [/carota/, "slice", "#f08a34", "#f9b777", 12],
  [/zucca/, "cube", "#f29a2e", "#d37b16", 26],
  [/zucchin/, "slice", "#d9e8a5", "#5f8f3a", 26],
  [/patate/, "slice", "#f6dc8c", "#d9b04f", 24],
  [/cipolla rossa/, "ring", "#a8447c", "#a8447c", 8],
  [/cipolla|scalogno/, "ring", "#e9d3dc", "#c79bb0", 16],
  [/broccoli/, "floret", "#4f8f3c", "#79b35c", 26],
  [/champignon|funghi/, "shroom", "#ecdcc6", "#a98663", 16],
  [/fagioli rossi/, "bean", "#8c2b2b", "#6d1d1f", 9],
  [/borlotti/, "bean", "#c98f79", "#8f4a3c", 11],
  [/cannellini/, "bean", "#f7eeda", "#cdbb93", 10],
  [/capperi/, "dot", "#6f8240", "#54652e", 3],
  [/olive/, "olive", "#33283a", "#7a6a80", 5],
  [/noci/, "crumb", "#a8733f", "#7f5229", 2],
  [/tofu/, "cube", "#fdf6e3", "#dfcfa6", 18],
  [/burger/, "patty", "#8a4b2c", "#6b3519", 120],
  [/pane /, "patty", "#d59a55", "#b57a38", 50],
  [/manzo/, "crumb", "#8f4f33", "#6e3821", 9],
  [/guanciale|pancetta/, "strip", "#d9705c", "#f6d3c4", 5],
  [/luganega/, "sausage", "#b5573d", "#93412b", 28],
  [/pollo|tacchino/, "strip", "#eac69b", "#c99a63", 20],
  [/misto (allo scoglio|mare)/, "shrimp", "#f59a7d", "#d96f52", 30],
  [/salmone/, "cube", "#f58a62", "#fbc0a4", 18],
  [/tonno/, "cube", "#d98b84", "#b9645f", 18],
  [/uova|albume/, "bed", "#fbe08a", "#e9bf4e"],
  [/basilico|spinacino|salvia/, "leaf", "#3f8a3b", "#2d6a2c", 3],
  [/rucola/, "leaf", "#5c9a3d", "#3f7429", 4],
  [/rosmarino|prezzemolo/, "sprig", "#4c7f45", "#4c7f45", 1],
  [/limone/, "slice", "#f7e04e", "#fff4a8", 8],
  [/aglio/, "crumb", "#f7efdc", "#d8c9a6", 2],
  [/olio/, "dot", "#e2b93a", "#c79d1e", 4],
];

/** Disegno di un ingrediente, o null se il nome non è riconosciuto. */
function foodOf(name) {
  const n = norm(name);
  return FOODS.find(f => f[0].test(n)) || null;
}

/** Colore del segnaposto accanto all'ingrediente; vuoto se non è disegnato nel piatto. */
function foodColor(name) {
  const f = foodOf(name);
  return f?.[1] ? f[2] : "transparent";
}

/** Un pezzo centrato su 0,0: a = colore, b = colore secondario. */
const SHAPES = {
  bow: (a, b) => [["path", { d: "M-10-7Q0-2 10-7V7Q0 2-10 7z", fill: a, stroke: b }], ["path", { d: "M0-4V4", stroke: b, "stroke-width": 2.5 }]],
  twist: (a, b) => [["path", { d: "M-11 2Q-5-6 0 0T11-2", stroke: b, "stroke-width": 7 }], ["path", { d: "M-11 2Q-5-6 0 0T11-2", stroke: a, "stroke-width": 5 }]],
  dollop: (a, b) => [["path", { d: "M-15 1C-16-12 2-17 11-9S15 13 2 14-14 11-15 1z", fill: a, stroke: b }], ["path", { d: "M-7 2Q-3-7 5-3", stroke: b, "stroke-width": 2 }]],
  blob: (a, b) => [["path", { d: "M-10 1C-11-8 0-11 7-7S11 7 3 9-9 8-10 1z", fill: a, stroke: b }]],
  crumb: (a, b) => [["path", { d: "M-4 1L-1-4 4-2 3 3-1 4z", fill: a, stroke: b }]],
  slice: (a, b) => [["circle", { r: 10, fill: a, stroke: b, "stroke-width": 2 }], ["circle", { r: 5, stroke: b, "stroke-dasharray": "1.5 4", "stroke-width": 2 }]],
  strip: (a, b) => [["rect", { x: -11, y: -4, width: 22, height: 8, rx: 3.5, fill: a, stroke: b }], ["path", { d: "M-6 0H6", stroke: b, "stroke-width": 2 }]],
  cube: (a, b) => [["rect", { x: -8, y: -8, width: 16, height: 16, rx: 3, fill: b }], ["rect", { x: -8, y: -8, width: 13, height: 13, rx: 3, fill: a }]],
  ring: (a, b) => [["circle", { r: 8, stroke: b, "stroke-width": 3.5 }], ["circle", { r: 8, stroke: a, "stroke-width": 2 }]],
  floret: (a, b) => [["path", { d: "M-2 2L-3 11H3L2 2z", fill: b }], ["circle", { cx: -6, r: 6, fill: a }], ["circle", { cx: 6, r: 6, fill: a }], ["circle", { cy: -5, r: 7, fill: a }], ["circle", { cx: -2, cy: -6, r: 2, fill: b }], ["circle", { cx: 5, cy: -1, r: 2, fill: b }]],
  shroom: (a, b) => [["path", { d: "M-10 1C-10-12 10-12 10 1Q6 4 3 1V8Q0 10-3 8V1Q-6 4-10 1z", fill: a, stroke: b, "stroke-width": 1.5 }]],
  bean: (a, b) => [["path", { d: "M-8 0C-8-7 8-7 8 0S3 5 0 3-8 6-8 0z", fill: a, stroke: b }]],
  dot: (a, b) => [["circle", { r: 3.5, fill: a, stroke: b }]],
  olive: (a, b) => [["circle", { r: 5.5, fill: a }], ["circle", { r: 2, fill: b }]],
  patty: (a, b) => [["circle", { r: 34, fill: a, stroke: b, "stroke-width": 3 }], ["path", { d: "M-20-10L10-24M-26 6L24-14M-18 20L24 2", stroke: b, "stroke-width": 3 }]],
  sausage: (a, b) => [["path", { d: "M-13 3Q0-8 13 3", stroke: b, "stroke-width": 13 }], ["path", { d: "M-13 3Q0-8 13 3", stroke: a, "stroke-width": 10 }]],
  shrimp: (a, b) => [["path", { d: "M8-6A9 9 0 1 0 6 8", stroke: b, "stroke-width": 8 }], ["path", { d: "M8-6A9 9 0 1 0 6 8", stroke: a, "stroke-width": 5.5 }]],
  leaf: (a, b) => [["path", { d: "M-11 0Q0-10 11 0 0 10-11 0z", fill: a }], ["path", { d: "M-9 0H8", stroke: b }]],
  sprig: a => [["path", { d: "M-10 0H10M-6 0L-3-4M-6 0L-3 4M0 0L3-4M0 0L3 4", stroke: a, "stroke-width": 1.8 }]],
};

/** Crea nodi SVG da [nome, attributi]. */
function svgNode(name, attrs, ...children) {
  const n = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  n.append(...children);
  return n;
}

/**
 * Piatto visto dall'alto.
 * @param cat categoria (decide il recipiente)
 * @param items ingredienti { name, amount, removed? }
 * @param servings porzioni a cui si riferiscono le quantità
 */
function plate(cat, items, servings) {
  const svg = svgNode("svg", { viewBox: "0 0 200 200", class: "plate", "aria-hidden": "true", fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" });
  const add = (name, attrs) => svg.append(svgNode(name, attrs));
  const disc = (r, fill, stroke, w = 1) => add("circle", { cx: 100, cy: 100, r, fill, stroke: stroke || "none", "stroke-width": w });
  const live = items.filter(i => !i.removed && i.amount !== 0).map(i => ({ ...i, food: foodOf(i.name) })).filter(i => i.food?.[1]);

  // Recipiente
  const pizza = cat === "pizze-e-piadine", tray = cat === "al-forno";
  let radius = 62;
  if (tray) {
    add("rect", { x: 8, y: 26, width: 184, height: 148, rx: 26, fill: "#3f5f92" });
    add("rect", { x: 18, y: 36, width: 164, height: 128, rx: 18, fill: "#eef3fa" });
  } else if (pizza) {
    disc(94, "#d9a05a"); disc(90, "#edbd78"); disc(77, "#f8dda6");
    radius = 68;
  } else if (cat === "piatti-unici") {
    add("path", { d: "M160 160L190 190", stroke: "#26344d", "stroke-width": 15 });
    disc(92, "#2f3e58"); disc(82, "#46587a");
    radius = 66;
  } else {
    disc(94, "#ffffff", "#c5d2e6", 2); disc(88, "none", "#33568c", 2.5); disc(70, "#eff3f9", "#d8e1ee");
  }

  // Fondo: letto di riso, uova o minestra, salsa, spaghetti
  const fill = (a, b, scale) => tray
    ? add("rect", { x: 26, y: 44, width: 148, height: 112, rx: 14, fill: a, stroke: b, "stroke-width": 2 })
    : disc(radius * scale, a, b, 2);
  for (const kind of ["bed", "sauce", "swirl"]) for (const { food } of live.filter(i => i.food[1] === kind)) {
    if (kind !== "swirl") { fill(food[2], food[3], kind === "bed" ? 1.04 : .98); continue; }
    for (let r = 12; r <= 60; r += 6) add("ellipse", { cx: 100, cy: 100, rx: r, ry: r * .86, transform: `rotate(${r * 7} 100 100)`, stroke: r % 4 ? food[2] : food[3], "stroke-width": 5 });
  }

  // Pezzi: posizioni a spirale, mescolate in modo ripetibile (stesso piatto, stesso disegno)
  let seed = 7;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const pieces = live.filter(i => SHAPES[i.food[1]]).flatMap(i => {
    const grams = (i.amount ?? 3) / servings;
    return Array(Math.max(i.food[1] === "patty" ? 1 : 3, Math.min(11, Math.round(grams / i.food[4])))).fill(i.food);
  });
  const big = pieces.filter(f => f[1] === "patty"), small = pieces.filter(f => f[1] !== "patty");
  const put = (f, x, y) => svg.append(svgNode("g", { transform: `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${Math.round(random() * 360)})` }, ...SHAPES[f[1]](f[2], f[3]).map(s => svgNode(...s))));
  big.forEach((f, k) => put(f, 100 + (big.length > 1 ? (k % 2 ? 22 : -22) : 0), 100 + (big.length > 1 ? (k % 2 ? 14 : -14) : 0)));
  for (let k = small.length - 1; k > 0; k--) { const j = Math.floor(random() * (k + 1)); [small[k], small[j]] = [small[j], small[k]]; }
  small.forEach((f, k) => {
    const r = (radius - 8) * Math.sqrt((k + .5) / small.length), a = k * 2.39996 + random() * .4;
    put(f, 100 + Math.cos(a) * r * (tray ? 1.18 : 1), 100 + Math.sin(a) * r * (tray ? .84 : 1));
  });
  return svg;
}
