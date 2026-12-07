// Recolor engine: rewrites the page's own colors instead of inverting it.
// For every stylesheet it writes a companion sheet, placed right after the
// original, that repeats each selector with transformed colors. Inline styles,
// SVG presentation attributes and CSS variables are handled too.
(() => {
  const K = globalThis.DuskColors;

  const KIND = {
    'background-color': 'bg', 'background-image': 'bg', 'box-shadow': 'bg', 'text-shadow': 'bg',
    color: 'tx', 'caret-color': 'tx', '-webkit-text-fill-color': 'tx', 'text-decoration-color': 'tx',
    fill: 'tx', stroke: 'tx', '-webkit-text-stroke-color': 'tx', 'text-emphasis-color': 'tx',
    'border-top-color': 'bd', 'border-right-color': 'bd', 'border-bottom-color': 'bd', 'border-left-color': 'bd',
    'border-block-start-color': 'bd', 'border-block-end-color': 'bd', 'border-inline-start-color': 'bd',
    'border-inline-end-color': 'bd', 'outline-color': 'bd', 'column-rule-color': 'bd',
  };
  // Shorthands that report empty longhands when they contain var().
  const SHORTHANDS = {
    background: ['background-color', 'bg'],
    border: ['border-color', 'bd'], 'border-color': ['border-color', 'bd'],
    'border-top': ['border-top-color', 'bd'], 'border-right': ['border-right-color', 'bd'],
    'border-bottom': ['border-bottom-color', 'bd'], 'border-left': ['border-left-color', 'bd'],
    'border-block': ['border-block-color', 'bd'], 'border-inline': ['border-inline-color', 'bd'],
    outline: ['outline-color', 'bd'], 'text-decoration': ['text-decoration-color', 'tx'],
  };
  const KINDS = ['bg', 'tx', 'bd'];
  const COLOR_RE = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^()]*\)|(?<![\w-])[a-z]{3,20}(?![\w-])/gi;
  const TRIPLET_RE = /^\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*$/;

  let P = K.params({});
  let cache = new Map();
  let ruleCache = new WeakMap();
  let generation = 0;

  function color(kind, token) {
    const key = kind + token;
    let v = cache.get(key);
    if (v === undefined) {
      const c = K.parse(token);
      v = c ? K.transform(kind, c, P) : null;
      cache.set(key, v);
    }
    return v;
  }

  // Rewrite var(--x, fb) → var(--dusk-K--x, var(--x, fb')) and transform
  // color tokens elsewhere. Returns null when nothing changed.
  function transformValue(value, kind, base) {
    if (!value || value.length > 4000) return null;
    let changed = false;
    const urls = [];
    let v = value.replace(/url\((?:[^()"']|"[^"]*"|'[^']*')*\)/gi, (m) => {
      urls.push(m);
      return `\u0001${urls.length - 1}\u0001`;
    });

    const plain = (s) =>
      s.replace(COLOR_RE, (tok) => {
        const t = color(kind, tok);
        if (t == null) return tok;
        changed = true;
        return t;
      });

    function walk(s) {
      let out = '';
      let i = 0;
      while (i < s.length) {
        const j = s.indexOf('var(', i);
        if (j === -1) {
          out += plain(s.slice(i));
          break;
        }
        out += plain(s.slice(i, j));
        let depth = 0;
        let k = j + 3;
        for (; k < s.length; k++) {
          if (s[k] === '(') depth++;
          else if (s[k] === ')' && --depth === 0) break;
        }
        const inner = s.slice(j + 4, k);
        const comma = inner.indexOf(',');
        const name = (comma === -1 ? inner : inner.slice(0, comma)).trim();
        if (/^--[\w-]+$/.test(name) && !name.startsWith('--dusk-')) {
          const fb = comma === -1 ? '' : `, ${walk(inner.slice(comma + 1))}`;
          out += `var(--dusk-${kind}${name}, var(${name}${fb}))`;
          changed = true;
        } else {
          out += s.slice(j, k + 1);
        }
        i = k + 1;
      }
      return out;
    }

    v = walk(v);
    if (!changed) return null;
    return v.replace(/\u0001(\d+)\u0001/g, (_, n) => absolutize(urls[n], base));
  }

  function absolutize(urlFn, base) {
    if (!base) return urlFn;
    const m = urlFn.match(/^url\(\s*(['"]?)(.*?)\1\s*\)$/i);
    if (!m || /^(data:|#)/i.test(m[2])) return urlFn;
    try {
      return `url("${new URL(m[2], base).href}")`;
    } catch {
      return urlFn;
    }
  }

  // Custom properties holding colors get three companions, one per kind.
  function varCompanions(name, value, base) {
    const out = [];
    const tri = value.match(TRIPLET_RE);
    for (const kind of KINDS) {
      let v;
      if (tri) {
        const t = color(kind, `rgb(${tri[1]}, ${tri[2]}, ${tri[3]})`);
        v = t && t.match(/\d+/g).slice(0, 3).join(tri[0].includes(',') ? ', ' : ' ');
      } else {
        v = transformValue(value, kind, base);
      }
      if (v != null) out.push([`--dusk-${kind}${name}`, v]);
    }
    return out;
  }

  // Returns [[prop, value, important], ...] for one declaration block.
  function declarations(style, base) {
    const out = [];
    let pendingShorthand = false;
    for (let i = 0; i < style.length; i++) {
      const prop = style[i];
      if (prop.startsWith('--')) {
        if (prop.startsWith('--dusk-')) continue;
        const value = style.getPropertyValue(prop);
        for (const [n, v] of varCompanions(prop, value, base)) out.push([n, v, '']);
        continue;
      }
      const kind = KIND[prop];
      if (!kind) continue;
      const value = style.getPropertyValue(prop);
      if (!value) {
        pendingShorthand = true; // a shorthand used var(); handled below
        continue;
      }
      const v = transformValue(value, kind, base);
      if (v != null) out.push([prop, v, style.getPropertyPriority(prop)]);
    }
    collapseBorders(out);
    if (!pendingShorthand) return out;
    for (const sh in SHORTHANDS) {
      const value = style.getPropertyValue(sh);
      if (!value || !value.includes('var(')) continue;
      const [longhand, kind] = SHORTHANDS[sh];
      if (style.getPropertyValue(longhand === 'border-color' ? 'border-top-color' : longhand)) continue;
      const ref = value.match(/var\(\s*--[\w-]+\s*(?:,[^()]*(?:\([^()]*\)[^()]*)*)?\)/);
      if (!ref) continue;
      const v = transformValue(ref[0], kind, base);
      if (v != null) out.push([longhand, v, style.getPropertyPriority(sh)]);
    }
    return out;
  }

  const SIDES = ['border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color'];
  function collapseBorders(out) {
    const idx = SIDES.map((s) => out.findIndex((d) => d[0] === s));
    if (idx.some((i) => i === -1)) return;
    const [a] = idx.map((i) => out[i]);
    if (!idx.every((i) => out[i][1] === a[1] && out[i][2] === a[2])) return;
    const keep = ['border-color', a[1], a[2]];
    for (const i of idx.sort((x, y) => y - x)) out.splice(i, 1);
    out.push(keep);
  }

  const block = (decls) => decls.map(([p, v, imp]) => `${p}:${v}${imp ? ' !important' : ''};`).join('');

  function rulesToCss(rules, base, depth = 0) {
    let css = '';
    if (depth > 12) return css;
    for (const rule of rules) {
      try {
        if (rule instanceof CSSStyleRule) {
          // Rules rarely change, so reprocessing a growing sheet only pays for new rules.
          const hit = ruleCache.get(rule);
          if (hit && hit.gen === generation && !(rule.cssRules && rule.cssRules.length)) {
            css += hit.css;
            continue;
          }
          const d = block(declarations(rule.style, base));
          const nested = rule.cssRules && rule.cssRules.length ? rulesToCss(rule.cssRules, base, depth + 1) : '';
          const out = d || nested ? `${rule.selectorText}{${d}${nested}}` : '';
          ruleCache.set(rule, { gen: generation, css: out });
          css += out;
        } else if (rule instanceof CSSImportRule) {
          if (rule.styleSheet) {
            let inner = '';
            try {
              inner = rulesToCss(rule.styleSheet.cssRules, rule.styleSheet.href || base, depth + 1);
            } catch {
              pendingImports.add(rule.styleSheet.href);
            }
            const media = rule.media && rule.media.mediaText;
            if (inner) css += media && media !== 'all' ? `@media ${media}{${inner}}` : inner;
          }
        } else if (typeof CSSLayerStatementRule !== 'undefined' && rule instanceof CSSLayerStatementRule) {
          css += `@layer ${rule.nameList.join(',')};`;
        } else if (rule.cssRules) {
          const inner = rulesToCss(rule.cssRules, base, depth + 1);
          if (!inner) continue;
          let head;
          if (rule instanceof CSSMediaRule) head = `@media ${rule.media.mediaText}`;
          else if (rule instanceof CSSSupportsRule) head = `@supports ${rule.conditionText}`;
          else if (typeof CSSLayerBlockRule !== 'undefined' && rule instanceof CSSLayerBlockRule) head = `@layer ${rule.name}`;
          else if (rule instanceof CSSKeyframesRule || rule instanceof CSSFontFaceRule) continue;
          else head = rule.cssText.slice(0, rule.cssText.indexOf('{')).trim();
          if (/^@(-webkit-)?keyframes/i.test(head)) continue;
          css += `${head}{${inner}}`;
        }
      } catch {
        /* skip rules we cannot read */
      }
    }
    return css;
  }

  // ---------------- Engine state ----------------
  let active = false;
  let fetchCss = null;
  const pendingImports = new Set();
  const tracked = new Map(); // owner node → { sheet, count, el, sig }
  const remote = new Map(); // href → css text ('' while loading)
  let baseEl = null;
  let fallbackEl = null;
  let adopted = null;
  let pollTimer = 0;
  const OUR = 'data-dusk-r';

  function makeStyle(kind) {
    const el = document.createElement('style');
    el.setAttribute(OUR, kind);
    return el;
  }

  function baseCss() {
    const bg = color('bg', '#ffffff');
    const tx = color('tx', '#000000');
    const link = color('tx', '#0000ee');
    const visited = color('tx', '#551a8b');
    const sel = color('bg', '#a9c7f0');
    const bd = color('bd', '#cccccc');
    let css = `:root{color-scheme:dark !important}
:where(html){background-color:${bg};color:${tx}}
:where(a:link){color:${link}} :where(a:visited){color:${visited}}
::selection{background-color:${sel};color:${tx}}
:where(input,textarea,select,button){background-color:${color('bg', '#f8f8f8')};color:${tx};border-color:${bd}}
:where(hr){border-color:${bd}}
[data-dusk-a~=fill]:where(*){fill:var(--dusk-a-fill)}
[data-dusk-a~=stroke]:where(*){stroke:var(--dusk-a-stroke)}
[data-dusk-a~=bgcolor]:where(*){background-color:var(--dusk-a-bgcolor)}
[data-dusk-a~=color]:where(*){color:var(--dusk-a-color)}
`;
    for (const prop in INLINE) css += `[data-dusk-i~=${INLINE[prop]}]{${prop}:var(--dusk-i-${INLINE[prop]}) !important}\n`;
    for (const sh in SHORTHANDS) {
      const [lh] = SHORTHANDS[sh];
      const id = 'v-' + lh;
      css += `[data-dusk-i~=${id}]{${lh}:var(--dusk-i-${id}) !important}\n`;
    }
    return css;
  }
  const INLINE = {};
  Object.keys(KIND).forEach((p, i) => (INLINE[p] = 'p' + i));

  const FALLBACK = () =>
    `html,body,body :not(iframe):not(img):not(video):not(canvas){background-color:${color('bg', '#fff')} !important;color:${color('tx', '#000')} !important;border-color:${color('bd', '#ccc')} !important}`;

  function head() {
    return document.head || document.documentElement;
  }

  // ---------- Stylesheets ----------
  function ownerOf(sheet) {
    return sheet.ownerNode;
  }

  function sheetCss(sheet) {
    const base = sheet.href || document.baseURI;
    let rules;
    try {
      rules = sheet.cssRules;
    } catch {
      rules = null;
    }
    if (!rules) {
      // Cross-origin: fetch the text through the extension.
      const href = sheet.href;
      if (!href || !fetchCss) return '';
      if (!remote.has(href)) {
        remote.set(href, null);
        fetchCss(href).then((text) => {
          remote.set(href, text || '');
          refreshAll();
        });
      }
      const text = remote.get(href);
      if (!text) return '';
      try {
        const cs = new CSSStyleSheet();
        cs.replaceSync(text);
        rules = cs.cssRules;
      } catch {
        return '';
      }
    }
    let css = rulesToCss(rules, base);
    const media = sheet.media && sheet.media.mediaText;
    if (css && media && media !== 'all') css = `@media ${media}{${css}}`;
    return css;
  }

  function countOf(sheet) {
    try {
      return sheet.cssRules.length;
    } catch {
      return remote.get(sheet.href) ? -2 : -1;
    }
  }

  function processSheet(sheet, force) {
    const node = ownerOf(sheet);
    if (!node || node.hasAttribute?.(OUR)) return;
    let rec = tracked.get(node);
    const count = countOf(sheet);
    if (rec && !force && rec.sheet === sheet && rec.count === count && rec.el.isConnected && rec.el.previousSibling === node) return;
    if (!rec) {
      rec = { el: makeStyle('o') };
      tracked.set(node, rec);
    }
    rec.sheet = sheet;
    rec.count = count;
    const css = sheet.disabled ? '' : sheetCss(sheet);
    if (rec.el.textContent !== css) rec.el.textContent = css;
    if (rec.el.previousSibling !== node) node.after(rec.el);
  }

  function processAdopted(force) {
    const list = document.adoptedStyleSheets;
    if (!list) return;
    const theirs = list.filter((s) => s !== adopted);
    if (!theirs.length) return;
    const sig = theirs.map(countOf).join(',');
    if (!adopted) adopted = new CSSStyleSheet();
    if (force || adopted._sig !== sig) {
      adopted._sig = sig;
      adopted.replaceSync(theirs.map((s) => rulesToCss(s.cssRules, document.baseURI)).join('\n'));
    }
    if (list[list.length - 1] !== adopted) document.adoptedStyleSheets = [...theirs, adopted];
  }

  function processAllSheets(force) {
    for (const sheet of Array.from(document.styleSheets)) processSheet(sheet, force);
    for (const [node, rec] of tracked) {
      if (!node.isConnected) {
        rec.el.remove();
        tracked.delete(node);
      }
    }
    try {
      processAdopted(force);
    } catch {
      /* ignore */
    }
  }

  // ---------- Inline styles and presentation attributes ----------
  function processInline(el) {
    const st = el.style;
    const marks = [];
    if (st && st.length) {
      const decls = declarations(st, document.baseURI);
      for (const [prop, v] of decls) {
        let name;
        if (prop.startsWith('--dusk-')) name = prop;
        else {
          const id = INLINE[prop] || 'v-' + prop;
          marks.push(id);
          name = `--dusk-i-${id}`;
        }
        if (st.getPropertyValue(name) !== v) st.setProperty(name, v);
      }
    }
    const want = marks.join(' ');
    if ((el.getAttribute('data-dusk-i') || '') !== want) {
      if (want) el.setAttribute('data-dusk-i', want);
      else el.removeAttribute('data-dusk-i');
    }
  }

  const ATTRS = { fill: 'tx', stroke: 'tx', bgcolor: 'bg', color: 'tx' };

  // Small SVGs are icons: their colors behave like text. Large ones are charts
  // and illustrations, where light strokes and fills are gridlines and panels
  // that should go dark.
  function isLargeSvg(el) {
    const svg = el.localName === 'svg' ? el : el.ownerSVGElement;
    if (!svg) return false;
    if (svg._duskLarge !== undefined) return svg._duskLarge;
    const vb = svg.viewBox && svg.viewBox.baseVal;
    const w = Math.max(vb ? vb.width : 0, parseFloat(svg.getAttribute('width')) || 0);
    return (svg._duskLarge = w > 96);
  }
  function attrKind(el, a, raw) {
    if ((a === 'fill' || a === 'stroke') && isLargeSvg(el)) {
      const c = K.parse(raw);
      if (c && K.rgbToHsl(c[0], c[1], c[2])[2] > 0.6) return a === 'fill' ? 'bg' : 'bd';
    }
    return ATTRS[a];
  }

  function processAttrs(el) {
    const marks = [];
    for (const a in ATTRS) {
      if (a === 'color' && el.localName !== 'font') continue;
      const raw = el.getAttribute(a);
      if (!raw) continue;
      const v = color(attrKind(el, a, raw.trim()), raw.trim());
      if (!v) continue;
      marks.push(a);
      if (el.style.getPropertyValue(`--dusk-a-${a}`) !== v) el.style.setProperty(`--dusk-a-${a}`, v);
    }
    const want = marks.join(' ');
    if ((el.getAttribute('data-dusk-a') || '') !== want) {
      if (want) el.setAttribute('data-dusk-a', want);
      else el.removeAttribute('data-dusk-a');
    }
  }

  const ELEMENT_SEL = '[style],[fill],[stroke],[bgcolor],font[color]';
  function processTree(root) {
    if (!(root instanceof Element)) return;
    if (root.matches(ELEMENT_SEL)) processElement(root);
    for (const el of root.querySelectorAll(ELEMENT_SEL)) processElement(el);
  }
  function processElement(el) {
    if (el.hasAttribute('style')) processInline(el);
    if (el.hasAttribute('fill') || el.hasAttribute('stroke') || el.hasAttribute('bgcolor') || el.hasAttribute('color')) processAttrs(el);
  }

  // ---------- Observation ----------
  const mo = new MutationObserver((records) => {
    if (!active) return;
    let sheets = false;
    for (const r of records) {
      if (r.type === 'attributes') {
        const t = r.target;
        if (r.attributeName === 'style') processInline(t);
        else processAttrs(t);
        continue;
      }
      for (const n of r.addedNodes) {
        if (n.nodeType !== 1) {
          if (r.target.localName === 'style') sheets = true;
          continue;
        }
        if (n.hasAttribute(OUR)) continue;
        if (n.localName === 'style' || (n.localName === 'link' && /stylesheet/i.test(n.rel))) {
          sheets = true;
          if (n.localName === 'link') n.addEventListener('load', () => active && processAllSheets(false), { once: true });
        } else {
          processTree(n);
          if (n.querySelector?.('style,link[rel~=stylesheet]')) sheets = true;
        }
      }
      if (r.target.localName === 'style') sheets = true;
    }
    if (sheets) processAllSheets(false);
  });

  function poll() {
    if (!active) return;
    if (document.visibilityState === 'visible') processAllSheets(false);
    pollTimer = setTimeout(poll, 250);
  }

  function refreshAll() {
    if (active) processAllSheets(true);
  }

  // ---------- Public API ----------
  function setLook(look) {
    const next = K.params(look);
    if (JSON.stringify(next) !== JSON.stringify(P)) {
      P = next;
      cache = new Map();
      generation++;
    }
  }

  function enable(look) {
    setLook(look);
    if (!baseEl) baseEl = makeStyle('base');
    baseEl.textContent = baseCss();
    head().prepend(baseEl);
    if (!active) {
      active = true;
      // Paint dark immediately while the page's own stylesheets load.
      if (document.readyState === 'loading') {
        fallbackEl = makeStyle('fallback');
        fallbackEl.textContent = FALLBACK();
        document.documentElement.append(fallbackEl);
        const started = Date.now();
        const settle = () => {
          if (!fallbackEl) return;
          processAllSheets(false);
          const links = document.querySelectorAll('link[rel~=stylesheet]:not([disabled])');
          const waiting = Array.from(links).some((l) => !l.sheet || (countOf(l.sheet) === -1 && remote.get(l.sheet.href) === null));
          if (waiting && Date.now() - started < 2500) return setTimeout(settle, 50);
          requestAnimationFrame(() => {
            fallbackEl?.remove();
            fallbackEl = null;
          });
        };
        document.addEventListener('DOMContentLoaded', settle, { once: true });
      }
      mo.observe(document, {
        childList: true, subtree: true,
        attributes: true, attributeFilter: ['style', 'fill', 'stroke', 'bgcolor', 'color'],
      });
      processAllSheets(true);
      processTree(document.documentElement);
      poll();
    } else {
      processAllSheets(true);
      processTree(document.documentElement);
    }
  }

  function disable() {
    if (!active) return;
    active = false;
    clearTimeout(pollTimer);
    mo.disconnect();
    baseEl?.remove();
    fallbackEl?.remove();
    fallbackEl = null;
    for (const rec of tracked.values()) rec.el.remove();
    tracked.clear();
    if (adopted && document.adoptedStyleSheets) {
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== adopted);
    }
    for (const el of document.querySelectorAll('[data-dusk-i],[data-dusk-a]')) {
      el.removeAttribute('data-dusk-i');
      el.removeAttribute('data-dusk-a');
    }
  }

  // Run fn while the page shows its original colors (used to detect dark sites).
  function withOriginal(fn) {
    if (!active) return fn();
    const els = [baseEl, fallbackEl, ...Array.from(tracked.values(), (r) => r.el)].filter(Boolean);
    els.forEach((e) => e.sheet && (e.sheet.disabled = true));
    if (adopted) adopted.disabled = true;
    try {
      return fn();
    } finally {
      els.forEach((e) => e.sheet && (e.sheet.disabled = false));
      if (adopted) adopted.disabled = false;
    }
  }

  function cleanupOrphans() {
    document.querySelectorAll(`[${OUR}]`).forEach((e) => e.remove());
  }

  globalThis.DuskRecolor = {
    enable,
    disable,
    withOriginal,
    cleanupOrphans,
    isActive: () => active,
    setFetcher: (fn) => (fetchCss = fn),
    _transformValue: transformValue,
  };
})();
