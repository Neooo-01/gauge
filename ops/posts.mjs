/**
 * Builds the day's social posts from real data. Plain templates, no AI:
 * every number in a post comes straight from the synced price files.
 */

export const LIMITS = { bluesky: 300, mastodon: 500, telegram: 4000 };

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

/** "qwen/qwen3.8" -> "qwen3.8", "xAI (Grok)" -> "xAI" */
const tidy = (m) => ({ ...m, name: m.name.replace(/^.*\//, ''), providerLabel: m.providerLabel.replace(/\s*\(.*\)$/, '') });

function eventLine(raw) {
  const e = tidy(raw);
  if (e.type === 'price') {
    const verb = (e.changePct ?? 0) < 0 ? 'cut' : 'raised';
    return `${e.name} (${e.providerLabel}) ${verb} ${pct(e.changePct ?? 0)}: ${money(e.inputNew)} in / ${money(e.outputNew)} out per 1M tokens`;
  }
  if (e.type === 'new') return `New: ${e.name} (${e.providerLabel}) at ${money(e.inputNew)} in / ${money(e.outputNew)} out per 1M`;
  return `Retired: ${e.name} (${e.providerLabel})`;
}

/** "21 Dec" */
export function shortDate(date) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Cuts first, then other price moves, launches and retirements. "5.0" and "5" aliases count once. */
function rankEvents(events) {
  const seen = new Set();
  const unique = events.filter((e) => {
    const key = `${e.type}|${e.provider}|${e.name.toLowerCase().replace(/(\d)\.0\b/g, '$1')}`;
    return !seen.has(key) && seen.add(key);
  });
  const order = (e) => (e.type === 'price' ? ((e.changePct ?? 0) < 0 ? 0 : 1) : e.type === 'new' ? 2 : 3);
  return unique.sort((a, b) => order(a) - order(b));
}

/** "2 price cuts, 1 increase, 3 new models, 1 retired" */
function tally(events) {
  const count = (fn) => events.filter(fn).length;
  const cuts = count((e) => e.type === 'price' && (e.changePct ?? 0) < 0);
  const ups = count((e) => e.type === 'price' && (e.changePct ?? 0) >= 0);
  const fresh = count((e) => e.type === 'new');
  const gone = count((e) => e.type === 'removed');
  return [cuts && plural(cuts, 'price cut'), ups && plural(ups, 'price increase'), fresh && plural(fresh, 'new model'), gone && `${gone} retired`].filter(Boolean).join(', ');
}

/** Post about price changes recorded for `date`. Events flagged for review are held back. */
export function changePost(events, date, site) {
  const today = events.filter((e) => e.date === date);
  const held = today.filter((e) => e.review);
  const ok = rankEvents(today.filter((e) => !e.review));
  if (!ok.length) return { post: null, held };
  return {
    held,
    post: {
      id: `changes-${date}`,
      kind: 'changes',
      head: ok.length === 1 ? 'AI API price update' : `AI API prices, ${shortDate(date)}: ${tally(ok)}`,
      lines: ok.map(eventLine),
      link: ok.length === 1 && ok[0].type !== 'removed' ? `${site}/models/${ok[0].slug}/` : `${site}/changes/`,
      tags: ['AI', 'LLM'],
    },
  };
}

// Posts feature mainstream text models: skip audio, realtime, preview and dated snapshots
const NICHE = /audio|realtime|transcri|tts|search|preview|latest|exp\b|\(\d{4}-|\d{4}-\d{2}-\d{2}|guard|safeguard|\bspot\b/i;
const BIG_LABS = ['openai', 'anthropic', 'gemini', 'xai', 'mistral', 'deepseek'];

const BOARDS = [
  { head: 'Cheapest AI models with a 1M-token context window', filter: (m) => m.maxInputTokens >= 1_000_000 },
  { head: 'Cheapest model from each big AI lab', filter: (m) => BIG_LABS.includes(m.provider), perProvider: true, count: 6 },
  { head: 'Cheapest AI models that can read images', filter: (m) => m.capabilities?.includes('Vision') },
  { head: 'Cheapest reasoning models', filter: (m) => m.capabilities?.includes('Reasoning') },
  { head: 'Most expensive AI models per output token', filter: () => true, dearest: true },
];

const BUILDERS = {
  cheapest({ chat, n, site }) {
    for (let i = 0; i < BOARDS.length; i++) {
      const board = BOARDS[(n + i) % BOARDS.length];
      const seen = new Set();
      const top = chat
        .filter(board.filter)
        .sort((a, b) => (board.dearest ? b.outputPer1M - a.outputPer1M : a.blendedPer1M - b.blendedPer1M))
        // One per lab, or one per price point so a model and its alias don't both show
        .filter((m) => {
          const key = board.perProvider ? m.provider : `${m.provider}|${m.inputPer1M}|${m.outputPer1M}`;
          return !seen.has(key) && seen.add(key);
        })
        .slice(0, board.count || 3);
      if (!top.length) continue;
      return {
        head: board.head,
        lines: top.map((m, j) => `${j + 1}. ${m.name} (${m.providerLabel}): ${money(m.inputPer1M)} in / ${money(m.outputPer1M)} out per 1M`),
        link: `${site}/models/`,
        tags: ['AI', 'LLM'],
      };
    }
    return null;
  },
  spotlight({ chat, pick, site }) {
    const m = pick(chat.filter((c) => BIG_LABS.includes(c.provider)), 1);
    if (!m) return null;
    const tenK = ((2500 * m.inputPer1M + 600 * m.outputPer1M) / 1e6) * 10_000;
    return {
      head: `What does ${m.name} cost?`,
      lines: [
        `${money(m.inputPer1M)} per 1M input tokens, ${money(m.outputPer1M)} per 1M output.`,
        `10,000 typical requests (2.5K in, 600 out) come to about ${money(tenK)}.`,
      ],
      link: `${site}/models/${m.slug}/`,
      tags: ['AI', m.providerLabel.replace(/\W+/g, '')],
    };
  },
  compare({ comparisons, bySlug, pick, site }) {
    const known = (slug) => BIG_LABS.includes(bySlug.get(slug)?.provider);
    const c = pick(comparisons.filter((x) => known(x.modelA) && known(x.modelB)), 2);
    const a = c && bySlug.get(c.modelA);
    const b = c && bySlug.get(c.modelB);
    if (!a || !b) return null;
    const [lo, hi] = a.blendedPer1M <= b.blendedPer1M ? [a, b] : [b, a];
    const saving = hi.blendedPer1M > 0 ? Math.round((1 - lo.blendedPer1M / hi.blendedPer1M) * 100) : 0;
    return {
      head: `${a.name} vs ${b.name}`,
      lines: [
        `${a.name}: ${money(a.inputPer1M)} in / ${money(a.outputPer1M)} out per 1M`,
        `${b.name}: ${money(b.inputPer1M)} in / ${money(b.outputPer1M)} out per 1M`,
        saving > 0 ? `${lo.name} is ${saving}% cheaper on a typical workload.` : 'Both cost the same on a typical workload.',
      ],
      link: `${site}/compare/${c.slug}/`,
      tags: ['AI', 'LLM'],
    };
  },
  error({ httpErrors, pick, site }) {
    const common = httpErrors.filter((h) => [400, 401, 403, 404, 408, 409, 413, 422, 429, 500, 502, 503, 504].includes(h.code));
    const h = pick(common.length ? common : httpErrors, 3);
    if (!h) return null;
    return {
      head: `HTTP ${h.code} ${h.phrase}`,
      lines: [h.commonCause, `Fix: ${h.recommendedFix}`, h.retryable ? 'Safe to retry with backoff.' : 'Retrying unchanged will not help.'],
      link: `${site}/errors/http/${h.slug}/`,
      tags: ['webdev', 'API'],
    };
  },
};

/** Build one post of `kind`; `n` picks which model, pair or error it features. */
function buildKind(kind, data, n, site) {
  const { httpErrors = [], comparisons = [] } = data;
  const models = (data.models || []).map(tidy);
  const chat = models.filter((m) => m.mode === 'chat' && m.inputPer1M > 0 && m.outputPer1M > 0 && !m.deprecationDate && !NICHE.test(m.name) && !NICHE.test(m.slug));
  const ctx = { chat, httpErrors, comparisons, bySlug: new Map(models.map((m) => [m.slug, m])), n, site, pick: (arr, salt = 0) => (arr.length ? arr[(n * 97 + salt) % arr.length] : null) };
  for (const k of [kind, 'spotlight', 'error']) {
    const post = BUILDERS[k](ctx);
    if (post) return { kind: k, ...post };
  }
  return null;
}

/** One evergreen post a day so the accounts stay active even when no price moved. */
export function evergreenPost(data, date, site) {
  const day = dayIndex(date);
  const kind = ['cheapest', 'spotlight', 'compare', 'error'][day % 4];
  const post = buildKind(kind, data, kind === 'cheapest' ? Math.floor(day / 4) : day, site);
  return post && { id: `evergreen-${date}`, ...post };
}

const LINKEDIN_CLOSERS = {
  changes: 'If you use one of these, check what it does to your bill. The full dated log:',
  cheapest: 'Price is only half the choice, so test quality on your own prompts first. All models:',
  spotlight: 'Put in your own token counts to see your monthly bill:',
  compare: 'Your mix of input and output tokens changes the answer. Try your own numbers:',
  error: 'Causes, fixes and code samples:',
};

/** Seven LinkedIn posts, Monday to Sunday, for the week starting on `monday`. */
export function buildLinkedInWeek({ events = [], data, monday, site }) {
  const week = Math.floor((dayIndex(monday) + 3) / 7);
  const dates = Array.from({ length: 7 }, (_, i) => new Date(Date.parse(`${monday}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10));
  const recent = rankEvents(events.filter((e) => !e.review && dayIndex(e.date) > dayIndex(monday) - 7 && e.date <= monday));
  const recap = recent.length
    ? { kind: 'changes', head: `This week in AI API prices: ${tally(recent)}`, lines: [...recent.slice(0, 8).map(eventLine), ...(recent.length > 8 ? [`…and ${recent.length - 8} more`] : [])], link: `${site}/changes/`, tags: ['AI', 'LLM'] }
    : buildKind('spotlight', data, week * 2 + 1, site);
  const posts = [
    recap,
    buildKind('compare', data, week * 2, site),
    buildKind('cheapest', data, week * 2, site),
    buildKind('spotlight', data, week * 2, site),
    buildKind('error', data, week, site),
    buildKind('compare', data, week * 2 + 1, site),
    buildKind('cheapest', data, week * 2 + 1, site),
  ];
  return posts.map((post, i) => ({ date: dates[i], post, text: post ? linkedInText(post, monday) : '' })).filter((p) => p.post);
}

function linkedInText(post, asOf) {
  const bullets = post.kind === 'changes' ? post.lines.map((l) => (l.startsWith('…') ? l : `• ${l}`)) : post.lines;
  // These are scheduled up to six days ahead, so say when the prices were read
  const stamp = post.kind === 'error' ? '' : `\n\nList prices as of ${shortDate(asOf)}.`;
  return `${post.head}\n\n${bullets.join('\n')}${stamp}\n\n${LINKEDIN_CLOSERS[post.kind]}\n${post.link}\n\n${[...post.tags, 'Developers'].map((t) => `#${t}`).join(' ')}`;
}

/**
 * Render a post for one channel, staying inside its length limit.
 * Lines are dropped from the end (replaced by "and N more") until it fits.
 */
export function render(post, channel) {
  const limit = LIMITS[channel] ?? 300;
  const tags = channel === 'mastodon' ? `\n\n${post.tags.map((t) => `#${t}`).join(' ')}` : '';
  const build = (lines, extra) => {
    const more = extra ? `\n…and ${extra} more` : '';
    return `${post.head}\n\n${lines.join('\n')}${more}\n\n${post.link}${tags}`;
  };
  const size = (text) => [...text].length;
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
