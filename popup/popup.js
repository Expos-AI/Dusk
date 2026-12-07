const C = globalThis.DuskCore;
const $ = (id) => document.getElementById(id);
const systemDark = () => matchMedia('(prefers-color-scheme: dark)').matches;

let tab = null;
let host = null;
let state = null;
let live = null; // what the page itself reports
let scriptMissing = false;
let scope = 'all';
let dragging = false;

const SLIDERS = ['brightness', 'contrast', 'sepia'];
const FORMAT = {
  brightness: (v) => `${v}%`,
  contrast: (v) => `${v}%`,
  sepia: (v) => `${v}%`,
};

// ---------- Talking to the page ----------
async function askPage() {
  if (!tab?.id || !host) return null;
  try {
    return await chrome.tabs.sendMessage(tab.id, { type: 'dusk:get' }, { frameId: 0 });
  } catch {
    return null;
  }
}

async function connect() {
  live = await askPage();
  if (live || !host) return;
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['core.js', 'colors.js', 'recolor.js', 'content.js'] });
    await new Promise((r) => setTimeout(r, 60));
    live = await askPage();
  } catch {
    /* no access to this page */
  }
  scriptMissing = !live;
}

// ---------- Derived state ----------
function resolved() {
  if (!host) return null;
  const r = C.resolve(state, host, systemDark());
  // The page knows best (e.g. it may have just detected a dark design).
  if (live && live.reason !== 'loading' && !scriptMissing) {
    return { ...r, active: live.active, reason: live.reason };
  }
  return r;
}

function defaultFor(h) {
  const sites = { ...state.sites, [h]: { ...(state.sites[h] || {}), state: undefined } };
  delete sites[h].state;
  return C.resolve({ ...state, sites }, h, systemDark());
}

function currentLook() {
  if (scope === 'site' && host) return state.sites[host]?.look || state.settings.look;
  return state.settings.look;
}

// ---------- Rendering ----------
function render() {
  const s = state.settings;
  $('global').checked = s.enabled;

  const scene = $('scene');
  const status = $('status');
  status.textContent = '';

  if (!host) {
    scene.classList.add('unavailable');
    scene.disabled = true;
    scene.setAttribute('aria-checked', 'false');
    $('host').textContent = 'This page';
    $('sceneState').textContent = 'Not available';
    status.textContent = 'Browsers don’t let extensions change pages like this one.';
  } else {
    const r = resolved();
    scene.classList.remove('unavailable');
    scene.disabled = false;
    scene.setAttribute('aria-checked', String(r.active));
    scene.setAttribute('aria-label', `Dark mode on ${host}`);
    $('host').textContent = host;
    $('sceneState').textContent = r.active ? 'Dark' : 'Light';
    status.append(...statusFor(r));
  }

  // Scope
  document.querySelectorAll('.seg [data-scope]').forEach((b) => {
    b.setAttribute('aria-checked', String(b.dataset.scope === scope));
    if (b.dataset.scope === 'site') b.disabled = !host;
  });
  $('resetLook').hidden = !(scope === 'site' && host && state.sites[host]?.look);

  // Look
  const look = currentLook();
  if (!dragging) {
    for (const k of SLIDERS) {
      const el = $(k);
      el.value = look[k];
      paintSlider(el);
    }
  }
  document.querySelectorAll('.preset').forEach((p) => {
    p.setAttribute('aria-checked', String(sameLook(C.PRESETS[p.dataset.preset].look, look)));
  });

  // Method (per site)
  const engine = host && state.sites[host]?.engine === 'filter' ? 'filter' : 'recolor';
  paintSwatches(engine);
  $('methodRow').hidden = !host;
  document.querySelectorAll('[data-engine]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.engine === engine)));
  $('methodHint').textContent = 'Flips the whole page. Works everywhere, but colors shift.';
  $('methodHint').hidden = engine !== 'filter';

  // When
  $('schedule').value = s.schedule.mode;
  $('hours').hidden = s.schedule.mode !== 'hours';
  $('from').value = s.schedule.from;
  $('to').value = s.schedule.to;
  $('skipDark').checked = s.skipDark;
}

function textNode(t) {
  return document.createTextNode(t);
}
function linkButton(label, fn) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  b.addEventListener('click', fn);
  return b;
}

function statusFor(r) {
  const useDefaults = () => linkButton('Use defaults', () => C.setSite(host, { state: null }));
  if (scriptMissing) {
    if (host === 'Local files') return [textNode('Turn on “Allow access to file URLs” for Dusk to darken local files.')];
    return [textNode('Reload this page to let Dusk darken it.')];
  }
  switch (r.reason) {
    case 'global-off':
      return [textNode('Dusk is off on every site. '), linkButton('Turn on', () => C.setSettings({ enabled: true }))];
    case 'site-on':
      return [textNode('Always dark here. '), useDefaults()];
    case 'site-off':
      return [textNode('Always light here. '), useDefaults()];
    case 'native-dark':
      return [textNode('Already dark, so Dusk leaves it as it is.')];
    case 'schedule':
      return state.settings.schedule.mode === 'system'
        ? [textNode('Waiting for your system to switch to dark.')]
        : [textNode(`Waiting until ${formatTime(state.settings.schedule.from)}.`)];
    default:
      return [textNode('Following your settings for all sites.')];
  }
}

