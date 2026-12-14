#!/usr/bin/env node
/**
 * Gauge daily console.  `npm run today`
 *
 * Pulls the latest prices, builds today's posts, and serves a private page on
 * http://127.0.0.1:4777 with one "Send all" button. Only listens on localhost.
 */

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildDailyPosts, render } from './posts.mjs';
import { API_CHANNELS, channelConfigured, composeUrl, sendTo } from './send.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GEN = path.join(ROOT, 'src', 'data', 'generated');
const HIST = path.join(ROOT, 'src', 'data', 'history');
const STATE_FILE = path.join(ROOT, 'data', 'ops', 'sent.json');
const PORT = Number(process.env.GAUGE_OPS_PORT || 4777);
const MANUAL_CHANNELS = ['x', 'linkedin'];

export function parseEnv(text) {
  const out = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 1) continue;
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
    out[line.slice(0, eq).trim()] = val;
  }
  return out;
}

export function loadEnv(root = ROOT) {
  const file = path.join(root, '.env');
  const fromFile = fs.existsSync(file) ? parseEnv(fs.readFileSync(file, 'utf8')) : {};
  return { ...fromFile, ...process.env };
}

const readJson = (file, fallback) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
};

export function loadState(file = STATE_FILE) {
  return readJson(file, {});
}

export function saveState(state, file = STATE_FILE) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(state, null, 2));
}

// The owner's own calendar day (events are dated in UTC; changeDate() looks back 3 days to cover the gap)
const todayLocal = () => new Date().toLocaleDateString('en-CA');

/** The newest day with price events in the last 3 days, so a late CI run is still covered. */
export function changeDate(events, today) {
  const cutoff = new Date(Date.parse(`${today}T00:00:00Z`) - 3 * 86_400_000).toISOString().slice(0, 10);
  const recent = events.map((e) => e.date).filter((d) => d >= cutoff && d <= today);
  return recent.length ? recent.sort().at(-1) : today;
}

export function buildToday({ env, state, today = todayLocal(), root = ROOT }) {
  const gen = path.join(root, 'src', 'data', 'generated');
  const hist = path.join(root, 'src', 'data', 'history');
  const data = {
    models: readJson(path.join(gen, 'models.json'), []),
    httpErrors: readJson(path.join(gen, 'http_errors.json'), []),
    comparisons: readJson(path.join(gen, 'comparisons.json'), []),
  };
  const stats = readJson(path.join(gen, 'stats.json'), {});
  const events = readJson(path.join(hist, 'changes.json'), { events: [] }).events;
  const site = (env.SITE_URL || 'https://gauge.pages.dev').replace(/\/+$/, '');
  const cDate = changeDate(events, today);
  const { posts: changePosts, held } = buildDailyPosts({ events, data, date: cDate, site });
  // Change posts use the event date; the evergreen post always uses today
  const posts = changePosts.filter((p) => p.kind === 'changes');
  const { posts: todays } = buildDailyPosts({ events: [], data, date: today, site });
  posts.push(...todays);

  const channels = [...API_CHANNELS.map((c) => ({ id: c, api: true, ready: channelConfigured(c, env) })), ...MANUAL_CHANNELS.map((c) => ({ id: c, api: false, ready: true }))];
  const out = posts.map((p) => ({
    ...p,
    renders: Object.fromEntries(channels.map((c) => [c.id, render(p, c.id)])),
    compose: Object.fromEntries(MANUAL_CHANNELS.map((c) => [c, composeUrl(c, render(p, c))])),
    status: state[p.id] || {},
  }));

  const syncedAt = stats.syncedAt || '';
  const ageHours = syncedAt ? (Date.now() - Date.parse(syncedAt)) / 3_600_000 : Infinity;
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
  const dom = Number(today.slice(8, 10));
  const checklist = [
    { id: 'posts', label: "Send today's posts", done: out.every((p) => channels.filter((c) => c.ready && c.api).every((c) => p.status[c.id]?.ok)) },
    {
      id: 'data',
      label: ageHours < 36 ? 'Prices are up to date' : `Prices last updated ${syncedAt.slice(0, 10) || 'never'}: check the GitHub Actions run`,
      done: ageHours < 36,
      link: env.ACTIONS_URL || '',
    },
    ...(weekday === 1 ? [{ id: 'gsc', label: 'Monday: look at Search Console > Performance (2 min)', done: false, link: 'https://search.google.com/search-console' }] : []),
    ...(dom === 1 ? [{ id: 'payouts', label: '1st of the month: check ad and partner dashboards', done: false }] : []),
    ...API_CHANNELS.filter((c) => !channelConfigured(c, env)).map((c) => ({ id: `setup-${c}`, label: `Connect ${c[0].toUpperCase() + c.slice(1)}: add its keys to .env (see README)`, done: false })),
  ];

  return { today, site, syncedAt, posts: out, held, channels, checklist, counts: stats.counts || {} };
}

