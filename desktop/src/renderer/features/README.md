# Feature modules

Each feature is a plain object exported from a file in this folder and listed in one `group-*.js` file:

```js
export default {
  id: 'base64-tools',            // the feature id from the feature catalogue
  title: 'Base64',               // shown on its card and in the command palette
  icon: 'M4 6h16M4 12h16',       // SVG path data (24x24, stroked)
  category: 'tools',             // tools | personal | safety | system
  description: 'One line.',
  // Optional. Runs once at start-up (for app-wide behaviour such as languages or locks).
  async init(ctx) {},
  // Optional. Renders the feature's own page inside the Tools tab.
  async render(host, ctx) {},
  // Optional. Renders a section inside Settings > Extras.
  async settings(host, ctx) {},
  // Optional. Commands for the Ctrl+Shift+F palette: [label, shortcut, fn].
  commands(ctx) { return []; },
};
```

`ctx` gives you:

- `api`: the app bridge
- `notify(kind, title, body)`
- `esc(text)`: HTML escaping
- `store`: per-feature local storage with `get(key, fallback)` and `set(key, value)`
- `call(action, ...args)`: runs `action` in this feature's main-process handlers (desktop only)
- `switchView(name)`
- `onEvent(fn)`: engine events
- `t(text)`: translation, so wording follows the language mode
- `confirmTwice(button)`: the two-key confirmation

Main-process handlers live in `src/main/features/group-*.mjs` as `{ [featureId]: { [action]: async (args, ctx) => result } }`, where `ctx = { app, shell, dialog, dataDir, settings, send }`.
