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
  const at = chunk.indexOf(card.cls);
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
  const at = chunk.indexOf(swap.cls);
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

fs.writeFileSync(CHUNK, chunk);
fs.writeFileSync(HTML, html);
console.log(log.join("\n"));
