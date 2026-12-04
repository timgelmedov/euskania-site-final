/*
 * One-off surgery on the Spanish home page, applied to BOTH the server markup
 * (index.html) and the module the runtime re-renders from. Editing only one of
 * the two is never enough: the markup is what the visitor sees first, the
 * module is what React paints over it a moment later.
 *
 * 1. Drops the 3D photo slideshow inside the Solutions section.
 * 2. Drops the "Villa privada" and "Comunidad de vecinos" project cards.
 * 3. Points the "Polígono industrial" and "Hotel en la costa" cards at the
 *    company's own photographs.
 *
 * Re-running it is a no-op: every step looks for its anchor and skips when the
 * anchor is already gone. Run scripts/build-eu.mjs afterwards so the Basque
 * copy is rebuilt from the edited source.
 */
import fs from "node:fs";
import path from "node:path";
import { FRAMER_DIR, HOME_CHUNK } from "./lib-chunks.mjs";

const CHUNK = path.join(FRAMER_DIR, HOME_CHUNK);
const HTML = "index.html";

/* ------------------------------------------------------------------ */
/*  Balanced-call scanning over minified JS                            */
/* ------------------------------------------------------------------ */

/**
 * Index just past the `)` that closes the call starting at `start`, which must
 * point at the `p(` of a `/*#__PURE__*\/ p(...)` call. Skips over string and
 * template literals, including `${}` interpolation, so a bracket inside a
 * literal never throws the count off.
 */
function endOfCall(text, start) {
  let i = text.indexOf("(", start);
  if (i < 0) throw new Error("endOfCall: no opening paren");
  let depth = 0;
  // Stack of template-literal nesting: each `${` inside a template pushes.
  const tpl = [];
  for (; i < text.length; i++) {
    const c = text[i];
    if (c === "\\") { i++; continue; }
    if (c === "`") {
      if (tpl.length && tpl[tpl.length - 1] === "tpl") tpl.pop();
      else tpl.push("tpl");
      continue;
    }
    if (tpl.length && tpl[tpl.length - 1] === "tpl") {
      if (c === "$" && text[i + 1] === "{") { tpl.push("expr"); i++; }
      continue;
    }
    if (c === "'" || c === '"') {
      const quote = c;
      for (i++; i < text.length; i++) {
        if (text[i] === "\\") { i++; continue; }
        if (text[i] === quote) break;
      }
      continue;
    }
    if (c === "/" && text[i + 1] === "*") {
      const close = text.indexOf("*/", i + 2);
      i = close < 0 ? text.length : close + 1;
      continue;
    }
    if (c === "{") { depth++; continue; }
    if (c === "}") {
      if (tpl.length && tpl[tpl.length - 1] === "expr") { tpl.pop(); continue; }
      depth--;
      continue;
    }
    if (c === "(") { depth++; continue; }
    if (c === ")") {
      depth--;
      if (depth === 0) return i + 1;
    }
  }
  throw new Error("endOfCall: unbalanced");
}

/** Removes text[start,end) plus the comma that joined it to its sibling. */
function spliceSibling(text, start, end) {
  let from = start;
  if (text[from - 1] === ",") from -= 1;
  else if (text[end] === ",") end += 1;
  return text.slice(0, from) + text.slice(end);
}

const PURE = "/*#__PURE__*/ p(";
/** Rows are emitted with the array-children helper, so the callee varies. */
const PURE_ANY = "/*#__PURE__*/ ";

/** Start of the Nth enclosing `/*#__PURE__*\/ p(` above `index`. */
function enclosingCall(text, index, levels) {
  let k = index;
  for (let n = 0; n < levels; n++) {
    k = text.lastIndexOf(PURE, k - 1);
    if (k < 0) throw new Error("enclosingCall: ran out of callers");
  }
  return k;
}

/* ------------------------------------------------------------------ */
/*  Balanced-tag scanning over the server markup                       */
/* ------------------------------------------------------------------ */

/** Range of the `<div class="CLS" …>…</div>` element, counting nested divs. */
function divRange(html, cls) {
  const open = html.indexOf(`<div class="${cls}"`);
  if (open < 0) return null;
  let i = open, depth = 0;
  const openTag = /<div\b/g, closeTag = /<\/div>/g;
  while (i < html.length) {
    openTag.lastIndex = i; closeTag.lastIndex = i;
    const o = openTag.exec(html), c = closeTag.exec(html);
    if (!c) break;
    if (o && o.index < c.index) { depth++; i = o.index + 4; }
    else {
      depth--;
      i = c.index + 6;
      if (depth === 0) return [open, i];
    }
  }
  return null;
}

