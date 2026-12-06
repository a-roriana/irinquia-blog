/* Irinquia blog — vanilla JS.
 *
 *   - `(theme 'dark)` / `(theme 'light)` toggle (persisted, follows the OS)
 *   - REPL syntax colouring for the `> (display …)` prompt lines
 *   - Lisp highlighting + `(copy)` button for fenced code blocks
 *   - KaTeX rendering (when the CDN script is available)
 *   - timeline / catalog paging on index pages
 *
 * Index pages fetch `/<index-root>/<type>.<n>.html` chunks produced by the
 * builder (`index` = timeline, `catalog` = directory catalog).  Everything is
 * progressive: without JS the page still shows the introduction and links. */

"use strict";

const pathParts = (location.pathname.replace(/[^/]*$/, "") || "/").replace(/^\/+|\/+$/g, "");
const indexRoot = "/index/" + (pathParts ? pathParts + "/" : "");

let indexType = "index";
let indexNow = 1;
let indexMax = 0;
let indexBox = null;
let indexHint = null;
let indexToken = 0;
let controls = {};

/* --- theme ---------------------------------------------------------------- */

const THEME_KEY = "irq-theme";
const darkQuery = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
let themeButton = null;

function storedTheme() {
  try {
    const t = localStorage.getItem(THEME_KEY);
    return t === "dark" || t === "light" ? t : null;
  } catch (err) {
    return null;
  }
}

function effectiveTheme() {
  return storedTheme() || (darkQuery && darkQuery.matches ? "dark" : "light");
}

function applyTheme() {
  const t = storedTheme();
  if (t) document.documentElement.setAttribute("data-theme", t);
  else document.documentElement.removeAttribute("data-theme");
  updateThemeButton();
}

function updateThemeButton() {
  if (!themeButton) return;
  const next = effectiveTheme() === "dark" ? "light" : "dark";
  themeButton.textContent = `(theme '${next})`;
  themeButton.setAttribute("aria-label", `Switch to ${next} theme`);
  themeButton.title = `Switch to the ${next} theme`;
}

function toggleTheme() {
  const next = effectiveTheme() === "dark" ? "light" : "dark";
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch (err) {
    /* private mode: still switch for this page view */
    document.documentElement.setAttribute("data-theme", next);
  }
  applyTheme();
}

function initTheme() {
  const header = document.querySelector("body > header");
  if (header) {
    themeButton = document.createElement("button");
    themeButton.type = "button";
    themeButton.className = "theme-toggle";
    themeButton.addEventListener("click", toggleTheme);
    header.appendChild(themeButton);
  }
  applyTheme();
  if (darkQuery) {
    const onChange = () => updateThemeButton();
    if (darkQuery.addEventListener) darkQuery.addEventListener("change", onChange);
    else if (darkQuery.addListener) darkQuery.addListener(onChange);
  }
}

// Apply a stored preference as early as the script runs (before first paint
// of anything below the fold).
applyTheme();

/* --- REPL prompt colouring ------------------------------------------------ */

function span(cls, text) {
  const el = document.createElement("span");
  el.className = cls;
  el.textContent = text;
  return el;
}

/* Special forms get the keyword colour; any other call head is a function;
 * everything else (`meta-info`, `posts`, `x` …) is a plain variable. */
const REPL_FORMS = new Set([
  "define", "define-type", "define-sig", "define-alg", "let", "letrec", "set!",
  "if", "when", "unless", "cond", "begin", "lambda", "fn", "elim", "match",
  "module", "import", "export", "for", "do", "quote", "and", "or", "with-alg",
]);

function colourRepl(frame) {
  if (frame.dataset.coloured === "1") return;
  frame.dataset.coloured = "1";
  const walker = document.createTreeWalker(frame, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);

  let head = false;   // next symbol is the head of a call: (define …)
  let quoted = false; // previous token was a `'`
  const token = /\s+|[()[\]]|'|#:[^\s()[\]]+|[^\s()[\]']+/g;

  nodes.forEach((node) => {
    if (node.parentElement && node.parentElement.closest("button")) return;
    const text = node.nodeValue;
    const frag = document.createDocumentFragment();
    let m;
    token.lastIndex = 0;
    while ((m = token.exec(text)) !== null) {
      const t = m[0];
      if (/^\s/.test(t)) {
        frag.appendChild(document.createTextNode(t));
      } else if (t === "(") {
        frag.appendChild(span("tok-paren", t));
        head = !quoted;
        quoted = false;
      } else if (t === ")" || t === "[" || t === "]") {
        frag.appendChild(span("tok-paren", t));
        head = false;
        quoted = false;
      } else if (t === "'") {
        frag.appendChild(span("tok-quote", t));
        quoted = true;
      } else if (t.startsWith("#:")) {
        frag.appendChild(span("tok-kw", t));
        head = false;
        quoted = false;
      } else {
        let cls = "tok-sym";
        if (head) cls = REPL_FORMS.has(t) ? "tok-form" : "tok-fn";
        frag.appendChild(span(cls, t));
        head = false;
        quoted = false;
      }
    }
    node.parentNode.replaceChild(frag, node);
  });
}

