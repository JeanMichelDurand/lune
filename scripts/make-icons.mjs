// Draws app/icons/*.png: the moon of the welcome screen on the page background.
// Usage: node scripts/make-icons.mjs, then `npm run update-sw`. Needs Playwright.
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'app', 'icons');
const MOON = 'M19.5 14.5A8 8 0 1 1 9.5 4.5a6.5 6.5 0 0 0 10 10z'; // ICONS.moon in app/js/ui/dom.js

// [file, size, corner radius of the background, width of the moon's 24-unit box], out of 512
const ICONS = [
  ['icon-192.png', 192, 112, 400],
  ['icon-512.png', 512, 112, 400],
  ['icon-maskable-512.png', 512, 0, 330], // inside the central circle that every mask keeps
];

const browser = await chromium.launch();
for (const [file, size, radius, box] of ICONS) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  const k = box / 24;
  const shift = (center) => 256 - center * k; // centres the drawing, which is off-centre in its box
  await page.setContent(`<style>body{margin:0}svg{display:block}</style>
    <svg width="${size}" height="${size}" viewBox="0 0 512 512">
      <rect width="512" height="512" rx="${radius}" fill="#F6F4F8"/>
      <path transform="translate(${shift(11.7)} ${shift(12.3)}) scale(${k})" d="${MOON}"
        fill="#FBE9F0" stroke="#B3245A" stroke-width="1.5" stroke-linejoin="round"/>
    </svg>`);
  await page.screenshot({ path: path.join(OUT, file), omitBackground: true });
  await page.close();
}
await browser.close();
