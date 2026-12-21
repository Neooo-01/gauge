#!/usr/bin/env node
/**
 * The week's 7 LinkedIn posts. `npm run linkedin` prints them.
 * On Mondays the daily job runs it with --issue, which opens a GitHub issue with one
 * copy button per post and closes last week's.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildLinkedInWeek, shortDate } from './posts.mjs';
import { GEN, HIST, loadEnv } from './server.mjs';

const TITLE = 'LinkedIn posts for the week of';

/** The Monday on or before `date`. */
export function mondayOf(date) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

export function toMarkdown(week, note = '') {
  const day = (date) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' });
  const blocks = week.map((w) => `### ${day(w.date)} ${shortDate(w.date)}\n\n\`\`\`text\n${w.text}\n\`\`\``);
  return `${note ? `> **${note}**\n\n` : ''}On the Gauge LinkedIn page: Start a post, copy a block below, click the clock icon, pick the day. Close this issue when all ${week.length} are scheduled.\n\n${blocks.join('\n\n')}\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const read = (dir, f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  const env = loadEnv();
  const site = (env.SITE_URL || 'https://gaugeai.pages.dev').replace(/\/+$/, '');
  const monday = mondayOf(new Date().toISOString().slice(0, 10));
  const data = { models: read(GEN, 'models.json'), httpErrors: read(GEN, 'http_errors.json'), comparisons: read(GEN, 'comparisons.json') };
  const week = buildLinkedInWeek({ events: read(HIST, 'changes.json').events, data, monday, site });

  if (!process.argv.includes('--issue')) {
    console.log(toMarkdown(week));
  } else {
    const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8' }).trim();
    const title = `${TITLE} ${monday}`;
    const issues = JSON.parse(gh('issue', 'list', '--state', 'all', '--limit', '30', '--json', 'number,title,state')).filter((i) => i.title.startsWith(TITLE));
    if (issues.some((i) => i.title === title)) {
      console.log(`Already made: ${title}`);
    } else {
      const live = await fetch(site, { signal: AbortSignal.timeout(8000) }).then((r) => r.ok, () => false);
      const note = live ? '' : `${site} isn't live yet. Finish the Cloudflare step in TODO.md before scheduling these, or the links won't open.`;
      console.log(gh('issue', 'create', '--title', title, '--body', toMarkdown(week, note)));
      for (const i of issues.filter((x) => x.state === 'OPEN')) gh('issue', 'close', String(i.number));
    }
  }
}
