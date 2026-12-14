/**
 * Senders for the channels that have a free posting API.
 * Each returns { ok: true, url } or { ok: false, error }. Credentials come from .env only.
 */

export const API_CHANNELS = ['bluesky', 'mastodon', 'telegram'];

export function channelConfigured(channel, env) {
  if (channel === 'bluesky') return Boolean(env.BLUESKY_HANDLE && env.BLUESKY_APP_PASSWORD);
  if (channel === 'mastodon') return Boolean(env.MASTODON_INSTANCE && env.MASTODON_TOKEN);
  if (channel === 'telegram') return Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID);
  return false;
}

/** Byte ranges of every URL in the text, so Bluesky renders them as links. */
export function linkFacets(text) {
  const enc = new TextEncoder();
  const facets = [];
  const re = /https?:\/\/[^\s)]+/g;
  let m;
  while ((m = re.exec(text))) {
    const byteStart = enc.encode(text.slice(0, m.index)).length;
    const byteEnd = byteStart + enc.encode(m[0]).length;
    facets.push({ index: { byteStart, byteEnd }, features: [{ $type: 'app.bsky.richtext.facet#link', uri: m[0] }] });
  }
  return facets;
}

async function readError(res) {
  const body = await res.text().catch(() => '');
  return `${res.status} ${res.statusText}${body ? `: ${body.slice(0, 200)}` : ''}`;
}

export async function sendBluesky(text, env, fetchImpl = fetch) {
  const service = env.BLUESKY_SERVICE || 'https://bsky.social';
  const login = await fetchImpl(`${service}/xrpc/com.atproto.server.createSession`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: env.BLUESKY_HANDLE, password: env.BLUESKY_APP_PASSWORD }),
  });
  if (!login.ok) return { ok: false, error: `Bluesky sign-in failed (${await readError(login)})` };
  const { accessJwt, did, handle } = await login.json();
  const res = await fetchImpl(`${service}/xrpc/com.atproto.repo.createRecord`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessJwt}` },
    body: JSON.stringify({
      repo: did,
      collection: 'app.bsky.feed.post',
      record: { $type: 'app.bsky.feed.post', text, facets: linkFacets(text), createdAt: new Date().toISOString(), langs: ['en'] },
    }),
  });
  if (!res.ok) return { ok: false, error: `Bluesky post failed (${await readError(res)})` };
  const { uri } = await res.json();
  const rkey = String(uri).split('/').pop();
  return { ok: true, url: `https://bsky.app/profile/${handle || env.BLUESKY_HANDLE}/post/${rkey}` };
}

export async function sendMastodon(text, env, fetchImpl = fetch, idempotencyKey = '') {
  const base = env.MASTODON_INSTANCE.replace(/\/+$/, '');
  const res = await fetchImpl(`${base}/api/v1/statuses`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.MASTODON_TOKEN}`,
      ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
    },
    body: JSON.stringify({ status: text, visibility: 'public', language: 'en' }),
  });
  if (!res.ok) return { ok: false, error: `Mastodon post failed (${await readError(res)})` };
  const json = await res.json();
  return { ok: true, url: json.url };
}

export async function sendTelegram(text, env, fetchImpl = fetch) {
  const res = await fetchImpl(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text, disable_web_page_preview: false }),
  });
  if (!res.ok) return { ok: false, error: `Telegram send failed (${await readError(res)})` };
  const json = await res.json();
  const chat = String(env.TELEGRAM_CHAT_ID);
  const url = chat.startsWith('@') ? `https://t.me/${chat.slice(1)}/${json.result?.message_id}` : '';
  return { ok: true, url };
}

export async function sendTo(channel, text, env, opts = {}) {
  const fetchImpl = opts.fetchImpl || fetch;
  try {
    if (channel === 'bluesky') return await sendBluesky(text, env, fetchImpl);
    if (channel === 'mastodon') return await sendMastodon(text, env, fetchImpl, opts.idempotencyKey);
    if (channel === 'telegram') return await sendTelegram(text, env, fetchImpl);
    return { ok: false, error: `No API sender for ${channel}` };
  } catch (err) {
    return { ok: false, error: `${channel}: ${err.message}` };
  }
}

/** Compose links for channels without a free API: one click opens the post, ready to publish. */
export function composeUrl(channel, text) {
  if (channel === 'x') return `https://x.com/intent/post?text=${encodeURIComponent(text)}`;
  if (channel === 'linkedin') return `https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(text)}`;
  return '';
}