function initRepl() {
  document.querySelectorAll(".repl-frame").forEach(colourRepl);
}

/* --- table of contents ---------------------------------------------------- */

// Indent by depth relative to the shallowest heading present.
function initToc() {
  const items = document.querySelectorAll("#table-of-contents .toc li[class*='toc-level-']");
  const level = (li) => {
    const m = /toc-level-(\d+)/.exec(li.className);
    return m ? Number.parseInt(m[1], 10) : 0;
  };
  let min = Infinity;
  items.forEach((li) => { min = Math.min(min, level(li)); });
  items.forEach((li) => li.style.setProperty("--toc-depth", String(level(li) - min)));
}

/* --- code blocks ---------------------------------------------------------- */

const LISP_LANGS = new Set([
  "irq", "irinquia", "scheme", "scm", "ss", "lisp", "racket", "rkt",
  "clojure", "clj", "elisp", "commonlisp", "cl", "sexp",
]);

const SPECIAL_FORMS = new Set([
  "define", "define-type", "define-syntax", "define-macro", "define-record-type",
  "lambda", "fn", "λ", "let", "let*", "letrec", "letrec*", "let-values", "named-let",
  "if", "cond", "case", "else", "when", "unless", "begin", "do", "loop",
  "set!", "and", "or", "not", "quote", "quasiquote", "unquote", "match",
  "module", "import", "export", "require", "provide", "struct", "type", "region",
  "with", "for", "for/list", "ref", "deref", "fix",
]);

function escapeHtml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function wrapTok(cls, s) {
  return `<span class="${cls}">${escapeHtml(s)}</span>`;
}

// Tokenize one line; `st` carries multi-line strings / block comments over.
function lispLine(text, st) {
  let out = "";
  let i = 0;
  const n = text.length;
  let afterOpen = false;
  while (i < n) {
    const c = text[i];
    if (st.block > 0) {
      let j = i;
      while (j < n && st.block > 0) {
        if (text.startsWith("|#", j)) { st.block -= 1; j += 2; }
        else if (text.startsWith("#|", j)) { st.block += 1; j += 2; }
        else j += 1;
      }
      out += wrapTok("co", text.slice(i, j));
      i = j;
    } else if (st.str) {
      let j = i;
      while (j < n) {
        if (text[j] === "\\") j += 2;
        else if (text[j] === '"') { st.str = false; j += 1; break; }
        else j += 1;
      }
      j = Math.min(j, n);
      out += wrapTok("st", text.slice(i, j));
      i = j;
    } else if (c === ";") {
      out += wrapTok("co", text.slice(i));
      i = n;
    } else if (text.startsWith("#|", i)) {
      st.block = 1;
      let j = i + 2;
      while (j < n && st.block > 0) {
        if (text.startsWith("|#", j)) { st.block -= 1; j += 2; }
        else if (text.startsWith("#|", j)) { st.block += 1; j += 2; }
        else j += 1;
      }
      out += wrapTok("co", text.slice(i, j));
      i = j;
    } else if (c === '"') {
      st.str = true;
      let j = i + 1;
      while (j < n) {
        if (text[j] === "\\") j += 2;
        else if (text[j] === '"') { st.str = false; j += 1; break; }
        else j += 1;
      }
      j = Math.min(j, n);
      out += wrapTok("st", text.slice(i, j));
      i = j;
    } else if (/[()[\]{}]/.test(c)) {
      let j = i;
      while (j < n && /[()[\]{}]/.test(text[j])) j += 1;
      const run = text.slice(i, j);
      out += wrapTok("pn", run);
      afterOpen = /[([]$/.test(run);
      i = j;
    } else if (/\s/.test(c)) {
      let j = i;
      while (j < n && /\s/.test(text[j])) j += 1;
      out += escapeHtml(text.slice(i, j));
      i = j;
    } else {
      let j = i;
      while (j < n && !/[\s()[\]{}";]/.test(text[j])) j += 1;
      if (j === i) j += 1; // lone quote char etc.
      const atom = text.slice(i, j);
      let cls = "";
      if (atom.startsWith("#:")) cls = "at";
      else if (/^[+-]?(\d|\.\d)/.test(atom) && !Number.isNaN(Number.parseFloat(atom))) cls = "dv";
      else if (atom === "#t" || atom === "#f" || atom === "#true" || atom === "#false") cls = "cn";
      else if (SPECIAL_FORMS.has(atom)) cls = "kw";
      else if (/^[A-Z][\w-]*$/.test(atom)) cls = "dt";
      else if (afterOpen) cls = "fu";
      out += cls ? wrapTok(cls, atom) : escapeHtml(atom);
      afterOpen = false;
      i = j;
    }
  }
  return out;
}

function highlightLisp(code) {
  const st = { str: false, block: 0 };
  code.querySelectorAll(".code-line").forEach((line) => {
    line.innerHTML = lispLine(line.textContent || "", st);
  });
}

function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    return navigator.clipboard.writeText(text);
  }
  return new Promise((resolve, reject) => {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed;top:-1000px;opacity:0";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy") ? resolve() : reject(new Error("copy failed"));
    } catch (err) {
      reject(err);
    } finally {
      document.body.removeChild(ta);
    }
  });
}

