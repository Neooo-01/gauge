import type { APIRoute } from 'astro';
import { formatMoney } from '@/config/site';
import { models, type ModelEntry } from '@/lib/datasets';

export function getStaticPaths() {
  return models.map((model) => ({
    params: { slug: model.slug },
    props: { model },
  }));
}

function escapeXml(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export const GET: APIRoute = ({ props }) => {
  const model = (props as { model: ModelEntry }).model;
  const label = model.name.length > 26 ? `${model.name.slice(0, 24)}..` : model.name;
  const value = `${formatMoney(model.inputPer1M)} in, ${formatMoney(model.outputPer1M)} out per 1M`;

  const leftWidth = Math.max(96, label.length * 6.8 + 18);
  const rightWidth = Math.max(130, value.length * 6.4 + 18);
  const totalWidth = Math.round(leftWidth + rightWidth);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="22" role="img" aria-label="${escapeXml(label)}: ${escapeXml(value)}">
  <rect width="${Math.round(leftWidth)}" height="22" rx="4" fill="#111418"/>
  <rect x="${Math.round(leftWidth) - 4}" width="${Math.round(rightWidth) + 4}" height="22" rx="4" fill="#ff5b1f"/>
  <rect x="${Math.round(leftWidth) - 4}" width="6" height="22" fill="#ff5b1f"/>
  <g fill="#f4f2ec" text-anchor="middle" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="11">
    <text x="${Math.round(leftWidth / 2)}" y="15">${escapeXml(label)}</text>
    <text x="${Math.round(leftWidth + rightWidth / 2)}" y="15" font-weight="bold" fill="#111418">${escapeXml(value)}</text>
  </g>
</svg>`;

  return new Response(svg, {
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=86400',
    },
  });
};