/* ------------------------------------------------------------------ */

let chunk = fs.readFileSync(CHUNK, "utf8");
let html = fs.readFileSync(HTML, "utf8");
const log = [];

/* 1. The slideshow ------------------------------------------------- */

const SLIDESHOW_ANCHOR = PURE + "`div`,{className:`framer-p3ho8s`";
{
  const at = chunk.indexOf(SLIDESHOW_ANCHOR);
  if (at < 0) log.push("slideshow: already gone from the module");
  else {
    const before = chunk.length;
    chunk = spliceSibling(chunk, at, endOfCall(chunk, at));
    log.push(`slideshow: removed ${before - chunk.length} chars from the module`);
  }
  const range = divRange(html, "framer-p3ho8s");
  if (!range) log.push("slideshow: already gone from the markup");
  else {
    html = html.slice(0, range[0]) + html.slice(range[1]);
    log.push(`slideshow: removed ${range[1] - range[0]} chars from the markup`);
  }
}

/* 2. The two retired project cards --------------------------------- */

const DROP_CARDS = [
  { name: "Villa privada", cls: "framer-1b4mehm-container" },
  { name: "Comunidad de vecinos", cls: "framer-1owqqha-container" },
];

for (const card of DROP_CARDS) {
  const at = chunk.indexOf("className:`" + card.cls + "`");
  if (at < 0) log.push(`${card.name}: already gone from the module`);
  else {
    // The card sits three calls up: the breakpoint wrapper around the appear
    // wrapper around the component itself.
    const start = enclosingCall(chunk, at, 3);
    const before = chunk.length;
    chunk = spliceSibling(chunk, start, endOfCall(chunk, start));
    log.push(`${card.name}: removed ${before - chunk.length} chars from the module`);
  }
  const range = divRange(html, card.cls);
  if (!range) log.push(`${card.name}: already gone from the markup`);
  else {
    html = html.slice(0, range[0]) + html.slice(range[1]);
    log.push(`${card.name}: removed ${range[1] - range[0]} chars from the markup`);
  }
}

/* 3. Real photographs on the two remaining cards -------------------- */

const SWAPS = [
  {
    name: "Polígono industrial",
    cls: "framer-u9wkou-container",
    oldId: "CNzQ3In1wDIXJWkitffP3dBc8Qo.png",
    file: "/img/montaje-poligono-industrial.jpg",
    alt: "Instalador montando paneles solares en la cubierta metálica de una nave industrial",
  },
  {
    name: "Hotel en la costa",
    cls: "framer-1wruy2j-container",
    oldId: "KEDAwV8jjQmcWXSLtN5jdYesY.png",
    file: "/img/paneles-cubierta-hotel.jpg",
    alt: "Campo de paneles solares sobre la cubierta inclinada de un edificio",
  },
];

/** Rewrites one photo inside an already-isolated slice of code or markup. */
function repoint(slice, swap, { html: isHtml }) {
  const amp = isHtml ? "&amp;" : "&";
  let out = slice
    .split("https://framerusercontent.com/images/" + swap.oldId)
    .join(swap.file)
    .split(`width=2528${amp}height=1696`)
    .join(`width=1500${amp}height=1000`);
  if (!isHtml) {
    out = out
      .replace(/pixelHeight:1696/g, "pixelHeight:1000")
      .replace(/pixelWidth:2528/g, "pixelWidth:1500")
      .replace(/intrinsicHeight:1696/g, "intrinsicHeight:1000")
      .replace(/intrinsicWidth:2528/g, "intrinsicWidth:1500");
  }
  return out;
}

