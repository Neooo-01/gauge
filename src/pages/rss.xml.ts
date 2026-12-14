import type { APIRoute } from 'astro';
import { SITE, siteUrl, formatMoney, formatPct } from '@/config/site';
import { priceEvents, stats, eventHref } from '@/lib/datasets';

function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function eventTitle(e: (typeof priceEvents)[number]): string {
  if (e.type === 'price') return `${e.name} price ${(e.changePct ?? 0) < 0 ? 'cut' : 'raised'} ${formatPct(e.changePct ?? 0)}`;
  if (e.type === 'new') return `New: ${e.name} (${e.providerLabel})`;
  return `Retired: ${e.name} (${e.providerLabel})`;
}

export const GET: APIRoute = () => {
  const events = priceEvents.filter((e) => !e.review).slice(0, 60);
  const items = events.map((e) => {
    const link = siteUrl(eventHref(e));
    const desc =
      e.type === 'price'
        ? `Input ${formatMoney(e.inputOld ?? 0)} to ${formatMoney(e.inputNew ?? 0)}, output ${formatMoney(e.outputOld ?? 0)} to ${formatMoney(e.outputNew ?? 0)} per 1M tokens.`
        : e.type === 'new'
          ? `${formatMoney(e.inputNew ?? 0)} input, ${formatMoney(e.outputNew ?? 0)} output per 1M tokens.`
          : `${e.providerLabel} no longer lists ${e.name}.`;
    return `<item>
      <title>${escapeXml(eventTitle(e))}</title>
      <link>${escapeXml(link)}</link>
      <guid isPermaLink="false">${escapeXml(`${e.date}-${e.type}-${e.slug}`)}</guid>
      <pubDate>${new Date(e.date + 'T06:00:00Z').toUTCString()}</pubDate>
      <description>${escapeXml(desc)}</description>
    </item>`;
  });

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(`${SITE.name}: AI API price changes`)}</title>
    <link>${escapeXml(siteUrl('/changes/'))}</link>
    <atom:link href="${escapeXml(siteUrl('/rss.xml'))}" rel="self" type="application/rss+xml" />
    <description>Daily log of AI model price cuts, increases, launches and retirements.</description>
    <lastBuildDate>${new Date(stats.syncedAt).toUTCString()}</lastBuildDate>
    ${items.join('\n    ')}
  </channel>
</rss>`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
