// Shared settings logic for the content script, service worker and popup.
(() => {
  const DEFAULTS = {
    enabled: true,
    look: { brightness: 100, contrast: 90, sepia: 0, hue: 222 },
    schedule: { mode: 'always', from: '19:00', to: '07:00' },
    skipDark: true,
  };

  // hue tints the grays (Recolor only); sepia doubles as "warmth".
  const PRESETS = {
    slate: { label: 'Slate', look: { brightness: 100, contrast: 90, sepia: 0, hue: 222 } },
    ink: { label: 'Ink', look: { brightness: 80, contrast: 100, sepia: 0, hue: null } },
    ember: { label: 'Ember', look: { brightness: 100, contrast: 88, sepia: 24, hue: null } },
  };

  const clone = (o) => JSON.parse(JSON.stringify(o));

  function mergeSettings(saved) {
    const s = clone(DEFAULTS);
    if (!saved || typeof saved !== 'object') return s;
    if (typeof saved.enabled === 'boolean') s.enabled = saved.enabled;
    if (typeof saved.skipDark === 'boolean') s.skipDark = saved.skipDark;
    if (saved.look) Object.assign(s.look, saved.look);
    if (saved.schedule) Object.assign(s.schedule, saved.schedule);
    return s;
  }

  function hostKey(url) {
    try {
      const u = new URL(url);
      if (u.protocol === 'file:') return 'Local files';
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
      if (u.hostname === 'chrome.google.com' || u.hostname === 'chromewebstore.google.com') return null;
      return u.hostname.replace(/^www\./, '');
    } catch {
      return null;
    }
  }

  async function load() {
    const d = await chrome.storage.local.get(['settings', 'sites', 'detected']);
    return {
      settings: mergeSettings(d.settings),
      sites: d.sites || {},
      detected: d.detected || {},
    };
  }

  const toMinutes = (hhmm) => {
    const [h, m] = String(hhmm || '0:0').split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  };

  function inSchedule(schedule, systemDark, now = new Date()) {
    if (schedule.mode === 'system') return systemDark;
    if (schedule.mode === 'hours') {
      const m = now.getHours() * 60 + now.getMinutes();
      const f = toMinutes(schedule.from);
      const t = toMinutes(schedule.to);
      if (f === t) return true;
      return f < t ? m >= f && m < t : m >= f || m < t;
    }
    return true;
  }

  // Decide whether a host should be dark right now, and why.
  function resolve(state, host, systemDark) {
    const { settings, sites, detected } = state;
    const site = sites[host] || {};
    const look = site.look || settings.look;
    const engine = site.engine === 'filter' ? 'filter' : 'recolor';
    const out = (active, reason) => ({ active, reason, look, engine, siteState: site.state || null, customLook: !!site.look });
    if (!settings.enabled) return out(false, 'global-off');
    if (site.state === 'off') return out(false, 'site-off');
    if (site.state === 'on') return out(true, 'site-on');
    if (!inSchedule(settings.schedule, systemDark)) return out(false, 'schedule');
    if (settings.skipDark && detected[host]) return out(false, 'native-dark');
    return out(true, 'default');
  }

  async function setSite(host, patch) {
    const { sites } = await chrome.storage.local.get('sites');
    const all = sites || {};
    const next = { ...(all[host] || {}), ...patch };
    for (const k of Object.keys(next)) if (next[k] == null) delete next[k];
    if (Object.keys(next).length) all[host] = next;
    else delete all[host];
    await chrome.storage.local.set({ sites: all });
  }

  async function setSettings(patch) {
    const { settings } = await chrome.storage.local.get('settings');
    const s = mergeSettings(settings);
    for (const [k, v] of Object.entries(patch)) {
      s[k] = v && typeof v === 'object' && !Array.isArray(v) ? { ...s[k], ...v } : v;
    }
    await chrome.storage.local.set({ settings: s });
  }

  globalThis.DuskCore = { DEFAULTS, PRESETS, hostKey, load, resolve, inSchedule, setSite, setSettings, mergeSettings };
})();