function formatTime(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date();
  d.setHours(h, m, 0, 0);
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function paintSlider(el) {
  const p = ((el.value - el.min) / (el.max - el.min)) * 100;
  el.style.setProperty('--p', `${p}%`);
  $(`${el.id}Out`).textContent = FORMAT[el.id](Number(el.value));
}

function buildPresets() {
  const wrap = $('presets');
  for (const [key, { label, look }] of Object.entries(C.PRESETS)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'preset';
    b.dataset.preset = key;
    b.setAttribute('role', 'radio');
    const sw = document.createElement('span');
    sw.className = 'swatch';
    sw.innerHTML = '<b></b><i></i><i></i><i></i>';
    b.append(sw, textNode(label));
    b.addEventListener('click', () => writeLook({ ...look }));
    wrap.append(b);
  }
}

// Each swatch is a tiny light page (with a navy sidebar) shown the way the
// current method would darken it.
function paintSwatches(engine) {
  const K = globalThis.DuskColors;
  document.querySelectorAll('.preset').forEach((b) => {
    const look = C.PRESETS[b.dataset.preset].look;
    const sw = b.querySelector('.swatch');
    const [side, l1, l2, l3] = sw.children;
    if (engine === 'filter') {
      sw.style.filter = `invert(1) hue-rotate(180deg) brightness(${look.brightness / 100}) contrast(${look.contrast / 100}) sepia(${look.sepia / 100})`;
      sw.style.background = '#FBFAF7';
      side.style.background = '#1F2A44';
      l1.style.background = l3.style.background = '#2A2A33';
      l2.style.background = '#1A73E8';
    } else {
      const p = K.params(look);
      const c = (kind, hex) => K.transform(kind, K.parse(hex), p);
      sw.style.filter = '';
      sw.style.background = c('bg', '#FFFFFF');
      side.style.background = c('bg', '#1F2A44');
      l1.style.background = l3.style.background = c('tx', '#2A2A33');
      l2.style.background = c('tx', '#1A73E8');
    }
  });
}

const sameLook = (a, b) => SLIDERS.every((k) => a[k] === b[k]) && (a.hue ?? null) === (b.hue ?? null);

// ---------- Writing ----------
function writeLook(look) {
  if (scope === 'site' && host) return C.setSite(host, { look });
  return C.setSettings({ look });
}

let pending = null;
function queueLook() {
  if (pending) return;
  pending = requestAnimationFrame(() => {
    pending = null;
    const look = { hue: currentLook().hue ?? null };
    for (const k of SLIDERS) look[k] = Number($(k).value);
    writeLook(look);
  });
}

function wire() {
  $('global').addEventListener('change', (e) => C.setSettings({ enabled: e.target.checked }));

  $('scene').addEventListener('click', async () => {
    if (!host) return;
    if (!state.settings.enabled) {
      await C.setSettings({ enabled: true });
      return;
    }
    const want = !resolved().active;
    $('scene').setAttribute('aria-checked', String(want)); // respond instantly
    $('sceneState').textContent = want ? 'Dark' : 'Light';
    const fallback = defaultFor(host);
    await C.setSite(host, { state: fallback.active === want ? null : want ? 'on' : 'off' });
  });

  document.querySelectorAll('.seg [data-scope]').forEach((b) =>
    b.addEventListener('click', () => {
      scope = b.dataset.scope;
      render();
    })
  );
  document.querySelectorAll('[data-engine]').forEach((b) =>
    b.addEventListener('click', () => C.setSite(host, { engine: b.dataset.engine === 'filter' ? 'filter' : null }))
  );
  $('resetLook').addEventListener('click', async () => {
    scope = 'all';
    await C.setSite(host, { look: null });
  });

  for (const k of SLIDERS) {
    const el = $(k);
    el.addEventListener('input', () => {
      dragging = true;
      paintSlider(el);
      queueLook();
    });
    el.addEventListener('change', () => {
      dragging = false;
      queueLook();
    });
  }

  $('schedule').addEventListener('change', (e) => C.setSettings({ schedule: { mode: e.target.value } }));
  $('from').addEventListener('change', (e) => e.target.value && C.setSettings({ schedule: { from: e.target.value } }));
  $('to').addEventListener('change', (e) => e.target.value && C.setSettings({ schedule: { to: e.target.value } }));
  $('skipDark').addEventListener('change', (e) => C.setSettings({ skipDark: e.target.checked }));

  $('shortcuts').addEventListener('click', () => chrome.tabs.create({ url: 'chrome://extensions/shortcuts' }));

  let refresh = null;
  chrome.storage.onChanged.addListener(async (changes, area) => {
    if (area !== 'local') return;
    state = await C.load();
    clearTimeout(refresh);
    // Let the page react, then ask it for the outcome.
    refresh = setTimeout(async () => {
      if (!scriptMissing) live = (await askPage()) || live;
      render();
    }, 40);
    live = null;
    render();
  });
}

async function renderShortcut() {
  const cmds = await chrome.commands.getAll();
  const t = cmds.find((c) => c.name === 'toggle-site');
  const el = $('shortcut');
  if (!t?.shortcut) {
    el.textContent = 'Set a key to toggle sites quickly.';
    return;
  }
  const keys = t.shortcut.match(/⌘|⌥|⇧|⌃|[^+⌘⌥⇧⌃]+/g) || [t.shortcut];
  keys.forEach((k) => {
    const kbd = document.createElement('kbd');
    kbd.textContent = k;
    el.append(kbd);
  });
  el.append(textNode(' toggles this site'));
}

(async function init() {
  // popup.html?tab=<id> lets the popup be opened as a full page for a specific tab.
  const forced = Number(new URLSearchParams(location.search).get('tab'));
  if (forced) tab = await chrome.tabs.get(forced).catch(() => null);
  else [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  host = tab?.url ? C.hostKey(tab.url) : null;
  state = await C.load();
  if (host && state.sites[host]?.look) scope = 'site';
  buildPresets();
  wire();
  render();
  renderShortcut();
  await connect();
  render();
})();
