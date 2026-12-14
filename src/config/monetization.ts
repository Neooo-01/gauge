/**
 * Revenue switches. Everything is driven by build-time environment variables
 * (GitHub Actions "Variables"), so turning a source on never needs a code edit.
 *
 * Ads:        PUBLIC_AD_PROVIDER = adsense | ethicalads | carbon | none
 * Affiliates: AFF_<ID>_URL = your full referral link from the partner dashboard.
 *             An offer is only shown once its URL is set: no placeholder links.
 */

export type AdProvider = 'ethicalads' | 'adsense' | 'carbon' | 'none';
export type OfferCategory = 'gpu' | 'llm-api' | 'hosting' | 'database';
export type PageContext = 'model' | 'compare' | 'http' | 'postgres' | 'exit' | 'node' | 'tool' | 'changes';

export interface AffiliateOffer {
  id: string;
  category: OfferCategory;
  name: string;
  pitch: string;
  cta: string;
  envKey: string;
}

const env: Record<string, string | undefined> = (typeof process !== 'undefined' && process.env) || {};

const adProvider = (env.PUBLIC_AD_PROVIDER || 'none').toLowerCase() as AdProvider;

export const MONETIZATION = {
  adProvider,
  ethicalAdsPublisherId: env.PUBLIC_ETHICALADS_ID || '',
  adsenseClientId: env.PUBLIC_ADSENSE_CLIENT || '',
  adsenseSlotId: env.PUBLIC_ADSENSE_SLOT || '',
  carbonServeUrl: env.PUBLIC_CARBON_SERVE || '',
  cfAnalyticsToken: env.PUBLIC_CF_ANALYTICS_TOKEN || '',
} as const;

export const AFFILIATE_OFFERS: AffiliateOffer[] = [
  {
    id: 'runpod',
    category: 'gpu',
    name: 'RunPod',
    pitch: 'Run open-weight models on rented GPUs by the second. Often cheaper than per-token APIs at steady volume.',
    cta: 'See GPU prices',
    envKey: 'AFF_RUNPOD_URL',
  },
  {
    id: 'novita',
    category: 'llm-api',
    name: 'Novita AI',
    pitch: 'One API for Llama, DeepSeek, Qwen and other open models, billed per token.',
    cta: 'Compare their rates',
    envKey: 'AFF_NOVITA_URL',
  },
  {
    id: 'vastai',
    category: 'gpu',
    name: 'Vast.ai',
    pitch: 'A marketplace of spare GPUs. The cheapest way to batch-process large jobs.',
    cta: 'Browse GPUs',
    envKey: 'AFF_VASTAI_URL',
  },
  {
    id: 'digitalocean',
    category: 'hosting',
    name: 'DigitalOcean',
    pitch: 'Managed Postgres, app hosting and GPU droplets with flat monthly pricing.',
    cta: 'Start with free credit',
    envKey: 'AFF_DIGITALOCEAN_URL',
  },
  {
    id: 'cloudways',
    category: 'hosting',
    name: 'Cloudways',
    pitch: 'Managed servers on DigitalOcean, AWS or Google Cloud without doing the ops yourself.',
    cta: 'Try it free',
    envKey: 'AFF_CLOUDWAYS_URL',
  },
  {
    id: 'vultr',
    category: 'hosting',
    name: 'Vultr',
    pitch: 'Cloud servers, managed databases and cloud GPUs in 30+ regions.',
    cta: 'Get started',
    envKey: 'AFF_VULTR_URL',
  },
  {
    id: 'maxcloudon',
    category: 'gpu',
    name: 'MaxCloudON',
    pitch: 'Dedicated GPU servers on monthly plans for inference that runs all day.',
    cta: 'See plans',
    envKey: 'AFF_MAXCLOUDON_URL',
  },
];

const CONTEXT_PRIORITY: Record<PageContext, OfferCategory[]> = {
  model: ['llm-api', 'gpu'],
  compare: ['llm-api', 'gpu'],
  changes: ['llm-api', 'gpu'],
  tool: ['llm-api', 'gpu', 'hosting'],
  http: ['hosting'],
  postgres: ['database', 'hosting'],
  exit: ['hosting', 'gpu'],
  node: ['hosting', 'llm-api'],
};

/** The partner link for an offer, or null when the owner has not set one. */
export function offerUrl(offer: AffiliateOffer, campaign: string, source = env): string | null {
  const raw = (source[offer.envKey] || '').trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (!url.searchParams.has('utm_source')) {
      url.searchParams.set('utm_source', 'gauge');
      url.searchParams.set('utm_campaign', campaign);
    }
    return url.toString();
  } catch {
    return null;
  }
}

/** Configured offers that fit a page, best fit first. */
export function pickOffers(context: PageContext, campaign: string, limit = 2, source = env) {
  const cats = CONTEXT_PRIORITY[context];
  return AFFILIATE_OFFERS.filter((o) => cats.includes(o.category))
    .sort((a, b) => cats.indexOf(a.category) - cats.indexOf(b.category))
    .map((o) => ({ offer: o, url: offerUrl(o, campaign, source) }))
    .filter((x): x is { offer: AffiliateOffer; url: string } => Boolean(x.url))
    .slice(0, limit);
}

export function adsEnabled(): boolean {
  const m = MONETIZATION;
  return (
    (m.adProvider === 'adsense' && Boolean(m.adsenseClientId)) ||
    (m.adProvider === 'ethicalads' && Boolean(m.ethicalAdsPublisherId)) ||
    (m.adProvider === 'carbon' && Boolean(m.carbonServeUrl))
  );
}
