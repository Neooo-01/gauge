import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { buildDailyPosts, changePost, evergreenPost, buildLinkedInWeek, render, LIMITS, money, dayIndex } from '../ops/posts.mjs';
import { linkFacets, sendTo, channelConfigured } from '../ops/send.mjs';
import { parseEnv, buildToday, changeDate, createServer } from '../ops/server.mjs';
import { postToday } from '../ops/social.mjs';
import { mondayOf, toMarkdown } from '../ops/linkedin.mjs';

const site = 'https://gaugeai.pages.dev';
const ev = (o) => ({ date: '2026-12-14', type: 'price', slug: 's', name: 'Model', provider: 'openai', providerLabel: 'OpenAI', inputOld: 2, inputNew: 1, outputOld: 8, outputNew: 4, changePct: -50, review: false, ...o });
const models = [
  { slug: 'a', name: 'GPT-5', provider: 'openai', providerLabel: 'OpenAI', mode: 'chat', inputPer1M: 1.25, outputPer1M: 10, blendedPer1M: 3.4, maxInputTokens: 1_000_000 },
  { slug: 'b', name: 'Claude Sonnet 5.5', provider: 'anthropic', providerLabel: 'Anthropic', mode: 'chat', inputPer1M: 3, outputPer1M: 15, blendedPer1M: 6, maxInputTokens: 1_000_000 },
];
const data = { models, comparisons: [{ slug: 'a-vs-b', title: 'GPT-5 vs Claude Sonnet 5.5', modelA: 'a', modelB: 'b' }], httpErrors: [{ code: 429, slug: '429', phrase: 'Too Many Requests', commonCause: 'Rate limit hit.', recommendedFix: 'Back off.', retryable: true }] };

test('money formats like the site', () => {
  assert.equal(money(0), '$0');
  assert.equal(money(0.004), '$0.0040');
  assert.equal(money(3), '$3');
  assert.equal(money(2.5), '$2.50');
  assert.equal(money(1234.5), '$1,234.5');
});

test('changePost holds review events back and links one-model posts to the model', () => {
  const { post, held } = changePost([ev({ slug: 'x' }), ev({ slug: 'y', review: true, changePct: 400 })], '2026-12-14', site);
  assert.equal(held.length, 1);
  assert.equal(post.lines.length, 1);
  assert.equal(post.link, `${site}/models/x/`);
  assert.match(post.lines[0], /cut -50%/);
});

test('changePost lists cuts first and links digests to the change log', () => {
  const { post } = changePost([ev({ slug: 'up', changePct: 20, name: 'Up' }), ev({ slug: 'down', name: 'Down' }), ev({ type: 'new', slug: 'n', name: 'New one' })], '2026-12-14', site);
  assert.match(post.lines[0], /^Down/);
  assert.equal(post.link, `${site}/changes/`);
  assert.match(post.head, /^AI API prices, 14 Dec: 1 price cut, 1 price increase, 1 new model$/);
});

test('changePost is empty on quiet days', () => {
  assert.equal(changePost([ev({ date: '2026-12-01' })], '2026-12-14', site).post, null);
});

test('evergreen post rotates by day and always produces something', () => {
  const kinds = new Set();
  for (let d = 1; d <= 8; d++) {
    const p = evergreenPost(data, `2026-12-${String(d).padStart(2, '0')}`, site);
    assert.ok(p, 'post exists');
    assert.ok(p.link.startsWith(site));
    kinds.add(p.kind);
  }
  assert.ok(kinds.size >= 3, `expected variety, got ${[...kinds]}`);
  assert.equal(dayIndex('1970-01-02'), 1);
});