function pull() {
  if (!fs.existsSync(path.join(ROOT, '.git'))) return 'not a git checkout';
  try {
    execFileSync('git', ['pull', '--ff-only', '--quiet'], { cwd: ROOT, stdio: 'pipe', timeout: 30_000 });
    return 'pulled latest prices';
  } catch (err) {
    return `could not pull (${String(err.stderr || err.message).trim().split('\n')[0]})`;
  }
}

async function sendPost(post, channelIds, env, state) {
  const results = {};
  for (const ch of channelIds) {
    if (state[post.id]?.[ch]?.ok) {
      results[ch] = state[post.id][ch];
      continue;
    }
    const text = post.renders[ch];
    const res = await sendTo(ch, text, env, { idempotencyKey: `${post.id}-${ch}` });
    results[ch] = { ...res, at: new Date().toISOString() };
    state[post.id] = { ...(state[post.id] || {}), [ch]: results[ch] };
    saveState(state);
  }
  return results;
}

function readBody(req) {
  return new Promise((resolve) => {
    let body = '';
    req.on('data', (c) => {
      body += c;
      if (body.length > 1e6) req.destroy();
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        resolve({});
      }
    });
  });
}

export function createServer({ env = loadEnv(), pullNote = '' } = {}) {
  const html = fs.readFileSync(path.join(ROOT, 'ops', 'console.html'), 'utf8');
  return http.createServer(async (req, res) => {
    const send = (code, body, type = 'application/json') => {
      res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      res.end(type === 'application/json' ? JSON.stringify(body) : body);
    };
    // Block other websites from driving this console through the browser
    const host = req.headers.host || '';
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)) return send(403, { error: 'localhost only' });
    if (req.method === 'POST') {
      const origin = req.headers.origin || '';
      if (req.headers['x-gauge'] !== '1' || (origin && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin))) {
        return send(403, { error: 'forbidden' });
      }
    }

    const url = new URL(req.url, `http://${host}`);
    const state = loadState();
    if (req.method === 'GET' && url.pathname === '/') return send(200, html, 'text/html; charset=utf-8');
    if (req.method === 'GET' && url.pathname === '/api/today') return send(200, { ...buildToday({ env, state }), pullNote });

    if (req.method === 'POST' && url.pathname === '/api/send') {
      const body = await readBody(req);
      const day = buildToday({ env, state });
      const ready = day.channels.filter((c) => c.api && c.ready).map((c) => c.id);
      const targets = day.posts.filter((p) => !body.postId || p.id === body.postId);
      const edits = body.edits || {};
      const results = {};
      for (const post of targets) {
        for (const ch of ready) if (edits[post.id]?.[ch]) post.renders[ch] = String(edits[post.id][ch]);
        const chans = body.channel ? [body.channel].filter((c) => ready.includes(c)) : ready;
        results[post.id] = await sendPost(post, chans, env, state);
      }
      return send(200, { results, day: buildToday({ env, state: loadState() }) });
    }

    if (req.method === 'POST' && url.pathname === '/api/mark') {
      const body = await readBody(req);
      if (!body.postId || !body.channel) return send(400, { error: 'postId and channel required' });
      state[body.postId] = { ...(state[body.postId] || {}), [body.channel]: { ok: true, manual: true, at: new Date().toISOString() } };
      saveState(state);
      return send(200, { day: buildToday({ env, state }) });
    }
    return send(404, { error: 'not found' });
  });
}

function openBrowser(url) {
  const cmd = process.platform === 'win32' ? 'cmd' : process.platform === 'darwin' ? 'open' : 'xdg-open';
  const args = process.platform === 'win32' ? ['/c', 'start', '', url] : [url];
  try {
    spawn(cmd, args, { stdio: 'ignore', detached: true }).unref();
  } catch {}
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const pullNote = process.argv.includes('--no-pull') ? 'skipped pull' : pull();
  const server = createServer({ pullNote });
  server.listen(PORT, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${PORT}/`;
    console.log(`Gauge console: ${url}  (${pullNote}). Press Ctrl+C to stop.`);
    if (process.argv.includes('--open')) openBrowser(url);
  });
}

export { GEN, HIST };
