const rawUrl = (import.meta.env.SITE as string | undefined) || 'https://gaugeai.pages.dev';

export const SITE = {
  name: 'Gauge',
  tagline: 'AI API prices, cost calculators and error fixes',
  description:
    'Live prices for 400 AI models with monthly cost calculators, side-by-side comparisons, a daily price-change log, and plain-English fixes for HTTP, PostgreSQL and exit-code errors.',
  url: rawUrl.replace(/\/+$/, ''),
} as const;

/** Absolute URL on this site for a root-relative path. */
export function siteUrl(path = '/'): string {
  return new URL(path, SITE.url + '/').toString();
}

export function formatMoney(usd: number): string {
  if (!Number.isFinite(usd) || usd === 0) return '$0.00';
  const abs = Math.abs(usd);
  const sign = usd < 0 ? '-' : '';
  if (abs < 0.0001) return `${sign}$${abs.toFixed(6)}`;
  if (abs < 0.01) return `${sign}$${abs.toFixed(4)}`;
  if (abs < 10) return `${sign}$${abs.toFixed(2)}`;
  return `${sign}$${abs.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatTokens(tokens: number): string {
  if (!tokens || tokens <= 0) return 'n/a';
  if (tokens >= 1_000_000) {
    const m = tokens / 1_000_000;
    return `${Number.isInteger(m) ? m : m.toFixed(1)}M`;
  }
  if (tokens >= 1_000) {
    const k = tokens / 1_000;
    return `${Number.isInteger(k) ? k : k.toFixed(0)}K`;
  }
  return tokens.toLocaleString('en-US');
}

export function formatPct(pct: number): string {
  const r = Math.round(pct * 10) / 10;
  return `${r > 0 ? '+' : ''}${r}%`;
}

const MODE_LABELS: Record<string, string> = {
  chat: 'Chat',
  responses: 'Responses API',
  embedding: 'Embeddings',
  audio_transcription: 'Transcription',
  audio_speech: 'Text to speech',
  realtime: 'Realtime',
};

export function modeLabel(mode: string): string {
  return MODE_LABELS[mode] || mode;
}
