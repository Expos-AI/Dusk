# Dusk

A dark mode for every website that doesn't have one.

Dusk rewrites a page's own colors instead of just inverting it: backgrounds turn dark, text turns light, areas that were already dark (sidebars, headers) stay dark, and photos and videos keep their real colors.

<p>
  <img src="docs/recolor.png" alt="A light admin dashboard shown in dark mode by Dusk, with its navy sidebar kept dark" width="640">
  <img src="docs/popup.png" alt="The Dusk popup" width="220">
</p>

## Install

Dusk isn't on the Chrome Web Store yet. To install it in Chrome, Edge, Brave or Arc:

1. Download this repository (**Code → Download ZIP**) and unzip it somewhere you'll keep it.
2. Open `chrome://extensions` (or `edge://extensions`).
3. Turn on **Developer mode**.
4. Click **Load unpacked** and choose the unzipped folder (the one containing `manifest.json`).
5. Pin Dusk to the toolbar.

To update, replace the folder with a newer download and click the reload arrow on Dusk's card. Your settings are kept.

## Using it

- **Click the sky card** in the popup to switch the current site between dark and light.
- **Alt+Shift+D** toggles the current site, **Alt+Shift+A** turns Dusk on or off everywhere, and **Alt+Shift+S** opens the popup. Change them at `chrome://extensions/shortcuts`.
- **Look**: Slate (cool blue-gray), Ink (near black) or Ember (warm), or fine-tune brightness, contrast and warmth. Choose *This site* to give one site its own look.
- **Method on this site**: *Recolor* (the default) rewrites the site's colors. If a site looks broken, switch it to *Invert*, which flips the whole page and works everywhere.
- **When**: always, only when your system is in dark mode, or between set hours.
- **Leave already-dark sites alone**: Dusk checks each page's colors and skips sites that are already dark.

To darken local files, turn on *Allow access to file URLs* on Dusk's card in `chrome://extensions`.

## Privacy

Dusk collects nothing and sends nothing anywhere. Settings stay in your browser's extension storage. The only network requests it makes are to re-download a page's own stylesheets when the browser won't let it read them directly, so it can recolor them.

## How it works

- `recolor.js` reads every stylesheet (fetching cross-origin ones through the background worker), and writes a companion stylesheet after each one that repeats its selectors with transformed colors. CSS variables, inline styles and SVG `fill`/`stroke` attributes are handled too.
- `colors.js` holds the color math: light backgrounds map into a dark range, dark text into a light range, vivid accents stay recognizable, and already-dark colors are left dark.
- `content.js` picks the method per site, detects pages that are already dark, and falls back to a CSS invert filter in Invert mode.

## Known limits

- Content inside shadow DOM (some web-component sites) isn't recolored yet. Use Invert for those.
- Dark icons drawn as images on a transparent background can be hard to see.
- Very large stylesheets (tens of thousands of rules) can delay the first paint by a fraction of a second.

## License

MIT. The bundled Bricolage Grotesque font is under the SIL Open Font License 1.1 (`fonts/OFL.txt`).
