#!/usr/bin/env node
/**
 * Bulk submit generated static URLs from dist/sitemap-*.xml to IndexNow.
 * Supports incremental diffing (--diff) for large programmatic sites.
 *
 * Usage:
 *   INDEXNOW_KEY=yourkey SITE_URL=https://gaugeai.pages.dev node scripts/submit_indexnow.mjs --diff
 *   node scripts/submit_indexnow.mjs --dry-run --diff
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST_DIR = path.join(ROOT, 'dist');
const DEFAULT_STATE_FILE = path.join(ROOT, 'data', 'indexnow_submitted.json');
const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/indexnow';
const MAX_BATCH = 10000;

export function extractUrlsFromXml(xmlText) {
  const urls = [];
  const regex = /<loc>([^<]+)<\/loc>/g;
  let match;
  while ((match = regex.exec(xmlText)) !== null) {
    urls.push(match[1].trim());
  }
  return urls;
}

export function collectDistUrls(distDir = DIST_DIR) {
  if (!fs.existsSync(distDir)) {
    throw new Error(`Build directory not found: ${distDir}. Run "npm run build" first.`);
  }
  const files = fs.readdirSync(distDir).filter((f) => /^sitemap-\d+\.xml$/.test(f) || f === 'sitemap.xml');
  const urlSet = new Set();
  for (const f of files) {
    const content = fs.readFileSync(path.join(distDir, f), 'utf8');
    for (const u of extractUrlsFromXml(content)) {
      urlSet.add(u);
    }
  }
  return Array.from(urlSet);
}

/** Pages whose content changed today: models with a price event, plus the change log and home. */
export function changedUrls(changes, siteUrl, date) {
  const base = siteUrl.replace(/\/+$/, '');
  const events = (changes?.events || []).filter((e) => e.date === date && !e.review);
  if (!events.length) return [];
  const urls = new Set([`${base}/`, `${base}/changes/`]);
  for (const e of events) if (e.type !== 'removed') urls.add(`${base}/models/${e.slug}/`);
  return [...urls];
}

export function diffUrls(currentUrls, previousUrls) {
  const prevSet = new Set(previousUrls);
  return currentUrls.filter((u) => !prevSet.has(u));
}

export function loadSubmittedState(stateFile = DEFAULT_STATE_FILE) {
  if (!fs.existsSync(stateFile)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    return Array.isArray(parsed?.urls) ? parsed.urls : [];
  } catch {
    return [];
  }
}

export function saveSubmittedState(urls, stateFile = DEFAULT_STATE_FILE) {
  fs.mkdirSync(path.dirname(stateFile), { recursive: true });
  fs.writeFileSync(
    stateFile,
    JSON.stringify({ updatedAt: new Date().toISOString(), count: urls.length, urls }, null, 2),
    'utf8',
  );
}

export function chunkArray(items, size = MAX_BATCH) {
  const chunks = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

export async function submitBatch({ host, key, keyLocation, urlList, dryRun = false }) {
  const payload = { host, key, keyLocation, urlList };
  if (dryRun) {
    return { status: 200, dryRun: true, count: urlList.length, host, keyLocation };
  }
  const res = await fetch(INDEXNOW_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(payload),
  });
  const body = await res.text();
  if (!res.ok) {
    throw new Error(`IndexNow HTTP ${res.status}: ${body}`);
  }
  return { status: res.status, count: urlList.length, body };
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const useDiff = process.argv.includes('--diff');
  const siteUrl = (process.env.SITE_URL || 'https://gaugeai.pages.dev').replace(/\/+$/, '');
  const host = new URL(siteUrl).host;
  const key = process.env.INDEXNOW_KEY || (dryRun ? 'dryrun00000000000000000000000000' : '');

  if (!key) {
    throw new Error('INDEXNOW_KEY environment variable is required (8-128 alphanumeric chars).');
  }

  const allUrls = collectDistUrls(DIST_DIR);
  if (!allUrls.length) {
    throw new Error('No URLs found in dist/sitemap-*.xml.');
  }

  let changes = null;
  try {
    changes = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'data', 'history', 'changes.json'), 'utf8'));
  } catch {}
  const today = new Date().toISOString().slice(0, 10);
  const fresh = useDiff ? diffUrls(allUrls, loadSubmittedState()) : allUrls;
  const allSet = new Set(allUrls);
  const urlsToSubmit = [...new Set([...fresh, ...changedUrls(changes, siteUrl, today).filter((u) => allSet.has(u))])];
  if (!urlsToSubmit.length) {
    console.log(`IndexNow diff: 0 new URLs out of ${allUrls.length} total.`);
    return;
  }

  const keyLocation = `https://${host}/${key}.txt`;
  const batches = chunkArray(urlsToSubmit, MAX_BATCH);
  console.log(`Found ${urlsToSubmit.length} URL(s) to submit (${allUrls.length} total) across ${batches.length} batch(es) for ${host}.`);

  for (let i = 0; i < batches.length; i++) {
    const result = await submitBatch({ host, key, keyLocation, urlList: batches[i], dryRun });
    console.log(`Batch ${i + 1}/${batches.length}:`, JSON.stringify(result));
  }

  if (!dryRun) {
    saveSubmittedState(allUrls);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
