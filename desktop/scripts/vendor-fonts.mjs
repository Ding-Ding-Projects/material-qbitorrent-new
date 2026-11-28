// Copies the font files the interface uses from @fontsource into src/renderer/fonts.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'src/renderer/fonts');
const wanted = [
  ['inter', ['400', '500', '600']],
  ['space-grotesk', ['500', '700']],
  ['jetbrains-mono', ['500']],
];
fs.mkdirSync(out, { recursive: true });
for (const [family, weights] of wanted) {
  for (const w of weights) {
    const file = `${family}-latin-${w}-normal.woff2`;
    const src = path.join(root, 'node_modules/@fontsource', family, 'files', file);
    if (!fs.existsSync(src)) throw new Error(`Missing font ${src}. Run npm install first.`);
    fs.copyFileSync(src, path.join(out, file));
    console.log('font', file);
  }
}
