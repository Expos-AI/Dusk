// Color math shared by the recolor engine and the popup previews.
// Every background ends up dark and every text color ends up light, so parts
// of a page that are already dark (sidebars, headers) stay dark.
(() => {
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  function params(look) {
    const b = (look.brightness ?? 100) / 100;
    const c = (look.contrast ?? 90) / 100;
    const w = (look.sepia ?? 0) / 100;
    const hasHue = typeof look.hue === 'number';
    return {
      bgL: clamp(0.12 * Math.pow(b, 1.6), 0.035, 0.24),
      txL: clamp(0.5 + 0.4 * c, 0.7, 0.98),
      tintH: w > 0 ? 34 : hasHue ? look.hue : 0,
      tintS: w > 0 ? 0.06 + w * 0.55 : hasHue ? 0.17 : 0,
    };
  }

  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const l = (max + min) / 2;
    if (max === min) return [0, 0, l];
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h;
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    return [h * 60, s, l];
  }

  function hslToRgb(h, s, l) {
    const k = (n) => (n + h / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return [f(0) * 255, f(8) * 255, f(4) * 255].map((v) => Math.round(clamp(v, 0, 255)));
  }

  function tint(h, s, amount, p) {
    if (!p.tintS || s >= 0.14) return [h, s];
    const k = 1 - s / 0.14; // grays take the full tint, colors keep their own
    return [p.tintH, s + (p.tintS * amount - s) * k];
  }

  // kind: 'bg' backgrounds and shadows, 'tx' text and icons, 'bd' borders
  function transform(kind, [r, g, b, a], p) {
    let [h, s, l] = rgbToHsl(r, g, b);
    let nl;
    let ns = s;
    if (kind === 'bg') {
      if (l > 0.5) {
        const t = (l - 0.5) / 0.5;
        nl = p.bgL + (1 - t) * 0.2;
        ns = s * (0.22 + 0.6 * (1 - t)); // pale tints become quiet, not muddy
      } else {
        nl = l * ((p.bgL + 0.2) / 0.5);
      }
      // Vivid accents (status dots, badges, buttons) stay recognizable.
      if (s > 0.45 && l < 0.75 && l > 0.25) {
        nl = Math.max(nl, l * 0.86);
        ns = Math.max(ns, s * 0.85);
      }
      [h, ns] = tint(h, ns, 1, p);
    } else if (kind === 'tx') {
      if (l < 0.5) nl = p.txL - (l / 0.5) * (p.txL - 0.56);
      else nl = 0.56 + ((l - 0.5) / 0.5) * (p.txL - 0.56);
      if (s > 0.2) nl = Math.max(nl, 0.6); // keep colored links readable
      [h, ns] = tint(h, ns, 0.45, p);
    } else {
      if (l > 0.5) nl = p.bgL + 0.09 + (1 - (l - 0.5) / 0.5) * 0.2;
      else nl = 0.3 + (0.5 - l) * 0.4;
      ns = s * 0.8;
      [h, ns] = tint(h, ns, 0.8, p);
    }
    const [R, G, B] = hslToRgb(h, clamp(ns, 0, 1), clamp(nl, 0, 1));
    return a >= 1 ? `rgb(${R}, ${G}, ${B})` : `rgba(${R}, ${G}, ${B}, ${+a.toFixed(3)})`;
  }

  // ---- Parsing (canvas normalizes every CSS color syntax for us) ----
  let ctx = null;
  const parseCache = new Map();
  const SKIP = new Set(['currentcolor', 'transparent', 'inherit', 'initial', 'unset', 'revert', 'none', 'auto', 'revert-layer']);

  function parse(token) {
    const key = token.toLowerCase();
    if (SKIP.has(key)) return null;
    if (parseCache.has(key)) return parseCache.get(key);
    if (!ctx) ctx = (typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(1, 1) : document.createElement('canvas')).getContext('2d');
    ctx.fillStyle = '#010203';
    ctx.fillStyle = token;
    const out = ctx.fillStyle;
    let res = null;
    if (out !== '#010203' || key === '#010203') {
      if (out[0] === '#') {
        res = [parseInt(out.slice(1, 3), 16), parseInt(out.slice(3, 5), 16), parseInt(out.slice(5, 7), 16), 1];
      } else {
        const m = out.match(/rgba?\(([^)]+)\)/);
        if (m) {
          const p = m[1].split(',').map(parseFloat);
          res = [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
        }
      }
    }
    if (res && res[3] === 0) res = null; // transparent stays transparent
    if (parseCache.size > 5000) parseCache.clear();
    parseCache.set(key, res);
    return res;
  }

  globalThis.DuskColors = { params, transform, parse, rgbToHsl };
})();
