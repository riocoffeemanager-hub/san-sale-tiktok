import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeSecondsUntilDrop,
  generateTikTokCheckoutScript,
  parseTikTokShopUrl,
  validateWebhookUrl,
} from './tiktokShopLink';
import type { RealCheckoutTarget } from '../types/sniper';

test('parseTikTokShopUrl extracts productId from official TikTok Shop URLs and numeric IDs', () => {
  const fromShop = parseTikTokShopUrl(
    'https://shop.tiktok.com/view/product/1729482910482910482?region=VN'
  );
  assert.equal(fromShop.valid, true);
  assert.equal(fromShop.kind, 'product');
  assert.equal(fromShop.productId, '1729482910482910482');
  assert.equal(fromShop.canonicalUrl, 'https://shop.tiktok.com/view/product/1729482910482910482');

  const fromId = parseTikTokShopUrl('1729482910482910482');
  assert.equal(fromId.valid, true);
  assert.equal(fromId.productId, '1729482910482910482');

  const fromLive = parseTikTokShopUrl('https://www.tiktok.com/@dermacare.vn/live');
  assert.equal(fromLive.valid, true);
  assert.equal(fromLive.kind, 'live');
  assert.equal(fromLive.shopHandle, '@dermacare.vn');
});

test('parseTikTokShopUrl rejects non-TikTok hosts and non-HTTPS schemes', () => {
  const evil = parseTikTokShopUrl('https://evil.example.com/view/product/1729482910482910482');
  assert.equal(evil.valid, false);

  const httpUrl = parseTikTokShopUrl('http://shop.tiktok.com/view/product/1729482910482910482');
  assert.equal(httpUrl.valid, false);
});

test('validateWebhookUrl allows public HTTPS endpoints and blocks private/loopback SSRF targets', () => {
  const ok = validateWebhookUrl('https://hooks.example.com/services/abc');
  assert.equal(ok.valid, true);

  assert.equal(validateWebhookUrl('http://hooks.example.com/services/abc').valid, false);
  assert.equal(validateWebhookUrl('https://127.0.0.1:8080/hook').valid, false);
  assert.equal(validateWebhookUrl('https://localhost/hook').valid, false);
  assert.equal(validateWebhookUrl('https://169.254.169.254/latest/meta-data').valid, false);
  assert.equal(validateWebhookUrl('https://192.168.1.5/hook').valid, false);
});

test('computeSecondsUntilDrop calculates exact seconds until upcoming drop time', () => {
  const now = new Date(2026, 10, 29, 19, 55, 0);
  assert.equal(computeSecondsUntilDrop('20:00:00', now), 300);
  assert.equal(computeSecondsUntilDrop('invalid', now), null);
});

test('generateTikTokCheckoutScript embeds safely escaped product config and COD preference', () => {
  const target: RealCheckoutTarget = {
    id: 'rt-1',
    title: 'Quà tặng Serum "B5" 30ml',
    rawUrl: 'https://shop.tiktok.com/view/product/1729482910482910482',
    canonicalUrl: 'https://shop.tiktok.com/view/product/1729482910482910482',
    urlKind: 'product',
    productId: '1729482910482910482',
    category: 'Mỹ phẩm',
    skuKeyword: 'Bản 30ml',
    quantity: 1,
    maxPriceVnd: 1000,
    listedOriginalPrice: 420000,
    realMarketPrice: 285000,
    dropTime: '20:00:00',
    buyerNote: 'Giao giờ hành chính',
    status: 'armed',
    createdAt: '2026-11-29T19:50:00.000Z',
  };

  const script = generateTikTokCheckoutScript(target, {
    preferCod: true,
    autoSubmitOrder: false,
    tiktokAccountHandle: '@hoangnam.deals',
  });

  assert.match(script, /==UserScript==/);
  assert.match(script, /"productId": "1729482910482910482"/);
  assert.match(script, /"maxPriceVnd": 1000/);
  assert.match(script, /"preferCod": true/);
  assert.match(script, /thanh toán khi nhận hàng/i);
});
