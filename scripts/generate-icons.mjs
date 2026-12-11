/**
 * Generate the PWA PNG icons from public/icon.svg.
 *
 *   npm run icons
 *
 * The source SVG has rounded, transparent corners; a full-bleed background
 * rect is injected first so the 512px icon is safe for Android's maskable
 * icon crop (which never shows the corners anyway) and for launchers that
 * only accept PNG.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Resvg } from '@resvg/resvg-js';

const root = path.resolve(import.meta.dirname, '..');
const svgPath = path.join(root, 'public', 'icon.svg');
const outDir = path.join(root, 'public', 'icons');

const svg = readFileSync(svgPath, 'utf8');
const withBg = svg.replace(/(<svg[^>]*>)/, '$1<rect width="512" height="512" fill="#05060f"/>');

mkdirSync(outDir, { recursive: true });

for (const size of [192, 512]) {
  const resvg = new Resvg(withBg, { fitTo: { mode: 'width', value: size } });
  const png = resvg.render().asPng();
  const out = path.join(outDir, `icon-${size}.png`);
  writeFileSync(out, png);
  console.log(`wrote ${path.relative(root, out)} (${size}x${size}, ${png.length} bytes)`);
}
