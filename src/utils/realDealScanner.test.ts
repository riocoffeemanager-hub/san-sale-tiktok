import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractPublicTikTokMeta,
  parseGroundedRealDealsJson,
  sanitizeIngestedLiveDeal,
} from './realDealScanner';

test('extractPublicTikTokMeta extracts og:title, og:image, live status, and price safely', () => {
  const html = `
    <html>
      <head>
        <meta property="og:title" content="Cocoon Vietnam is LIVE - TikTok" />
        <meta property="og:image" content="https://p16-sign-sg.tiktokcdn.com/thumb.jpg" />
      </head>
      <body>{"isLive":true,"price":"145000"}</body>
    </html>
  `;
  const meta = extractPublicTikTokMeta(html, 200);
  assert.equal(meta.reachable, true);
  assert.equal(meta.isLikelyLive, true);
  assert.equal(meta.pageTitle, 'Cocoon Vietnam is LIVE - TikTok');
  assert.equal(meta.ogImage, 'https://p16-sign-sg.tiktokcdn.com/thumb.jpg');
  assert.equal(meta.detectedPriceVnd, 145000);
});

test('extractPublicTikTokMeta rejects non-HTTPS og:image URLs', () => {
  const html = `<meta property="og:image" content="javascript:alert(1)" />`;
  const meta = extractPublicTikTokMeta(html, 200);
  assert.equal(meta.ogImage, null);
});

test('parseGroundedRealDealsJson parses fenced JSON, filters invalid URLs, and attaches real sources', () => {
  const raw = '```json\n' + JSON.stringify({
    deals: [
      {
        title: 'Nước tẩy trang bí đao Cocoon 500ml',
        shopName: 'Cocoon Vietnam Official',
        category: 'Mỹ phẩm',
        livePrice: 149000,
        listedOriginalPrice: 295000,
        realMarketPrice: 265000,
        shippingFee: 0,
        productUrl: 'https://shop.tiktok.com/view/product/1729482910482910482',
        marketSources: ['Hasaki (265.000đ)', 'Shopee Mall (270.000đ)'],
      },
      {
        title: 'Bad item with javascript url',
        livePrice: 1000,
        realMarketPrice: 100000,
        productUrl: 'javascript:alert(1)',
      },
      {
        title: 'Invalid zero market price',
        livePrice: 1000,
        realMarketPrice: 0,
      },
    ],
  }) + '\n```';

  const deals = parseGroundedRealDealsJson(
    raw,
    [
      { title: 'Hasaki.vn', uri: 'https://hasaki.vn/san-pham/nuoc-tay-trang-cocoon.html' },
      { title: 'Unsafe', uri: 'javascript:void(0)' },
    ],
    {
      id: 'ch-cocoon',
      shopName: 'Cocoon Vietnam',
      handle: '@cocoonvietnam',
      canonicalUrl: 'https://www.tiktok.com/@cocoonvietnam/live',
    }
  );

  assert.equal(deals.length, 2);
  assert.equal(deals[0].title, 'Nước tẩy trang bí đao Cocoon 500ml');
  assert.equal(deals[0].livePrice, 149000);
  assert.equal(deals[0].realMarketPrice, 265000);
  assert.equal(deals[0].sourceLinks?.length, 1);
  assert.equal(deals[0].sourceLinks?.[0].uri, 'https://hasaki.vn/san-pham/nuoc-tay-trang-cocoon.html');
  assert.equal(deals[1].productUrl, 'https://www.tiktok.com/@cocoonvietnam/live');
});

test('sanitizeIngestedLiveDeal validates TikTok Shop URLs and rejects unsafe inputs', () => {
  const valid = sanitizeIngestedLiveDeal({
    channelHandle: '@cocoonvietnam',
    title: 'Quà tặng Nước Tẩy Trang 140ml Deal 1k',
    livePrice: 1000,
    listedOriginalPrice: 145000,
    realMarketPrice: 135000,
    productUrl: 'https://shop.tiktok.com/view/product/1729482910482910482',
  });
  assert.equal(valid.valid, true);
  assert.equal(valid.deal?.channelHandle, '@cocoonvietnam');
  assert.equal(valid.deal?.productUrl, 'https://shop.tiktok.com/view/product/1729482910482910482');

  const badUrl = sanitizeIngestedLiveDeal({
    channelHandle: '@cocoonvietnam',
    title: 'Sản phẩm test',
    livePrice: 1000,
    productUrl: 'https://evil.example.com/phish',
  });
  assert.equal(badUrl.valid, false);
});
