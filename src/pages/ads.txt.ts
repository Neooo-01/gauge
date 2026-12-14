import type { APIRoute } from 'astro';
import { MONETIZATION } from '@/config/monetization';

// AdSense needs ads.txt to pay out at full rate. Publisher id comes from PUBLIC_ADSENSE_CLIENT.
export const GET: APIRoute = () => {
  const pub = MONETIZATION.adsenseClientId.replace(/^ca-/, '');
  const body = pub ? `google.com, ${pub}, DIRECT, f08c47fec0942fa0\n` : '# No ad network configured yet\n';
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