test('render keeps every channel inside its limit and keeps the link', () => {
  const long = { id: 'p', kind: 'changes', head: 'Big day', lines: Array.from({ length: 40 }, (_, i) => `Model number ${i} changed its price by a lot today`), link: `${site}/changes/`, tags: ['AI', 'LLM'] };
  for (const ch of Object.keys(LIMITS)) {
    const text = render(long, ch);
    const size = [...text].length;
    assert.ok(size <= LIMITS[ch], `${ch} is ${size}`);
    assert.ok(text.includes(long.link), `${ch} keeps link`);
  }
  assert.match(render(long, 'bluesky'), /and \d+ more/);
  assert.match(render(long, 'mastodon'), /#AI #LLM/);
  assert.doesNotMatch(render(long, 'bluesky'), /#AI/);
});

test('buildDailyPosts gives a change post plus an evergreen one', () => {
  const { posts } = buildDailyPosts({ events: [ev({})], data, date: '2026-12-14', site });
  assert.deepEqual(posts.map((p) => p.kind).slice(0, 1), ['changes']);
  assert.equal(posts.length, 2);
});

test('linkFacets uses UTF-8 byte offsets', () => {
  const text = 'Prix réduit → https://gaugeai.pages.dev/x/ ok';
  const [f] = linkFacets(text);
  const bytes = new TextEncoder().encode(text);
  assert.equal(new TextDecoder().decode(bytes.slice(f.index.byteStart, f.index.byteEnd)), 'https://gaugeai.pages.dev/x/');
});

test('sendTo posts to Bluesky, Mastodon and Telegram with the right calls', async () => {
  const calls = [];
  const fake = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body), headers: init.headers });
    if (url.endsWith('createSession')) return new Response(JSON.stringify({ accessJwt: 'jwt', did: 'did:x', handle: 'me.bsky.social' }));
    if (url.endsWith('createRecord')) return new Response(JSON.stringify({ uri: 'at://did:x/app.bsky.feed.post/abc' }));
    if (url.includes('/api/v1/statuses')) return new Response(JSON.stringify({ url: 'https://m.social/@me/1' }));
    if (url.includes('api.telegram.org')) return new Response(JSON.stringify({ ok: true, result: { message_id: 7 } }));
    return new Response('nope', { status: 404 });
  };
  const env = { BLUESKY_HANDLE: 'me.bsky.social', BLUESKY_APP_PASSWORD: 'p', MASTODON_INSTANCE: 'https://m.social/', MASTODON_TOKEN: 't', TELEGRAM_BOT_TOKEN: 'b', TELEGRAM_CHAT_ID: '@chan' };
  const b = await sendTo('bluesky', 'hi https://gaugeai.pages.dev/', env, { fetchImpl: fake });
  assert.deepEqual(b, { ok: true, url: 'https://bsky.app/profile/me.bsky.social/post/abc' });
  assert.equal(calls[1].body.record.facets.length, 1);
  const m = await sendTo('mastodon', 'hi', env, { fetchImpl: fake, idempotencyKey: 'k' });
  assert.equal(m.url, 'https://m.social/@me/1');
  assert.equal(calls[2].url, 'https://m.social/api/v1/statuses');
  assert.equal(calls[2].headers['Idempotency-Key'], 'k');
  const t = await sendTo('telegram', 'hi', env, { fetchImpl: fake });
  assert.equal(t.url, 'https://t.me/chan/7');
});

test('sendTo reports failures instead of throwing', async () => {
  const env = { BLUESKY_HANDLE: 'x', BLUESKY_APP_PASSWORD: 'bad' };
  const r = await sendTo('bluesky', 'hi', env, { fetchImpl: async () => new Response('{"error":"AuthFailed"}', { status: 401 }) });
  assert.equal(r.ok, false);
  assert.match(r.error, /sign-in failed/);
  const boom = await sendTo('mastodon', 'hi', { MASTODON_INSTANCE: 'https://x', MASTODON_TOKEN: 't' }, { fetchImpl: async () => { throw new Error('offline'); } });
  assert.equal(boom.ok, false);
});

test('channelConfigured', () => {
  assert.equal(channelConfigured('bluesky', {}), false);
  assert.equal(channelConfigured('telegram', { TELEGRAM_BOT_TOKEN: 'a', TELEGRAM_CHAT_ID: 'b' }), true);
});

test('parseEnv handles comments, quotes and blank lines', () => {
  assert.deepEqual(parseEnv('# c\nA=1\n\nB="two words"\nC=\'x=y\'\nbad\n'), { A: '1', B: 'two words', C: 'x=y' });
});

test('changeDate covers a late CI run but not old news', () => {
  const events = [{ date: '2026-12-13' }, { date: '2026-12-01' }];
  assert.equal(changeDate(events, '2026-12-14'), '2026-12-13');
  assert.equal(changeDate([{ date: '2026-12-01' }], '2026-12-14'), '2026-12-14');
});

function tempRoot(events) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gauge-'));
  fs.mkdirSync(path.join(root, 'src/data/generated'), { recursive: true });
  fs.mkdirSync(path.join(root, 'src/data/history'), { recursive: true });
  fs.writeFileSync(path.join(root, 'src/data/generated/models.json'), JSON.stringify(models));
  fs.writeFileSync(path.join(root, 'src/data/generated/comparisons.json'), JSON.stringify(data.comparisons));
  fs.writeFileSync(path.join(root, 'src/data/generated/http_errors.json'), JSON.stringify(data.httpErrors));
  fs.writeFileSync(path.join(root, 'src/data/generated/stats.json'), JSON.stringify({ syncedAt: new Date().toISOString(), counts: {} }));
  fs.writeFileSync(path.join(root, 'src/data/history/changes.json'), JSON.stringify({ events }));
  return root;
}

test('buildToday assembles posts, channel readiness and checklist', () => {
  const root = tempRoot([ev({ slug: 'a' })]);
  const env = { BLUESKY_HANDLE: 'h', BLUESKY_APP_PASSWORD: 'p' };
  const day = buildToday({ env, state: {}, today: '2026-12-14', root });
  assert.equal(day.posts.length, 2);
  assert.equal(day.channels.find((c) => c.id === 'bluesky').ready, true);
  assert.equal(day.channels.find((c) => c.id === 'mastodon').ready, false);
  assert.ok(day.posts[0].renders.bluesky.length <= 300);
  assert.ok(day.checklist.find((c) => c.id === 'data').done);
  assert.ok(day.checklist.some((c) => c.id === 'setup-mastodon'));
  const done = buildToday({ env, state: Object.fromEntries(day.posts.map((p) => [p.id, { bluesky: { ok: true } }])), today: '2026-12-14', root });
  assert.ok(done.checklist.find((c) => c.id === 'posts').done);
});

