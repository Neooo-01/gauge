import test from 'node:test';
import assert from 'node:assert/strict';
import { AFFILIATE_OFFERS, offerUrl, pickOffers } from '../src/config/monetization.ts';

test('no partner link is shown until its referral URL is configured', () => {
  assert.deepEqual(pickOffers('model', 'c', 2, {}), []);
});

test('configured offers are tagged and picked by page context', () => {
  const env = { AFF_RUNPOD_URL: 'https://runpod.io?ref=abc', AFF_DIGITALOCEAN_URL: 'https://m.do.co/c/xyz' };
  const model = pickOffers('model', 'model-x', 2, env);
  assert.deepEqual(model.map((o) => o.offer.id), ['runpod']);
  const url = new URL(model[0].url);
  assert.equal(url.searchParams.get('ref'), 'abc');
  assert.equal(url.searchParams.get('utm_campaign'), 'model-x');
  assert.deepEqual(pickOffers('postgres', 'pg', 2, env).map((o) => o.offer.id), ['digitalocean']);
});

test('broken referral URLs are ignored, existing utm tags are kept', () => {
  const offer = AFFILIATE_OFFERS[0];
  assert.equal(offerUrl(offer, 'c', { [offer.envKey]: 'not a url' }), null);
  assert.equal(offerUrl(offer, 'c', { [offer.envKey]: 'https://x.test/?utm_source=mine' }), 'https://x.test/?utm_source=mine');
});

test('every offer has an env key and copy', () => {
  for (const o of AFFILIATE_OFFERS) {
    assert.match(o.envKey, /^AFF_[A-Z]+_URL$/);
    assert.ok(o.pitch.length > 20 && o.cta.length > 3);
  }
});