for (const swap of SWAPS) {
  const at = chunk.indexOf("className:`" + swap.cls + "`");
  if (at < 0) throw new Error(`${swap.name}: card not found in the module`);
  if (!chunk.includes(swap.oldId)) log.push(`${swap.name}: module photo already swapped`);
  else {
    const start = enclosingCall(chunk, at, 3);
    const end = endOfCall(chunk, start);
    let slice = repoint(chunk.slice(start, end), swap, { html: false });
    // The alt text sits in the second argument of the image helper.
    slice = slice.replace(/\},`[^`]*`\)/, "},`" + swap.alt + "`)");
    chunk = chunk.slice(0, start) + slice + chunk.slice(end);
    log.push(`${swap.name}: module photo -> ${swap.file}`);
  }

  if (!html.includes(swap.oldId)) log.push(`${swap.name}: markup photo already swapped`);
  else {
    html = html.replace(new RegExp("<img\\b[^>]*" + swap.oldId.replace(".", "\\.") + "[^>]*>", "g"), (tag) =>
      repoint(tag, swap, { html: true }).replace(/alt="[^"]*"/, `alt="${swap.alt}"`)
    );
    log.push(`${swap.name}: markup photo -> ${swap.file}`);
  }
}

/* 3b. The farmhouse card becomes a warehouse ----------------------- */

/*
 * Same card, different project: title, description and photograph all change
 * together. The replacements are scoped to the card so a common word like the
 * old title cannot match somewhere else on the page.
 */
const RECONTENT = [
  {
    name: "Caserío -> Almacén",
    cls: "framer-zxnsmm-container",
    oldId: "hALoPWrL9COA5FZkxfBBznc.png",
    file: "/img/paneles-cubierta-almacen.jpg",
    alt: "Tres campos de paneles solares sobre la cubierta metálica de un almacén",
    oldTitle: "Caserío",
    title: "Almacén",
    oldText:
      "Instalación de autoconsumo en un caserío rodeado de prados. Estructura adaptada a la cubierta de teja, sin alterar el aspecto tradicional del edificio.",
    text:
      "Autoconsumo sobre la cubierta metálica de un almacén. Tres campos de módulos repartidos a lo largo de la chapa para distribuir la carga y dejar libres los lucernarios y los pasos de mantenimiento.",
  },
];

for (const card of RECONTENT) {
  const at = chunk.indexOf("className:`" + card.cls + "`");
  if (at < 0) throw new Error(`${card.name}: card not found in the module`);
  const start = enclosingCall(chunk, at, 3);
  const end = endOfCall(chunk, start);
  let slice = chunk.slice(start, end);

  if (!slice.includes(card.oldTitle)) log.push(`${card.name}: module already updated`);
  else {
    slice = repoint(slice, card, { html: false })
      .split("`" + card.oldTitle + "`")
      .join("`" + card.title + "`")
      .split(card.oldText)
      .join(card.text)
      .replace(/\},`[^`]*`\)/, "},`" + card.alt + "`)");
    chunk = chunk.slice(0, start) + slice + chunk.slice(end);
    log.push(`${card.name}: module updated`);
  }

  const range = divRange(html, card.cls);
  if (!range) throw new Error(`${card.name}: card not found in the markup`);
  let cardHtml = html.slice(range[0], range[1]);
  if (!cardHtml.includes(card.oldTitle)) log.push(`${card.name}: markup already updated`);
  else {
    cardHtml = repoint(cardHtml, card, { html: true })
      .split(">" + card.oldTitle + "<")
      .join(">" + card.title + "<")
      .split(card.oldText)
      .join(card.text)
      .replace(/alt="[^"]*"/, `alt="${card.alt}"`);
    html = html.slice(0, range[0]) + cardHtml + html.slice(range[1]);
    log.push(`${card.name}: markup updated`);
  }
}

/* 4. One row for the two cards left alone ------------------------- */

/*
 * Removing a card from rows 1 and 2 left each with a single card stretching
 * the full width, breaking the two-per-row grid. "Hotel en la costa" moves up
 * beside "Fábrica" and the emptied row goes away.
 *
 * Both of those cards carry `min-width: 650px`, which the original layout
 * never had to satisfy twice in one row: every row paired one wide card with
 * a flexible one. Side by side they overflow, so one of them has to give up
 * its minimum and take the narrow half.
 *
 * Which one decides where the seam between the two cards falls. Rows two and
 * three read wide-left then wide-right, so row one takes the narrow card on
 * the left: the seam then shifts across the centre line row by row instead of
 * repeating itself. "Fábrica" is the one that yields.
 *
 * Three classes deep, the rule outranks the breakpoint overrides, which set
 * the same minimum aside anyway.
 */
const ROW_KEEP = "framer-3qmzn2";   // Project Card Row 1, holds "Fábrica"
const ROW_DROP = "framer-163orp9";  // Project Card Row 2, holds the hotel
const MOVED_CARD = "framer-1wruy2j-container";
const NARROWED_CARD = "framer-z0atlh-container"; // "Fábrica"

// A descendant combinator, not a child one: before hydration each card is
// still wrapped in its breakpoint variant div, so `>` would not match.
const MERGED_ROW_RULE =
  ` .framer-IqCdm .${ROW_KEEP} .${NARROWED_CARD} { min-width: 0px; }`;
