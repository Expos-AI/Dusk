<p align="center">
  <img src="docs/hero.png" alt="Dusk: dark mode for every website that doesn't have one. A dashboard split in half, light on the left and dark on the right." width="100%">
</p>

<p align="center">
  <a href="https://github.com/Expos-AI/Dusk/archive/refs/heads/main.zip"><img src="docs/download.png" alt="Download Dusk for Chrome, Edge and Brave" height="58"></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Manifest-V3-CDBDFF?style=flat-square&labelColor=1E1840" alt="Manifest V3">
  <img src="https://img.shields.io/badge/tracking-none-CDBDFF?style=flat-square&labelColor=1E1840" alt="No tracking">
  <img src="https://img.shields.io/badge/license-MIT-CDBDFF?style=flat-square&labelColor=1E1840" alt="MIT license">
</p>

<p align="center">
  <a href="#install-in-a-minute"><b>Install</b></a>&nbsp;&nbsp;&nbsp;
  <a href="#not-another-invert-filter"><b>Why Dusk</b></a>&nbsp;&nbsp;&nbsp;
  <a href="#everything-it-does"><b>Features</b></a>&nbsp;&nbsp;&nbsp;
  <a href="#privacy"><b>Privacy</b></a>
</p>

<br>

## One click, and the page goes dark

<p align="center">
  <img src="docs/demo.gif" alt="Clicking the sky in the Dusk popup: the sun sets, the moon rises, and the dashboard behind it turns dark" width="100%">
</p>

Click the sky in the popup and the sun sets on the site you're on. Or skip the popup and press <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>D</kbd>. No reload needed, and Dusk remembers your choice for that site.

## Not another invert filter

Most dark-mode extensions flip every color on the page. That's fast, but it turns navy sidebars pale blue, shifts the colors in photos and leaves everything a flat, muddy gray.

Dusk reads the page's own styles and rewrites its colors:

- **Backgrounds go dark and text goes light**, while each color keeps its hue. Links stay blue and red badges stay red.
- **Parts that were already dark stay dark.** That navy sidebar keeps its navy.
- **Photos, videos and charts keep their real colors.** Gridlines fade, they don't glare.

<p align="center">
  <img src="docs/compare-dashboard.png" alt="A dashboard before and after Dusk, split down the middle" width="100%">
</p>

<p align="center">
  <img src="docs/compare-docs.png" alt="A documentation page before and after Dusk" width="49%">
  <img src="docs/compare-article.png" alt="A magazine article before and after Dusk" width="49%">
</p>

If a site ever looks off, switch it to **Invert** with one click. Even Invert is smarter than usual: it leaves dark sidebars and photos alone.

## Everything it does

<img src="docs/popup.png" alt="The Dusk popup" width="300" align="right">

**Per-site control.** Dark here, light there. Every site remembers its own setting, and *Use defaults* puts it back.

**Leaves dark sites alone.** Dusk checks each page's colors first and skips sites that are already dark, so they never get flipped to light.

**Three looks, tuned live.** *Slate* is a cool blue-gray, *Ink* is near black and *Ember* is warm and easy on tired eyes. Brightness, contrast and warmth update the page as you drag. Set a look for every site, or give one site its own.

**On your schedule.** Always, only when your system is in dark mode, or between set hours (say, 7 pm to 7 am).

**Keyboard friendly.** Every shortcut can be changed at `chrome://extensions/shortcuts`.

**Works in the tabs you already have open.** No reloads after installing.

**Honest toolbar icon.** The moon lights up when the current tab is dark.

<br clear="right">

| Shortcut | What it does |
| --- | --- |
| <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>D</kbd> | Turn dark mode on or off for the current site |
| <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>A</kbd> | Turn Dusk on or off everywhere |
| <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>S</kbd> | Open the popup |

## Install in a minute

Dusk works in Chrome, Edge, Brave, Arc and other Chromium browsers.

1. **[Download Dusk](https://github.com/Expos-AI/Dusk/archive/refs/heads/main.zip)** and unzip it somewhere you'll keep it.
2. Open `chrome://extensions` (or `edge://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and choose the unzipped folder (the one with `manifest.json` in it).
4. Pin Dusk to your toolbar and click the moon.

**Updating:** download again, replace the folder, and click the reload arrow on Dusk's card. Your settings are kept.

**Local files:** to darken `file://` pages, turn on *Allow access to file URLs* on Dusk's card.

## Privacy

Dusk collects nothing and sends nothing anywhere. There are no accounts, no analytics and no remote code. Your settings stay in your browser's extension storage.

The only network requests Dusk makes are for a page's own stylesheets, when the browser won't let it read them directly, so it can recolor them. Those requests go to the same servers the page already loaded them from.

## Questions

<details>
<summary><b>How is this different from Dark Reader?</b></summary>
<br>
Dark Reader is the long-standing, full-featured option, and it handles more unusual sites. Dusk is smaller and more opinionated: one popup, a few good-looking presets, per-site choices that stick, and a recolor engine built to keep a page's own character (dark areas stay dark, colors keep their hue). If you want lots of knobs, Dark Reader is great. If you want something that looks good out of the box, try Dusk.
</details>

<details>
<summary><b>A site looks wrong. What do I do?</b></summary>
<br>
Open the popup and set <b>Method on this site</b> to <b>Invert</b>. Then <a href="https://github.com/Expos-AI/Dusk/issues/new">open an issue</a> with the site's address and a screenshot so Recolor can be fixed for it.
</details>

<details>
<summary><b>Why isn't it on the Chrome Web Store?</b></summary>
<br>
Not yet. Loading it unpacked takes about a minute and lets you see exactly what you're running.
</details>

<details>
<summary><b>How does Recolor work?</b></summary>
<br>

- `recolor.js` reads every stylesheet on the page (fetching cross-origin ones through the background worker) and writes a companion stylesheet right after each one. The companion repeats the original selectors with transformed colors, so the page's cascade, media queries and layers keep working. CSS variables, inline styles and SVG `fill`/`stroke` attributes are covered too.
- `colors.js` holds the color math. Light backgrounds map into a dark range, dark text into a light range, vivid accents stay recognizable, and colors that are already dark stay dark.
- `content.js` picks the method for each site, detects pages that are already dark, and falls back to a CSS filter in Invert mode.
- Rules are cached, so pages that add styles as you use them (most modern web apps) only pay for what's new.
</details>

## Known limits

- Content inside shadow DOM (some web-component sites) isn't recolored yet. Invert handles those.
- Dark icons drawn as images on a transparent background can be hard to see.
- Pages with enormous stylesheets (tens of thousands of rules) can take a fraction of a second longer to load the first time.

## Contributing

Found a site Dusk gets wrong? [Open an issue](https://github.com/Expos-AI/Dusk/issues/new) with the address and a screenshot. Pull requests are welcome.

## License

[MIT](LICENSE). The bundled Bricolage Grotesque font is under the SIL Open Font License 1.1 ([`fonts/OFL.txt`](fonts/OFL.txt)).
