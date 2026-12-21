#!/usr/bin/env node
/**
 * Posts today's updates to every connected channel. Run by the daily GitHub Actions job
 * after the deploy. `--dry-run` prints the posts instead of sending them.
 *
 * What went out is kept in data/social_sent.json (committed), so a second run never repeats a post.
 * A post is skipped if its page isn't live yet, so followers never land on a dead link.
 */
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SENT_FILE, buildToday, loadEnv, sendPost } from './server.mjs';

const KEEP = 60; // posts to remember

async function isLive(url, fetchImpl) {
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetchImpl(url, { redirect: 'follow', signal: AbortSignal.timeout(8000) });
      if (res.ok && (await res.text()).includes('Gauge')) return true;
    } catch {}
    if (i < 2) await new Promise((r) => setTimeout(r, 3000));
  }
  return false;
}

/** Returns { lines, failed, state }: a readable log, whether anything failed, and the new memory. */
export async function postToday({ env, state = {}, today, root, fetchImpl = fetch, live = isLive, save = () => {} }) {
  const day = buildToday({ env, state, today, root });
  const ready = day.channels.filter((c) => c.ready).map((c) => c.id);
  const lines = [];
  let failed = false;
  if (!ready.length) return { lines: ['No channels connected yet: add their secrets (see TODO.md).'], failed, state };

  // Remember successes only: failures are retried next time, and error text stays out of the repo
  const persist = () => {
    const ok = Object.entries(state)
      .map(([id, chans]) => [id, Object.fromEntries(Object.entries(chans).filter(([, r]) => r.ok))])
      .filter(([, chans]) => Object.keys(chans).length)
      .slice(-KEEP);
    save(Object.fromEntries(ok));
  };
  for (const post of day.posts) {
    const todo = ready.filter((c) => !post.status[c]?.ok);
    if (!todo.length) {
      lines.push(`Already sent: ${post.head}`);
      continue;
    }
    if (!(await live(post.link, fetchImpl))) {
      failed = true;
      lines.push(`Not sent, page isn't live: ${post.link}`);
      continue;
    }
    const results = await sendPost(post, todo, env, state, { save: persist, fetchImpl });
    for (const [ch, r] of Object.entries(results)) {
      if (!r.ok) failed = true;
      lines.push(r.ok ? `Sent to ${ch}: ${post.head} ${r.url}` : `FAILED ${ch}: ${r.error}`);
    }
  }
  return { lines, failed, state };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const env = loadEnv();
  const today = new Date().toISOString().slice(0, 10);
  if (process.argv.includes('--dry-run')) {
    for (const p of buildToday({ env, state: {}, today }).posts) console.log(`${p.renders.bluesky}\n${'-'.repeat(40)}`);
  } else {
    const state = fs.existsSync(SENT_FILE) ? JSON.parse(fs.readFileSync(SENT_FILE, 'utf8')) : {};
    const save = (s) => fs.writeFileSync(SENT_FILE, `${JSON.stringify(s, null, 2)}\n`);
    const { lines, failed } = await postToday({ env, state, today, save });
    console.log(lines.join('\n'));
    if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Posts\n${lines.map((l) => `- ${l}`).join('\n')}\n`);
    if (failed) process.exitCode = 1;
  }
}
