import type { APIRoute } from 'astro';
import { SITE, siteUrl, formatMoney } from '@/config/site';
import { models, providers, stats, featuredModels } from '@/lib/datasets';

export const GET: APIRoute = () => {
  const lines = [
    `# ${SITE.name}`,
    `> ${SITE.description}`,
    '',
    `Prices last checked: ${stats.syncedAt}`,
    '',
    '## Main pages',
    `- [All model prices](${siteUrl('/models/')}): ${models.length} models, price per 1M input and output tokens`,
    `- [Price change log](${siteUrl('/changes/')}): daily record of price cuts, increases, launches and retirements`,
    `- [Model comparisons](${siteUrl('/compare/')}): ${stats.counts.comparisons} side-by-side cost breakdowns`,
    `- [Error lookup](${siteUrl('/errors/')}): HTTP status codes, Node.js error codes, PostgreSQL SQLSTATE codes, exit codes`,
    `- [Tools](${siteUrl('/tools/')}): token counter, JSON, cron, JWT, regex, cURL`,
    '',
    '## Providers',
    ...providers.map((p) => `- [${p.label}](${siteUrl(`/providers/${p.slug}/`)}): ${p.modelCount} models`),
    '',
    '## Popular models',
    ...featuredModels(3).map((m) => `- [${m.name}](${siteUrl(`/models/${m.slug}/`)}): ${formatMoney(m.inputPer1M)} input, ${formatMoney(m.outputPer1M)} output per 1M tokens (${m.providerLabel})`),
  ];
  return new Response(lines.join('\n') + '\n', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