// Any earlier version of the rule, so re-running cannot leave two behind and
// flatten the row into equal halves.
const MERGED_ROW_RULE_ANY =
  / \.framer-IqCdm \.framer-3qmzn2 \.framer-[0-9a-z]+-container \{ min-width: 0px; \}/g;

/** Inserts `text` as the last entry of the children array ending the call. */
function appendChild(host, cardText) {
  const close = host.lastIndexOf("]");
  if (close < 0) throw new Error("appendChild: no children array");
  return host.slice(0, close) + "," + cardText + host.slice(close);
}

{
  const rowAnchor = "f(`div`,{className:`" + ROW_DROP + "`";
  const at = chunk.indexOf(rowAnchor);
  if (at < 0) log.push("rows: already merged in the module");
  else {
    const rowStart = chunk.lastIndexOf(PURE_ANY, at);
    const rowEnd = endOfCall(chunk, rowStart);
    const row = chunk.slice(rowStart, rowEnd);

    const cardAt = row.indexOf("className:`" + MOVED_CARD + "`");
    if (cardAt < 0) throw new Error("rows: the hotel card is not in row 2");
    const cardStart = enclosingCall(row, cardAt, 3);
    const card = row.slice(cardStart, endOfCall(row, cardStart));

    chunk = spliceSibling(chunk, rowStart, rowEnd);

    const keepAt = chunk.indexOf("f(`div`,{className:`" + ROW_KEEP + "`");
    const keepStart = chunk.lastIndexOf(PURE_ANY, keepAt);
    const keepEnd = endOfCall(chunk, keepStart);
    chunk = chunk.slice(0, keepStart) + appendChild(chunk.slice(keepStart, keepEnd), card) + chunk.slice(keepEnd);
    log.push("rows: hotel card moved into row 1, empty row removed (module)");
  }

  // In the markup every card sits in its own `ssr-variant` wrapper, one per
  // breakpoint, so the wrapper travels with the card. Row 1 still carries the
  // empty wrapper the retired card left behind; it goes at the same time.
  const dropRange = divRange(html, ROW_DROP);
  if (!dropRange) log.push("rows: already merged in the markup");
  else {
    const rowHtml = html.slice(dropRange[0], dropRange[1]);
    const wrapRange = divRange(rowHtml, "ssr-variant");
    if (!wrapRange) throw new Error("rows: no variant wrapper in row 2 markup");
    const wrapHtml = rowHtml.slice(wrapRange[0], wrapRange[1]);
    if (!wrapHtml.includes(MOVED_CARD)) throw new Error("rows: row 2's first wrapper is not the hotel card");

    html = html.slice(0, dropRange[0]) + html.slice(dropRange[1]);

    let keepRange = divRange(html, ROW_KEEP);
    if (!keepRange) throw new Error("rows: row 1 is missing from the markup");
    let keepHtml = html.slice(keepRange[0], keepRange[1]);
    keepHtml = keepHtml.replace('<div class="ssr-variant"></div>', "");
    keepHtml = keepHtml.slice(0, keepHtml.length - "</div>".length) + wrapHtml + "</div>";
    html = html.slice(0, keepRange[0]) + keepHtml + html.slice(keepRange[1]);
    log.push("rows: hotel card moved into row 1, empty row removed (markup)");
  }
}

/*
 * The same rule has to reach two stylesheets written in different styles: the
 * module spaces its CSS out, the markup ships it minified. Rather than match
 * either spelling, find the rule that sets the 650px minimum and slip the
 * override in just after it.
 */
function addMergedRowRule(text, label) {
  const stripped = text.replace(MERGED_ROW_RULE_ANY, "");
  if (stripped !== text) log.push(`merged-row CSS: dropped the previous rule from the ${label}`);
  text = stripped;

  const at = text.indexOf("min-width: 650px");
  const minified = at < 0 ? text.indexOf("min-width:650px") : -1;
  const found = at >= 0 ? at : minified;
  if (found < 0) {
    log.push(`merged-row CSS: the 650px rule is not in the ${label}`);
    return text;
  }
  const close = text.indexOf("}", found);
  if (close < 0) {
    log.push(`merged-row CSS: unterminated rule in the ${label}`);
    return text;
  }
  log.push(`merged-row CSS: added to the ${label}`);
  return text.slice(0, close + 1) + MERGED_ROW_RULE + text.slice(close + 1);
}

chunk = addMergedRowRule(chunk, "module");
html = addMergedRowRule(html, "markup");

fs.writeFileSync(CHUNK, chunk);
fs.writeFileSync(HTML, html);
console.log(log.join("\n"));