function addCopyButton(box, code, lang) {
  const tools = document.createElement("div");
  tools.className = "code-tools";
  if (lang) {
    const tag = document.createElement("span");
    tag.className = "code-lang";
    tag.textContent = lang;
    tools.appendChild(tag);
  }
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "copy-btn";
  btn.textContent = "(copy)";
  btn.setAttribute("aria-label", "Copy code to clipboard");
  let timer = 0;
  const flash = (state, label) => {
    btn.dataset.state = state;
    btn.textContent = label;
    clearTimeout(timer);
    timer = setTimeout(() => {
      delete btn.dataset.state;
      btn.textContent = "(copy)";
    }, 1600);
  };
  btn.addEventListener("click", () => {
    const lines = code.querySelectorAll(".code-line");
    const text = lines.length
      ? Array.from(lines, (l) => l.textContent).join("\n")
      : code.textContent || "";
    copyText(text).then(
      () => flash("copied", "(copied!)"),
      () => flash("failed", "(failed)"),
    );
  });
  tools.appendChild(btn);
  box.appendChild(tools);
}

function initCode() {
  document.querySelectorAll("div.sourceCode").forEach((box) => {
    if (box.dataset.enhanced === "1") return;
    box.dataset.enhanced = "1";
    const code = box.querySelector("pre > code");
    if (!code) return;
    const m = /(?:^|\s)language-(\S+)/.exec(code.className);
    const lang = m ? m[1] : "";
    if (LISP_LANGS.has(lang.toLowerCase())) highlightLisp(code);
    addCopyButton(box, code, lang);
  });
}

/* --- math ----------------------------------------------------------------- */

const KATEX_OPTS = { throwOnError: false, strict: false, minRuleThickness: 0.06 };

function katexInto(el, tex, display) {
  try {
    katex.render(tex, el, Object.assign({ displayMode: display }, KATEX_OPTS));
    el.dataset.rendered = "1";
  } catch (err) {
    el.dataset.rendered = "0";
  }
}

/* The builder emits the math flow structurally:
 *   .math-block > .math-flow > .math-row > .math.display.math-item
 * BNF items also carry `data-stacked` (the one-alternative-per-row TeX).  The
 * front end no longer splits TeX strings; it only renders each item and swaps
 * a BNF item to its stacked alternative when the normal form overflows. */
function fitBnf(el) {
  if (el._normalTex === undefined) el._normalTex = el.textContent || "";
  const normal = el._normalTex;
  const stacked = el.dataset.stacked || "";
  el.classList.remove("is-stacked");
  katexInto(el, normal, true);
  if (stacked && el.scrollWidth > el.clientWidth + 1) {
    katexInto(el, stacked, true);
    el.classList.add("is-stacked");
  }
}

let lastWidth = window.innerWidth;

function refitMath() {
  document.querySelectorAll(".math-item[data-stacked]").forEach(fitBnf);
}

