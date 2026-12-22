// Checks the built site in dist/. Run after `npm run build`.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIST = path.join(ROOT, 'dist');
const SITE = (process.env.SITE_URL || 'https://gaugeai.pages.dev').replace(/\/+$/, '');

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    e.isDirectory() ? walk(p, out) : out.push(p);
  }
  return out;
}

const built = fs.existsSync(DIST);
const files = built ? walk(DIST) : [];
const html = files.filter((f) => f.endsWith('.html'));
const rel = (f) => '/' + path.relative(DIST, f).split(path.sep).join('/');
const read = (f) => fs.readFileSync(f, 'utf8');

function resolves(href) {
  const clean = decodeURIComponent(href.split('#')[0].split('?')[0]);
  if (!clean || clean === '/') return fs.existsSync(path.join(DIST, 'index.html'));
  const p = path.join(DIST, clean);
  return fs.existsSync(p) && fs.statSync(p).isFile() ? true : fs.existsSync(path.join(p, 'index.html')) || fs.existsSync(p + '.html');
}

test('dist exists with enough pages', { skip: !built && 'run npm run build first' }, () => {
  assert.ok(html.length > 1500, `${html.length} pages`);
  assert.ok(html.filter((f) => rel(f).startsWith('/errors/node/')).length > 300, 'node error pages');
});

test('every internal link and asset resolves', { skip: !built }, () => {
  const broken = new Map();
  for (const f of html) {
    const src = read(f);
    for (const m of src.matchAll(/\s(?:href|src)="([^"]+)"/g)) {
      let href = m[1];
      if (href.startsWith(SITE)) href = href.slice(SITE.length) || '/';
      // Template strings inside inline scripts and the 404 page's own canonical are not links
      if (!href.startsWith('/') || href.startsWith('//') || href.includes('${') || href === '/404/') continue;
      if (!resolves(href)) broken.set(href, rel(f));
    }
  }
  assert.deepEqual([...broken].slice(0, 15), [], `${broken.size} broken links`);
});

test('sitemap lists only pages that exist', { skip: !built }, () => {
  const maps = files.filter((f) => /sitemap-\d+\.xml$/.test(f));
  assert.ok(maps.length);
  const urls = maps.flatMap((m) => [...read(m).matchAll(/<loc>([^<]+)<\/loc>/g)].map((x) => x[1]));
  assert.ok(urls.length > 1500);
  const missing = urls.filter((u) => !resolves(u.slice(SITE.length) || '/'));
  assert.deepEqual(missing.slice(0, 10), []);
  assert.ok(!urls.some((u) => u.includes('/404')));
});

test('every page has one h1, a title, a description and a canonical', { skip: !built }, () => {
  const bad = [];
  for (const f of html) {
    const s = read(f);
    const h1 = (s.match(/<h1[\s>]/g) || []).length;
    if (h1 !== 1 || !/<title>[^<]{5,}<\/title>/.test(s) || !/<meta name="description" content="[^"]{20,}"/.test(s) || !/<link rel="canonical"/.test(s)) bad.push(rel(f));
  }
  assert.deepEqual(bad.slice(0, 10), []);
});

test('pages load no third-party scripts unless ads are configured', { skip: !built }, () => {
  const offenders = html.filter((f) => /<script[^>]+src="https?:\/\//.test(read(f))).map(rel);
  if (!process.env.PUBLIC_AD_PROVIDER && !process.env.PUBLIC_CF_ANALYTICS_TOKEN) assert.deepEqual(offenders.slice(0, 5), []);
});

test('no unconfigured partner links or placeholder refs ship', { skip: !built }, () => {
  const sample = html.filter((f) => /\/models\//.test(rel(f))).slice(0, 50);
  for (const f of sample) {
    const s = read(f);
    assert.doesNotMatch(s, /ref=(YOUR|PLACEHOLDER|xxx)/i, rel(f));
    if (!Object.entries(process.env).some(([k, v]) => k.startsWith('AFF_') && v)) assert.doesNotMatch(s, /Partner links/, rel(f));
  }
});

test('old brand name is gone', { skip: !built }, () => {
  const hits = html.filter((f) => /stackmeter/i.test(read(f))).map(rel);
  assert.deepEqual(hits.slice(0, 5), []);
});

test('feeds and machine files are valid', { skip: !built }, () => {
  const rss = read(path.join(DIST, 'rss.xml'));
  assert.match(rss, /^<\?xml/);
  assert.match(rss, /<channel>/);
  const items = (rss.match(/<item>/g) || []).length;
  assert.ok(items > 0, 'rss has items');
  const index = JSON.parse(read(path.join(DIST, 'search-index.json')));
  assert.ok(index.length > 300);
  for (const e of index.slice(0, 50)) assert.ok(e.u && e.t && resolves(e.u), JSON.stringify(e));
  assert.ok(read(path.join(DIST, 'robots.txt')).includes(`Sitemap: ${SITE}/sitemap-index.xml`));
  assert.match(read(path.join(DIST, 'llms.txt')), /Gauge/);
  assert.ok(fs.statSync(path.join(DIST, 'og.png')).size > 5000);
});

test('badges are valid SVG with the model price', { skip: !built }, () => {
  const badges = files.filter((f) => f.includes(`${path.sep}badge${path.sep}`) && f.endsWith('.svg'));
  assert.ok(badges.length > 300);
  const s = read(badges[0]);
  assert.match(s, /^<svg/);
  assert.match(s, /per 1M/);
});

test('model pages carry structured data that parses', { skip: !built }, () => {
  const pages = html.filter((f) => /^\/models\/[^/]+\/index\.html$/.test(rel(f))).slice(0, 40);
  assert.ok(pages.length);
  for (const f of pages) {
    for (const m of read(f).matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) JSON.parse(m[1]);
  }
});

test('change log shows the backfilled events', { skip: !built }, () => {
  const s = read(path.join(DIST, 'changes', 'index.html'));
  const changes = JSON.parse(read(path.join(ROOT, 'src', 'data', 'history', 'changes.json')));
  if (changes.events.some((e) => !e.review)) assert.doesNotMatch(s, /No price changes yet/);
});

test('the stylesheet keeps the brand colors', { skip: !built }, () => {
  const css = files.filter((f) => f.endsWith('.css')).map(read).join('\n');
  for (const v of ['--c-signal:', '--c-bg:', '--brand-ink:']) assert.ok(css.includes(v), `${v} missing: Tailwind dropped the theme`);
});
