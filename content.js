// Dusk content script: picks an engine (Recolor or Invert), detects sites that
// are already dark, and shows a small toast for keyboard toggles.
(() => {
  if (globalThis.__duskRunning) return;
  globalThis.__duskRunning = true;
  const C = globalThis.DuskCore;
  const R = globalThis.DuskRecolor;
  const isTop = window === window.top;

  // Frames follow the setting of the page they are embedded in.
  let host = null;
  if (isTop) host = C.hostKey(location.href);
  else {
    const anc = location.ancestorOrigins;
    host = anc && anc.length ? C.hostKey(anc[anc.length - 1]) : null;
  }
  if (!host) return;

  const root = document.documentElement;
  if (!root || !(root instanceof HTMLElement)) return; // XML, SVG documents etc.

  // A fresh injection (after install/update) takes over from any orphaned copy.
  document.querySelectorAll('style[data-dusk-style]').forEach((s) => s.remove());
  R.cleanupOrphans();

  const alive = () => {
    try {
      return !!chrome.runtime?.id;
    } catch {
      return false;
    }
  };

  R.setFetcher((url) =>
    alive()
      ? chrome.runtime.sendMessage({ type: 'dusk:fetch', url }).then((r) => r?.text || '').catch(() => '')
      : Promise.resolve('')
  );

  let state = null;
  let current = { active: false, reason: 'loading', engine: 'recolor' };
  let detectedDark = false;
  const mq = matchMedia('(prefers-color-scheme: dark)');
  const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ================= Invert engine =================
  const MEDIA = [
    'img:not([src*=".svg" i]):not([src^="data:image/svg" i])',
    'video', 'canvas', 'iframe', 'embed', 'object', 'image',
    '[data-dusk-bg]', '[data-dusk-keep]',
  ].join(',');
  const UNINVERT = 'invert(1) hue-rotate(180deg)';
  const filterStyle = document.createElement('style');
  filterStyle.setAttribute('data-dusk-style', '');

  function filterCss(look) {
    const b = (look.brightness / 100).toFixed(2);
    const c = (look.contrast / 100).toFixed(2);
    const s = (look.sepia / 100).toFixed(2);
    return `
html[data-dusk] {
  filter: invert(1) hue-rotate(180deg) brightness(${b}) contrast(${c}) sepia(${s}) !important;
  background-color: #fff !important;
}
html[data-dusk] :is(${MEDIA}):not(:is(${MEDIA}) *) { filter: ${UNINVERT} !important; }
html[data-dusk] :is(:fullscreen, :fullscreen *):is(video, canvas, iframe, img) { filter: none !important; }
html[data-dusk-anim] {
  filter: invert(0) hue-rotate(0deg) brightness(1) contrast(1) sepia(0);
  transition: filter 280ms ease !important;
}
html[data-dusk-anim] :is(${MEDIA}):not(:is(${MEDIA}) *) {
  filter: invert(0) hue-rotate(0deg);
  transition: filter 280ms ease !important;
}`;
  }

  function filterOn(look, animate) {
    filterStyle.textContent = filterCss(look);
    if (!filterStyle.isConnected) (document.head || root).appendChild(filterStyle);
    if (animate && !root.hasAttribute('data-dusk')) animateRoot();
    root.setAttribute('data-dusk', '');
    startScanner();
  }
  function filterOff(animate) {
    if (animate && root.hasAttribute('data-dusk')) animateRoot();
    root.removeAttribute('data-dusk');
  }
  function animateRoot() {
    if (reduceMotion()) return;
    root.setAttribute('data-dusk-anim', '');
    clearTimeout(animateRoot.t);
    animateRoot.t = setTimeout(() => root.removeAttribute('data-dusk-anim'), 340);
  }

  // Large photos in CSS backgrounds keep their colors; so do areas that were
  // already dark (sidebars, headers), which would otherwise turn light.
  let scanning = false;
  const queue = [];
  const idle = window.requestIdleCallback || ((fn) => setTimeout(() => fn({ timeRemaining: () => 8 }), 16));

  function checkElement(el) {
    if (el === root || el === document.body) return;
    const cs = getComputedStyle(el);
    const area = el.offsetWidth * el.offsetHeight;
    const bi = cs.backgroundImage;
    if (!el.hasAttribute('data-dusk-bg') && bi && bi !== 'none' && bi.includes('url(') && !/\.svg|image\/svg/i.test(bi) && area >= 96 * 96) {
      el.setAttribute('data-dusk-bg', '');
      return;
    }
    if (!el.hasAttribute('data-dusk-keep') && area >= 140 * 140) {
      const c = parseColor(cs.backgroundColor);
      if (c && c.a > 0.9 && luminance(c) < 0.06) el.setAttribute('data-dusk-keep', '');
    }
  }
  function pump(deadline) {
    let n = 0;
    while (queue.length && (deadline.timeRemaining() > 2 || n < 50)) {
      const el = queue.shift();
      if (el.isConnected && current.engine === 'filter') checkElement(el);
      n++;
    }
    if (queue.length) idle(pump);
    else scanning = false;
  }
  function enqueue(rootEl) {
    if (!(rootEl instanceof Element)) return;
    queue.push(rootEl);
    const all = rootEl.getElementsByTagName('*');
    const max = Math.min(all.length, 6000);
    for (let i = 0; i < max; i++) queue.push(all[i]);
    if (!scanning) {
      scanning = true;
      idle(pump);
    }
  }
  let scannerStarted = false;
  const adds = new MutationObserver((records) => {
    if (!current.active || current.engine !== 'filter') return;
    for (const r of records) for (const n of r.addedNodes) enqueue(n);
  });
  function startScanner() {
    const go = () => {
      if (!document.body) return;
      enqueue(document.body);
      if (!scannerStarted) {
        scannerStarted = true;
        adds.observe(document.body, { childList: true, subtree: true });
      }
    };
    if (document.body) go();
    else document.addEventListener('DOMContentLoaded', go, { once: true });
  }

  // ================= Applying =================
  function apply(next, animate) {
    const prev = current;
    current = next;
    const wantFilter = next.active && next.engine === 'filter';
    const wantRecolor = next.active && next.engine === 'recolor';

    // In frames, Invert is handled by the parent page (it re-inverts iframes).
    if (wantFilter && isTop) filterOn(next.look, animate && prev.engine === 'filter');
    else filterOff(animate && prev.engine === 'filter');

    const recolor = () => {
      if (wantRecolor) R.enable(next.look);
      else if (R.isActive()) R.disable();
    };
    const switching = wantRecolor !== R.isActive();
    if (animate && switching && isTop) crossfade(recolor);
    else recolor();
    report();
  }

  // Smooth an on/off switch with a short fade of the whole page.
  function crossfade(change) {
    if (reduceMotion() || !document.body || !document.startViewTransition || document.visibilityState !== 'visible') return change();
    try {
      document.startViewTransition(change);
    } catch {
      change();
    }
  }

  function report() {
    if (!isTop || !alive()) return;
    chrome.runtime.sendMessage({ type: 'dusk:state', active: current.active }).catch(() => {});
  }

  function recompute(animate) {
    if (!state) return;
    const next = C.resolve(state, host, mq.matches);
    if (
      current.active === next.active && current.engine === next.engine && current.reason === next.reason &&
      JSON.stringify(current.look) === JSON.stringify(next.look)
    ) return;
    clearTimeout(recompute.t);
    const onlyLook = current.active === next.active && current.engine === next.engine && current.reason === next.reason;
    // Slider drags restyle a recolored page at most ~10 times a second.
    if (onlyLook && next.engine === 'recolor') recompute.t = setTimeout(() => apply(next, false), 90);
    else apply(next, animate);
  }

  // ================= Already-dark detection =================
  function parseColor(str) {
    const m = str && str.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const p = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat);
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  }
  function luminance({ r, g, b }) {
    const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  }
  function backgroundAt(x, y) {
    let el = document.elementFromPoint(x, y);
    while (el) {
      const c = parseColor(getComputedStyle(el).backgroundColor);
      if (c && c.a > 0.5) return c;
      el = el.parentElement;
    }
    return { r: 255, g: 255, b: 255, a: 1 };
  }
  function looksDark() {
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta && /^\s*dark\s*$/i.test(meta.content)) return true;
    const w = innerWidth;
    const h = innerHeight;
    if (!w || !h || !document.body) return null;
    const pts = [[0.5, 0.5], [0.3, 0.3], [0.7, 0.3], [0.3, 0.75], [0.7, 0.75], [0.5, 0.15], [0.5, 0.9]];
    let dark = 0;
    for (const [px, py] of pts) if (luminance(backgroundAt(w * px, h * py)) < 0.2) dark++;
    return dark >= 4;
  }

  async function detect() {
    if (!isTop || !alive() || !state) return;
    const result = R.withOriginal(looksDark);
    if (result === null || result === detectedDark) return;
    detectedDark = result;
    const { detected = {} } = await chrome.storage.local.get('detected');
    if (result) detected[host] = 1;
    else delete detected[host];
    await chrome.storage.local.set({ detected });
  }
  function scheduleDetection() {
    if (!isTop) return;
    const run = () => setTimeout(detect, 0);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run, { once: true });
    else run();
    const later = () => setTimeout(detect, 900);
    if (document.readyState === 'complete') later();
    else addEventListener('load', later, { once: true });
  }

  // ================= Toast =================
  let toastHost = null;
  function toast(text) {
    if (!document.body) return;
    if (!toastHost) {
      toastHost = document.createElement('dusk-toast');
      const sh = toastHost.attachShadow({ mode: 'closed' });
      sh.innerHTML = `<style>
        :host { all: initial; position: fixed; z-index: 2147483647; left: 50%; bottom: 28px; transform: translateX(-50%); pointer-events: none; }
        div { font: 500 13px/1.3 system-ui, -apple-system, "Segoe UI", sans-serif; color: #EDEAF7; background: #24223D;
              border: 1px solid #3C3961; padding: 10px 16px; border-radius: 999px; box-shadow: 0 10px 30px rgba(10, 8, 30, .45);
              opacity: 0; transform: translateY(8px); transition: opacity .18s ease, transform .18s ease; white-space: nowrap; }
        div.show { opacity: 1; transform: none; }
        @media (prefers-reduced-motion: reduce) { div { transition: none; } }
      </style><div></div>`;
      toastHost._box = sh.querySelector('div');
    }
    if (!toastHost.isConnected) document.body.appendChild(toastHost);
    const inverted = current.active && current.engine === 'filter';
    toastHost.style.setProperty('filter', inverted ? UNINVERT : 'none', 'important');
    const box = toastHost._box;
    box.textContent = text;
    requestAnimationFrame(() => box.classList.add('show'));
    clearTimeout(toast.t);
    toast.t = setTimeout(() => box.classList.remove('show'), 1600);
  }

  // ================= Wiring =================
  function teardown() {
    adds.disconnect();
    filterOff(false);
    filterStyle.remove();
    R.disable();
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (!alive()) return teardown();
    if (area !== 'local' || !state) return;
    if (changes.settings) state.settings = C.mergeSettings(changes.settings.newValue);
    if (changes.sites) state.sites = changes.sites.newValue || {};
    if (changes.detected) state.detected = changes.detected.newValue || {};
    recompute(true);
  });

  if (isTop) {
    chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
      if (msg?.type === 'dusk:get') {
        reply({ host, active: current.active, reason: current.reason, engine: current.engine, detectedDark });
      } else if (msg?.type === 'dusk:toast') {
        toast(msg.text);
      }
    });
  }

  // When the extension is reloaded or removed, this copy cleans up after itself.
  (function watchExtension() {
    try {
      chrome.runtime.connect({ name: 'dusk' }).onDisconnect.addListener(() => {
        if (alive()) setTimeout(watchExtension, 1000);
        else teardown();
      });
    } catch {
      teardown();
    }
  })();

  mq.addEventListener('change', () => recompute(true));
  setInterval(() => {
    if (state && state.settings.schedule.mode === 'hours') recompute(true);
  }, 30000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') report();
  });

  C.load().then((s) => {
    state = s;
    detectedDark = !!s.detected[host];
    recompute(false);
    scheduleDetection();
  });
})();
