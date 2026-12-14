// Renders public/og.png (1200x630 social preview) from an SVG. Run once: node scripts/make_og.mjs
import sharp from 'sharp';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cx = 975, cy = 470, r = 185;
const arc = `M${cx - r},${cy} A${r},${r} 0 0 1 ${cx + r},${cy}`;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#f4f2ec"/>
  <path d="${arc}" fill="none" stroke="#111418" stroke-opacity="0.12" stroke-width="28" stroke-linecap="round"/>
  <path d="${arc}" fill="none" stroke="#ff5b1f" stroke-width="28" stroke-linecap="round" stroke-dasharray="${(Math.PI * r).toFixed(1)}" stroke-dashoffset="${(Math.PI * r * 0.38).toFixed(1)}"/>
  <line x1="${cx}" y1="${cy}" x2="${cx + 120}" y2="${cy - 120}" stroke="#111418" stroke-width="12" stroke-linecap="round"/>
  <circle cx="${cx}" cy="${cy}" r="22" fill="#111418"/>
  <circle cx="${cx}" cy="${cy}" r="8" fill="#ff5b1f"/>
  <text x="80" y="150" font-family="Segoe UI, Helvetica, Arial, sans-serif" font-size="44" font-weight="600" fill="#111418">Gauge</text>
  <text x="80" y="300" font-family="Segoe UI, Helvetica, Arial, sans-serif" font-size="76" font-weight="600" fill="#111418" letter-spacing="-2">What will your</text>
  <text x="80" y="386" font-family="Segoe UI, Helvetica, Arial, sans-serif" font-size="76" font-weight="600" fill="#111418" letter-spacing="-2">AI bill be?</text>
  <text x="80" y="470" font-family="Segoe UI, Helvetica, Arial, sans-serif" font-size="28" fill="#111418" fill-opacity="0.62">Live prices and cost calculators for 360+ AI models</text>
</svg>`;
await sharp(Buffer.from(svg)).png().toFile(path.join(root, 'public', 'og.png'));
console.log('wrote public/og.png');
