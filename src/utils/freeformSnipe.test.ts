import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_FREEFORM_SNIPE_CONFIG,
  evaluateFreeformCeilingSnipe,
  generateUniversalFreeformScript,
  isAppreciationGiftOrDeal,
  sanitizeFreeformConfig,
} from './freeformSnipe';

test('isAppreciationGiftOrDeal detects Vietnamese appreciation gifts, 1k/9k deals, and <=19k pricing', () => {
  assert.equal(isAppreciationGiftOrDeal('Quà Tri Ân Khách Hàng — Son dưỡng môi', 45000), true);
  assert.equal(isAppreciationGiftOrDeal('Deal 1k giờ vàng tặng khách', 1000), true);
  assert.equal(isAppreciationGiftOrDeal('Bông tẩy trang mini', 9000), true);
  assert.equal(isAppreciationGiftOrDeal('Kem chống nắng bản thường 50ml', 280000), false);
});

test('evaluateFreeformCeilingSnipe enforces price ceiling, mode filter, vault lock, and session cap', () => {
  const baseConfig = {
    ...DEFAULT_FREEFORM_SNIPE_CONFIG,
    enabled: true,
    mode: 'tri_an_only' as const,
    maxPriceVnd: 49000,
    maxOrdersPerSession: 2,
  };

  // Appreciation gift <= 49k -> eligible
  const giftOk = evaluateFreeformCeilingSnipe(
    { title: 'Quà tri ân khách hàng 29k', livePrice: 29000, sniped: false, stockRemaining: 5 },
    baseConfig,
    true,
    0
  );
  assert.equal(giftOk.eligible, true);
  assert.equal(giftOk.matchedAppreciation, true);

  // Regular product 35k (no appreciation keyword, > 19k) under tri_an_only -> skipped
  const regularUnderTriAn = evaluateFreeformCeilingSnipe(
    { title: 'Ốp lưng silicon trong suốt', livePrice: 35000, sniped: false, stockRemaining: 10 },
    baseConfig,
    true,
    0
  );
  assert.equal(regularUnderTriAn.eligible, false);

  // Same regular product 35k under freeform_any mode <= 49k -> eligible!
  const regularUnderFreeform = evaluateFreeformCeilingSnipe(
    { title: 'Ốp lưng silicon trong suốt', livePrice: 35000, sniped: false, stockRemaining: 10 },
    { ...baseConfig, mode: 'freeform_any' },
    true,
    0
  );
  assert.equal(regularUnderFreeform.eligible, true);

  // Price exceeds ceiling -> blocked
  const overCeiling = evaluateFreeformCeilingSnipe(
    { title: 'Quà tri ân hộp quà lớn', livePrice: 89000, sniped: false, stockRemaining: 5 },
    baseConfig,
    true,
    0
  );
  assert.equal(overCeiling.eligible, false);

  // Session order limit reached -> blocked
  const capReached = evaluateFreeformCeilingSnipe(
    { title: 'Quà tri ân 1k', livePrice: 1000, sniped: false, stockRemaining: 5 },
    baseConfig,
    true,
    2
  );
  assert.equal(capReached.eligible, false);

  // Vault locked -> blocked
  const vaultLocked = evaluateFreeformCeilingSnipe(
    { title: 'Quà tri ân 1k', livePrice: 1000, sniped: false, stockRemaining: 5 },
    baseConfig,
    false,
    0
  );
  assert.equal(vaultLocked.eligible, false);
});

test('sanitizeFreeformConfig validates bounds and rejects invalid modes or prices', () => {
  const ok = sanitizeFreeformConfig({
    enabled: true,
    mode: 'freeform_any',
    maxPriceVnd: 19000.6,
    maxOrdersPerSession: 4,
    preferCod: true,
    autoSubmitOrder: false,
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.config?.maxPriceVnd, 19001);
  assert.equal(ok.config?.mode, 'freeform_any');

  assert.equal(sanitizeFreeformConfig({ mode: 'bad_mode', maxPriceVnd: 10000 }).valid, false);
  assert.equal(sanitizeFreeformConfig({ mode: 'tri_an_only', maxPriceVnd: -500 }).valid, false);
  assert.equal(sanitizeFreeformConfig({ mode: 'tri_an_only', maxPriceVnd: 999999999 }).valid, false);
  assert.equal(sanitizeFreeformConfig({ mode: 'tri_an_only', maxPriceVnd: 10000, maxOrdersPerSession: 50 }).valid, false);
});

test('generateUniversalFreeformScript embeds live config sync, ceiling price, debounce, and COD bridge', () => {
  const script = generateUniversalFreeformScript({
    config: {
      ...DEFAULT_FREEFORM_SNIPE_CONFIG,
      enabled: true,
      mode: 'freeform_any',
      maxPriceVnd: 19000,
      maxOrdersPerSession: 5,
    },
    tiktokAccountHandle: '@minhanh.sanlive',
    configUrl: 'https://example.run.app/api/tiktok/freeform-config',
    ingestUrl: 'https://example.run.app/api/tiktok/ingest-live-deal',
    bridgeToken: 'brg_live_abc123',
  });

  assert.match(script, /==UserScript==/);
  assert.match(script, /"maxPriceVnd": 19000/);
  assert.match(script, /"mode": "freeform_any"/);
  assert.match(script, /"configUrl": "https:\/\/example\.run\.app\/api\/tiktok\/freeform-config"/);
  assert.match(script, /"bridgeToken": "brg_live_abc123"/);
  assert.match(script, /syncConfigFromApp/);
  assert.match(script, /enqueueBridgePush/);
  assert.match(script, /scheduleDebouncedScan/);
});
