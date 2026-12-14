/**
 * Builds the day's social posts from real data. Plain templates, no AI:
 * every number in a post comes straight from the synced price files.
 */

export const LIMITS = { bluesky: 300, mastodon: 500, telegram: 4000, x: 280, linkedin: 3000 };

export function money(v) {
  if (!Number.isFinite(v) || v === 0) return '$0';
  if (v < 0.01) return `$${v.toFixed(4)}`;
  if (v < 10) return `$${v.toFixed(2).replace(/\.00$/, '')}`;
  return `$${v.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
}

export function pct(v) {
  const r = Math.round(v);
  return `${r > 0 ? '+' : ''}${r}%`;
}

/** Day number since 1970, used to rotate evergreen posts deterministically. */
export function dayIndex(date) {
  return Math.floor(Date.parse(`${date}T00:00:00Z`) / 86_400_000);
}

function eventLine(e) {
  if (e.type === 'price') {
    const verb = (e.changePct ?? 0) < 0 ? 'cut' : 'raised';
    return `${e.name} (${e.providerLabel}) ${verb} ${pct(e.changePct ?? 0)}: ${money(e.inputNew)} in / ${money(e.outputNew)} out per 1M tokens`;
  }
  if (e.type === 'new') return `New: ${e.name} (${e.providerLabel}) at ${money(e.inputNew)} in / ${money(e.outputNew)} out per 1M`;
  return `Retired: ${e.name} (${e.providerLabel})`;
}

/** Post about price changes recorded for `date`. Events flagged for review are held back. */
export function changePost(events, date, site) {
  const today = events.filter((e) => e.date === date);
  const held = today.filter((e) => e.review);
  const ok = today.filter((e) => !e.review);
  if (!ok.length) return { post: null, held };
  const cuts = ok.filter((e) => e.type === 'price' && (e.changePct ?? 0) < 0);
  const ranked = [...cuts, ...ok.filter((e) => !cuts.includes(e))];
  const link = ok.length === 1 && ok[0].type !== 'removed' ? `${site}/models/${ok[0].slug}/` : `${site}/changes/`;
  const head =
    ok.length === 1
      ? 'AI API price update'
      : `${ok.length} AI API price changes today${cuts.length ? `, ${cuts.length} cut${cuts.length > 1 ? 's' : ''}` : ''}`;
  return {
    held,
    post: {
      id: `changes-${date}`,
      kind: 'changes',
      head,
      lines: ranked.map(eventLine),
      link,
      tags: ['AI', 'LLM'],
    },
  };
}

/** One evergreen post a day so the account stays active even when no price moved. */
export function evergreenPost(data, date, site) {
  const { models = [], httpErrors = [], comparisons = [] } = data;
  // Posts feature mainstream text models: skip audio, realtime, preview and dated snapshots
  const NICHE = /audio|realtime|transcri|tts|search|preview|latest|exp\b|\(\d{4}-|\d{4}-\d{2}-\d{2}|guard|safeguard/i;
  const chat = models.filter((m) => m.mode === 'chat' && m.inputPer1M > 0 && m.outputPer1M > 0 && !m.deprecationDate && !NICHE.test(m.name) && !NICHE.test(m.slug));
  const bySlug = new Map(models.map((m) => [m.slug, m]));
  const n = dayIndex(date);
  const pick = (arr, salt = 0) => (arr.length ? arr[(n * 7 + salt) % arr.length] : null);
  const kinds = ['cheapest', 'spotlight', 'compare', 'error'];
  const kind = kinds[n % kinds.length];

  if (kind === 'cheapest') {
    const longCtx = chat.filter((m) => m.maxInputTokens >= 1_000_000).sort((a, b) => a.blendedPer1M - b.blendedPer1M);
    const top = longCtx.slice(0, 3);
    if (top.length) {
      return {
        id: `evergreen-${date}`,
        kind,
        head: 'Cheapest AI models with a 1M-token context window right now',
        lines: top.map((m, i) => `${i + 1}. ${m.name} (${m.providerLabel}): ${money(m.inputPer1M)} in / ${money(m.outputPer1M)} out per 1M`),
        link: `${site}/models/`,
        tags: ['AI', 'LLM'],
      };
    }
  }
  if (kind === 'spotlight' || kind === 'cheapest') {
    const famous = chat.filter((m) => ['anthropic', 'openai', 'gemini', 'deepseek', 'xai'].includes(m.provider));
    const m = pick(famous, 1);
    if (m) {
      const tenK = ((2500 * m.inputPer1M + 600 * m.outputPer1M) / 1e6) * 10_000;
      return {
        id: `evergreen-${date}`,
        kind: 'spotlight',
        head: `What does ${m.name} cost?`,
        lines: [
          `${money(m.inputPer1M)} per 1M input tokens, ${money(m.outputPer1M)} per 1M output.`,
          `10,000 typical requests (2.5K in, 600 out) come to about ${money(tenK)}.`,
        ],
        link: `${site}/models/${m.slug}/`,
        tags: ['AI', m.providerLabel.replace(/\W+/g, '')],
      };
    }
  }
  if (kind === 'compare') {
    const c = pick(comparisons, 2);
    const a = c && bySlug.get(c.modelA);
    const b = c && bySlug.get(c.modelB);
    if (a && b) {
      const [lo, hi] = a.blendedPer1M <= b.blendedPer1M ? [a, b] : [b, a];
      const saving = hi.blendedPer1M > 0 ? Math.round((1 - lo.blendedPer1M / hi.blendedPer1M) * 100) : 0;
      return {
        id: `evergreen-${date}`,
        kind,
        head: `${a.name} vs ${b.name}`,
        lines: [
          `${a.name}: ${money(a.inputPer1M)} in / ${money(a.outputPer1M)} out per 1M`,
          `${b.name}: ${money(b.inputPer1M)} in / ${money(b.outputPer1M)} out per 1M`,
          `${lo.name} is ${saving}% cheaper on a typical workload.`,
        ],
        link: `${site}/compare/${c.slug}/`,
        tags: ['AI', 'LLM'],
      };
    }
  }
  const common = httpErrors.filter((h) => [400, 401, 403, 404, 408, 409, 413, 422, 429, 500, 502, 503, 504].includes(h.code));
  const h = pick(common.length ? common : httpErrors, 3);
  if (!h) return null;
  return {
    id: `evergreen-${date}`,
    kind: 'error',
    head: `HTTP ${h.code} ${h.phrase}`,
    lines: [h.commonCause, `Fix: ${h.recommendedFix}`, h.retryable ? 'Safe to retry with backoff.' : 'Retrying unchanged will not help.'],
    link: `${site}/errors/http/${h.slug}/`,
    tags: ['webdev', 'API'],
  };
}

/**
 * Render a post for one channel, staying inside its length limit.
 * Lines are dropped from the end (replaced by "and N more") until it fits.
 */
export function render(post, channel) {
  const limit = LIMITS[channel] ?? 300;
  const tags = channel === 'mastodon' || channel === 'linkedin' ? `\n\n${post.tags.map((t) => `#${t}`).join(' ')}` : '';
  // X counts any link as 23 characters
  const linkCost = channel === 'x' ? 23 : post.link.length;
  const build = (lines, extra) => {
    const more = extra ? `\n…and ${extra} more` : '';
    return `${post.head}\n\n${lines.join('\n')}${more}\n\n${post.link}${tags}`;
  };
  const size = (text) => (channel === 'x' ? [...text].length - post.link.length + linkCost : [...text].length);
  let lines = [...post.lines];
  let dropped = 0;
  let text = build(lines, dropped);
  while (size(text) > limit && lines.length > 1) {
    lines = lines.slice(0, -1);
    dropped++;
    text = build(lines, dropped);
  }
  if (size(text) > limit) {
    const room = limit - size(build([], dropped)) - 1;
    text = build([lines[0].slice(0, Math.max(0, room - 1)) + '…'], dropped);
  }
  return text;
}

export function buildDailyPosts({ events = [], data, date, site }) {
  const { post, held } = changePost(events, date, site);
  const posts = [];
  if (post) posts.push(post);
  const ever = evergreenPost(data, date, site);
  if (ever) posts.push(ever);
  return { posts, held };
}