function renderMath() {
  if (typeof katex === "undefined") return;
  document.querySelectorAll(".math").forEach((el) => {
    const display = el.classList.contains("display");
    if (el.dataset.stacked) {
      fitBnf(el);
      return;
    }
    if (el.dataset.rendered === "1") return;
    katexInto(el, el.textContent || "", display);
  });
  // web-font metrics arrive late; re-measure the stackable BNFs then, and on resize
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(refitMath);
  let timer = 0;
  window.addEventListener("resize", () => {
    if (window.innerWidth === lastWidth) return;
    lastWidth = window.innerWidth;
    clearTimeout(timer);
    timer = setTimeout(refitMath, 150);
  });
}

/* --- index paging --------------------------------------------------------- */

function indexUrl(kind, n) {
  return `${indexRoot}${kind}.${n}.html`;
}

function note(text, cls) {
  const el = document.createElement("span");
  el.className = "index-note" + (cls ? " " + cls : "");
  el.textContent = text;
  return el;
}

function showNote(state, text, cls) {
  if (!indexBox) return null;
  indexBox.dataset.state = state;
  indexBox.textContent = "";
  const el = note(text, cls);
  indexBox.appendChild(el);
  return el;
}

function updatePager() {
  if (indexHint) {
    indexHint.innerHTML = `${indexNow} <span class="repl-quote">#:in</span> ${indexMax}`;
  }
  document.querySelectorAll("button.page-control").forEach((b) => {
    const act = b.getAttribute("onclick") || "";
    if (act.indexOf("previndex") === 0) b.disabled = indexNow <= 1;
    else if (act.indexOf("nextindex") === 0) b.disabled = indexNow >= indexMax;
  });
}

function updateIndex() {
  if (!indexBox) return;
  updatePager();
  if (indexMax <= 0 || indexNow < 1) {
    showNote("empty", "; nothing here yet");
    return;
  }
  const token = ++indexToken;
  indexBox.dataset.state = "loading";
  const retry = () => updateIndex();
  fetch(indexUrl(indexType, indexNow))
    .then((res) => {
      if (!res.ok) throw new Error(String(res.status));
      return res.text();
    })
    .then((text) => {
      if (token !== indexToken) return;
      if (!text.trim()) {
        showNote("empty", "; nothing here yet");
        return;
      }
      indexBox.dataset.state = "ready";
      indexBox.innerHTML = text;
    })
    .catch(() => {
      if (token !== indexToken) return;
      const el = showNote("error", "; could not load this page");
      if (el) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "page-control";
        btn.textContent = "retry";
        btn.addEventListener("click", retry);
        el.appendChild(btn);
      }
    });
}

function setIndexType(type) {
  if (type === indexType) return;
  if (controls[indexType]) {
    controls[indexType].classList.remove("page-control-active");
    controls[indexType].setAttribute("aria-pressed", "false");
  }
  if (controls[type]) {
    controls[type].classList.add("page-control-active");
    controls[type].setAttribute("aria-pressed", "true");
  }
  indexType = type;
  indexNow = 1;
  initIndexContent();
}

function nextIndex() {
  if (indexNow >= indexMax) return;
  indexNow += 1;
  updateIndex();
}

function prevIndex() {
  if (indexNow <= 1) return;
  indexNow -= 1;
  updateIndex();
}

function initIndexContent() {
  indexBox = document.getElementById("index-content");
  indexHint = document.getElementById("temp-index-hint");
  if (!indexBox) return;
  const token = ++indexToken;
  showNote("loading", "; loading", "is-loading");
  fetch(`${indexRoot}${indexType}.count.txt`)
    .then((res) => (res.ok ? res.text() : "0"))
    .then((text) => {
      if (token !== indexToken) return;
      indexMax = Number.parseInt(text.trim(), 10) || 0;
      indexNow = indexMax > 0 ? 1 : 0;
      updateIndex();
    })
    .catch(() => {
      if (token !== indexToken) return;
      indexMax = 0;
      indexNow = 0;
      updateIndex();
    });
}

function initIndex() {
  controls.index = document.getElementById("control-set-to-index");
  controls.catalog = document.getElementById("control-set-to-catalog");
  Object.keys(controls).forEach((k) => {
    if (controls[k]) controls[k].setAttribute("aria-pressed", "false");
  });
  if (controls.index) {
    controls.index.classList.add("page-control-active");
    controls.index.setAttribute("aria-pressed", "true");
  }
  initIndexContent();
}

/* --- boot ----------------------------------------------------------------- */

function boot() {
  initTheme();
  initRepl();
  initToc();
  initCode();
  renderMath();
  if (document.getElementById("index-content")) initIndex();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot);
} else {
  boot();
}

window.set_index_type = setIndexType;
window.nextindex = nextIndex;
window.previndex = prevIndex;
