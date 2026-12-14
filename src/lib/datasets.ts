import modelsData from '@/data/generated/models.json';
import providersData from '@/data/generated/providers.json';
import comparisonsData from '@/data/generated/comparisons.json';
import httpErrorsData from '@/data/generated/http_errors.json';
import pgErrorsData from '@/data/generated/pg_errors.json';
import exitCodesData from '@/data/generated/exit_codes.json';
import nodeErrorsData from '@/data/generated/node_errors.json';
import statsData from '@/data/generated/stats.json';

export interface CheaperAlt {
  slug: string;
  name: string;
  providerLabel: string;
  blendedPer1M: number;
  savingsPct: number;
}

export interface ModelEntry {
  id: string;
  slug: string;
  name: string;
  provider: string;
  providerLabel: string;
  providerWebsite: string;
  mode: string;
  inputPer1M: number;
  outputPer1M: number;
  blendedPer1M: number;
  cacheReadPer1M: number | null;
  cacheWritePer1M: number | null;
  batchInputPer1M: number | null;
  batchOutputPer1M: number | null;
  maxInputTokens: number;
  maxOutputTokens: number;
  rpm: number | null;
  tpm: number | null;
  modalities: string[];
  capabilities: string[];
  deprecationDate: string | null;
  successorModel: string | null;
  cheaperAlternatives: CheaperAlt[];
}

export interface ProviderEntry {
  slug: string;
  provider: string;
  label: string;
  website: string;
  modelCount: number;
  cheapestModel: { slug: string; name: string; blendedPer1M: number };
  maxContextTokens: number;
}

export interface ComparisonEntry {
  slug: string;
  title: string;
  modelA: string;
  modelB: string;
}

export interface HttpErrorEntry {
  code: number;
  slug: string;
  phrase: string;
  constant: string;
  category: string;
  categoryLabel: string;
  retryable: boolean;
  description: string;
  commonCause: string;
  recommendedFix: string;
  isDeprecated: boolean;
  specTitle: string;
  specHref: string;
}

export interface PgErrorEntry {
  code: string;
  slug: string;
  classCode: string;
  className: string;
  severity: string;
  macro: string;
  conditionName: string;
  title: string;
  recommendedFix: string;
}

export interface ExitCodeEntry {
  code: number;
  slug: string;
  name: string;
  signal: string | null;
  summary: string;
  cause: string;
  fix: string;
}

export interface NodeErrorEntry {
  code: string;
  slug: string;
  group: 'node' | 'system' | 'tls';
  area: string;
  summary: string;
  details: string[];
  cause: string;
  fix: string;
  family: string;
  curated: boolean;
  deprecated: boolean;
}

export const models = modelsData as ModelEntry[];
export const providers = providersData as ProviderEntry[];
export const comparisons = comparisonsData as ComparisonEntry[];
export const httpErrors = httpErrorsData as HttpErrorEntry[];
export const pgErrors = pgErrorsData as PgErrorEntry[];
export const exitCodes = exitCodesData as ExitCodeEntry[];
export const nodeErrors = nodeErrorsData as NodeErrorEntry[];
export const stats = statsData;

export const modelBySlug = new Map<string, ModelEntry>(models.map((m) => [m.slug, m]));

import priceHistoryData from '@/data/history/prices.json';
import changesData from '@/data/history/changes.json';

export type PricePoint = [string, number, number];

export interface PriceEvent {
  date: string;
  type: 'price' | 'new' | 'removed';
  slug: string;
  name: string;
  provider: string;
  providerLabel: string;
  inputOld?: number;
  inputNew?: number;
  outputOld?: number;
  outputNew?: number;
  changePct?: number;
  review?: boolean;
}

const history = priceHistoryData as unknown as { startedAt: string; updatedAt: string; series: Record<string, PricePoint[]> };

export const historyStartedAt = history.startedAt;
export const priceEvents = (changesData as { events: PriceEvent[] }).events;

const liveSlugs = new Set(models.map((m) => m.slug));
/** Link for a price event: the model page while it is listed, otherwise the change log. */
export const eventHref = (e: PriceEvent) => (liveSlugs.has(e.slug) ? `/models/${e.slug}/` : '/changes/');

export function priceSeries(slug: string): PricePoint[] {
  return history.series[slug] ?? [];
}

export function providerSlug(provider: string): string {
  return provider.replace(/_/g, '-');
}

const version = (name: string) => parseFloat(name.match(/\b\d{1,2}(\.\d+)?\b/)?.[0] ?? '0');

/** A short list of well-known chat models, a few per major provider. */
export function featuredModels(perProvider = 2): ModelEntry[] {
  const order = ['anthropic', 'openai', 'gemini', 'deepseek', 'xai', 'mistral'];
  const out: ModelEntry[] = [];
  for (const p of order) {
    const pool = models
      .filter((m) => m.provider === p && m.mode === 'chat' && m.inputPer1M > 0 && m.outputPer1M > 0 && !m.deprecationDate)
      .filter((m) => !/(preview|exp|latest|audio|search|realtime|tts|vision|cyber|healthcare|law|customtools|computer|mythos|fable|luna|terra|sol|astra|rosalind|argon|carbon|neon|hydrogen|robotics|genie|omni|build)/i.test(m.name))
      .sort((a, b) => version(b.name) - version(a.name) || a.name.length - b.name.length);
    out.push(...pool.slice(0, perProvider));
  }
  return out;
}
