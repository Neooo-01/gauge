import test from 'node:test';
import assert from 'node:assert/strict';
import { extractUrlsFromXml, chunkArray, diffUrls, submitBatch, changedUrls } from '../scripts/submit_indexnow.mjs';

test('extractUrlsFromXml parses <loc> tags cleanly', () => {
  const xml = `<?xml version="1.0"?><urlset><url><loc>https://gaugeai.pages.dev/</loc></url><url><loc>https://gaugeai.pages.dev/models/</loc></url></urlset>`;
  const urls = extractUrlsFromXml(xml);
  assert.deepEqual(urls, [
    'https://gaugeai.pages.dev/',
    'https://gaugeai.pages.dev/models/',
  ]);
});

test('chunkArray splits large URL lists into IndexNow-safe batches', () => {
  const items = Array.from({ length: 25005 }, (_, i) => `https://example.com/${i}`);
  const chunks = chunkArray(items, 10000);
  assert.equal(chunks.length, 3);
  assert.equal(chunks[0].length, 10000);
  assert.equal(chunks[1].length, 10000);
  assert.equal(chunks[2].length, 5005);
});

test('diffUrls filters out previously submitted URLs', () => {
  const current = ['https://a.test/1', 'https://a.test/2', 'https://a.test/3'];
  const previous = ['https://a.test/1', 'https://a.test/2'];
  assert.deepEqual(diffUrls(current, previous), ['https://a.test/3']);
});

test('submitBatch dryRun returns structured summary without network calls', async () => {
  const res = await submitBatch({
    host: 'gaugeai.pages.dev',
    key: 'testkey123456',
    keyLocation: 'https://gaugeai.pages.dev/testkey123456.txt',
    urlList: ['https://gaugeai.pages.dev/'],
    dryRun: true,
  });
  assert.equal(res.status, 200);
  assert.equal(res.dryRun, true);
  assert.equal(res.count, 1);
});

test('changedUrls resubmits pages whose price changed today', () => {
  const changes = { events: [
    { date: '2026-12-14', type: 'price', slug: 'a', review: false },
    { date: '2026-12-14', type: 'removed', slug: 'gone' },
    { date: '2026-12-14', type: 'price', slug: 'odd', review: true },
    { date: '2026-12-13', type: 'new', slug: 'old' },
  ] };
  assert.deepEqual(changedUrls(changes, 'https://gaugeai.pages.dev/', '2026-12-14').sort(), [
    'https://gaugeai.pages.dev/', 'https://gaugeai.pages.dev/changes/', 'https://gaugeai.pages.dev/models/a/',
  ]);
  assert.deepEqual(changedUrls(changes, 'https://gaugeai.pages.dev', '2026-12-20'), []);
});
