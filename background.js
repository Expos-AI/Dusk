importScripts('core.js');
const C = globalThis.DuskCore;

const ICON = (kind) => ({
  16: `icons/${kind}-16.png`,
  32: `icons/${kind}-32.png`,
  48: `icons/${kind}-48.png`,
});

function setIcon(tabId, active) {
  chrome.action.setIcon({ tabId, path: ICON(active ? 'on' : 'off') }).catch(() => {});
}

// Cross-origin stylesheets can't be read by the page, so the recolor engine
// asks for their text here.
const cssCache = new Map();
async function fetchCss(url) {
  if (!/^https?:/i.test(url)) return '';
  if (cssCache.has(url)) return cssCache.get(url);
  const job = fetch(url, { credentials: 'omit' })
    .then((r) => (r.ok && /css|text\/plain|octet/i.test(r.headers.get('content-type') || 'text/css') ? r.text() : ''))
    .then((t) => (t.length > 4e6 ? '' : t))
    .catch(() => '');
  cssCache.set(url, job);
  if (cssCache.size > 300) cssCache.delete(cssCache.keys().next().value);
  return job;
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg?.type === 'dusk:state' && sender.tab?.id != null && sender.frameId === 0) {
    setIcon(sender.tab.id, msg.active);
  } else if (msg?.type === 'dusk:fetch' && typeof msg.url === 'string') {
    fetchCss(msg.url).then((text) => reply({ text }));
    return true;
  }
});

chrome.runtime.onConnect.addListener(() => {});

// Pages without the content script (browser pages, the web store) show the idle icon.
chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  if (info.status === 'loading' && tab.url && !C.hostKey(tab.url)) setIcon(tabId, false);
});

// Make Dusk work in tabs that were already open when it was installed or updated.
chrome.runtime.onInstalled.addListener(async () => {
  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    if (!tab.id || !tab.url || !C.hostKey(tab.url) || tab.discarded) continue;
    chrome.scripting
      .executeScript({ target: { tabId: tab.id }, files: ['core.js', 'colors.js', 'recolor.js', 'content.js'] })
      .catch(() => {});
  }
});

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function currentState(tab) {
  try {
    return await chrome.tabs.sendMessage(tab.id, { type: 'dusk:get' }, { frameId: 0 });
  } catch {
    return null;
  }
}

function toast(tab, text) {
  chrome.tabs.sendMessage(tab.id, { type: 'dusk:toast', text }, { frameId: 0 }).catch(() => {});
}

chrome.commands.onCommand.addListener(async (command) => {
  const tab = await activeTab();
  if (command === 'toggle-global') {
    const { settings } = await C.load();
    const enabled = !settings.enabled;
    await C.setSettings({ enabled });
    if (tab) toast(tab, enabled ? 'Dusk is on' : 'Dusk is off everywhere');
    return;
  }
  if (command === 'toggle-site' && tab?.url) {
    const host = C.hostKey(tab.url);
    if (!host) return;
    const st = await currentState(tab);
    const { settings } = await C.load();
    if (!settings.enabled) {
      await C.setSettings({ enabled: true });
      await C.setSite(host, { state: 'on' });
      toast(tab, `Dark on ${host}`);
      return;
    }
    const goingDark = !(st?.active);
    await C.setSite(host, { state: goingDark ? 'on' : 'off' });
    toast(tab, goingDark ? `Dark on ${host}` : `Light on ${host}`);
  }
});