test('changePost counts "5" and "5.0" aliases once', () => {
  const { post } = changePost([ev({ type: 'new', slug: 'a', name: 'Mistral 5.0 Nano' }), ev({ type: 'new', slug: 'b', name: 'Mistral 5 Nano' })], '2026-12-14', site);
  assert.equal(post.lines.length, 1);
});

test('daily job posts once per channel, remembers it, and retries only failures', async () => {
  const root = tempRoot([ev({ slug: 'a' })]);
  const env = { TELEGRAM_BOT_TOKEN: 'secret-token', TELEGRAM_CHAT_ID: '@c', MASTODON_INSTANCE: 'https://m', MASTODON_TOKEN: 't' };
  let mastodonUp = false;
  const sent = [];
  const fetchImpl = async (url) => {
    if (url.includes('telegram')) { sent.push('telegram'); return new Response(JSON.stringify({ result: { message_id: 1 } })); }
    if (!mastodonUp) return new Response('down', { status: 503 });
    sent.push('mastodon');
    return new Response(JSON.stringify({ url: 'https://m/1' }));
  };
  let saved = {};
  const run = (state) => postToday({ env, state, today: '2026-12-14', root, fetchImpl, live: async () => true, save: (s) => { saved = structuredClone(s); } });
  const first = await run({});
  assert.equal(first.failed, true);
  assert.deepEqual(sent, ['telegram', 'telegram']);
  assert.doesNotMatch(JSON.stringify(saved), /secret-token|503/);
  mastodonUp = true;
  assert.equal((await run(structuredClone(saved))).failed, false);
  assert.deepEqual(sent, ['telegram', 'telegram', 'mastodon', 'mastodon']);
  await run(structuredClone(saved));
  assert.equal(sent.length, 4, 'a third run sends nothing');
});

test('daily job never posts a page that is not live, and is fine with no channels', async () => {
  const root = tempRoot([]);
  const fetchImpl = async () => assert.fail('must not send');
  const env = { TELEGRAM_BOT_TOKEN: 'b', TELEGRAM_CHAT_ID: '@c' };
  assert.equal((await postToday({ env, today: '2026-12-14', root, fetchImpl, live: async () => false })).failed, true);
  assert.equal((await postToday({ env: {}, today: '2026-12-14', root, fetchImpl })).failed, false);
});

test('LinkedIn week has 7 different dated posts from real data', () => {
  assert.equal(mondayOf('2026-12-21'), '2026-12-21');
  assert.equal(mondayOf('2026-12-27'), '2026-12-21');
  const read = (f) => JSON.parse(fs.readFileSync(new URL(`../src/data/generated/${f}`, import.meta.url), 'utf8'));
  const real = { models: read('models.json'), comparisons: read('comparisons.json'), httpErrors: read('http_errors.json') };
  for (let w = 0; w < 12; w++) {
    const monday = new Date(Date.parse('2026-12-21T00:00:00Z') + w * 7 * 86_400_000).toISOString().slice(0, 10);
    for (const events of [[], [ev({ date: monday }), ev({ slug: 'held', name: 'Held', date: monday, review: true })]]) {
      const week = buildLinkedInWeek({ events, data: real, monday, site });
      assert.equal(week.length, 7);
      assert.equal(new Set(week.map((p) => p.text)).size, 7, `repeat in week of ${monday}`);
      assert.ok(week.every((p) => p.text.length < 3000 && p.text.includes(site) && !/undefined|NaN|Held/.test(p.text)));
      assert.equal(toMarkdown(week).match(/```text/g).length, 7);
    }
  }
});

test('console server refuses cross-site requests', async () => {
  const server = createServer({ env: {} });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  try {
    assert.equal((await fetch(`${base}/`)).status, 200);
    const today = await (await fetch(`${base}/api/today`)).json();
    assert.ok(Array.isArray(today.posts));
    assert.equal((await fetch(`${base}/api/send`, { method: 'POST', body: '{}' })).status, 403, 'needs X-Gauge header');
    assert.equal((await fetch(`${base}/api/send`, { method: 'POST', headers: { 'X-Gauge': '1', Origin: 'https://evil.example' }, body: '{}' })).status, 403, 'foreign origin');
    // fetch() won't let us forge Host, so use a raw request like a rebinding attack would
    const status = await new Promise((resolve, reject) => {
      http.get({ host: '127.0.0.1', port, path: '/api/today', headers: { Host: 'evil.example' } }, (res) => { res.resume(); resolve(res.statusCode); }).on('error', reject);
    });
    assert.equal(status, 403, 'DNS rebinding');
  } finally {
    server.close();
  }
});
