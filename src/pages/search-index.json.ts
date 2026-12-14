import type { APIRoute } from 'astro';
import { models, providers, comparisons, httpErrors, pgErrors, exitCodes, nodeErrors } from '@/lib/datasets';

export const GET: APIRoute = () => {
  const index = [
    { t: 'Token counter and cost estimator', u: '/tools/token-calculator/', c: 'Tool', k: 'token counter prompt calculator' },
    { t: 'JSON formatter and CSV converter', u: '/tools/json-yaml-csv/', c: 'Tool', k: 'json lint minify csv' },
    { t: 'Cron expression builder', u: '/tools/cron-builder/', c: 'Tool', k: 'crontab schedule utc' },
    { t: 'JWT decoder', u: '/tools/jwt-decoder/', c: 'Tool', k: 'jwt token header claims' },
    { t: 'Regex tester', u: '/tools/regex-tester/', c: 'Tool', k: 'regexp capture group' },
    { t: 'cURL command builder', u: '/tools/http-curl-builder/', c: 'Tool', k: 'curl rest api header fetch' },
    { t: 'Price changes', u: '/changes/', c: 'Page', k: 'price cut drop increase new model' },
    ...providers.map((p) => ({
      t: `${p.label} pricing`,
      u: `/providers/${p.slug}/`,
      c: 'Provider',
      k: p.provider,
    })),
    ...models.map((m) => ({
      t: `${m.name} (${m.providerLabel})`,
      u: `/models/${m.slug}/`,
      c: 'Model',
      k: `${m.id} ${m.mode}`,
    })),
    ...comparisons.map((c) => ({
      t: c.title,
      u: `/compare/${c.slug}/`,
      c: 'Compare',
      k: `${c.modelA} ${c.modelB}`,
    })),
    ...httpErrors.map((h) => ({
      t: `HTTP ${h.code} ${h.phrase}`,
      u: `/errors/http/${h.slug}/`,
      c: 'HTTP',
      k: h.constant,
    })),
    ...nodeErrors.map((n) => ({
      t: `${n.code} (Node.js)`,
      u: `/errors/node/${n.slug}/`,
      c: 'Node.js',
      k: n.area,
    })),
    ...exitCodes.map((e) => ({
      t: `Exit ${e.code} ${e.name}`,
      u: `/errors/exit/${e.slug}/`,
      c: 'Exit',
      k: e.signal || '',
    })),
    ...pgErrors.map((p) => ({
      t: `PostgreSQL ${p.code} ${p.title}`,
      u: `/errors/postgres/${p.slug}/`,
      c: 'PostgreSQL',
      k: `${p.macro} ${p.conditionName}`,
    })),
  ];

  return new Response(JSON.stringify(index), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
};
