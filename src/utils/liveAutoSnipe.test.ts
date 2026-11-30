import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateThresholdAutoSnipe,
  generateLiveRoomAutoSnipeScript,
  parseLiveChannelInput,
} from './liveAutoSnipe';
import { analyzeDeal } from './dealAnalyzer';
import type { LiveDeal, SniperSettings } from '../types/sniper';
import { MARKET_BENCHMARKS } from '../data/seedData';

const baseSettings: SniperSettings = {
  autoCheckoutEnabled: true,
  defaultPaymentMethod: 'COD',
  preferCodForGifts: true,
  autoSnipeGiftOnly: false,
  minRealDiscountPct: 50,
  maxAutoOrderBudget: 350000,
  blockFakeSales: true,
  prewarmAddressAndCarrier: true,
  skipUpsellDialogs: true,
  autoApplyFreeship: true,
  keepAliveSession: true,
  soundAlertEnabled: false,
  autoLockMinutes: 15,
};

test('parseLiveChannelInput accepts @handle, bare username, and official TikTok Live URLs', () => {
  const fromHandle = parseLiveChannelInput('@Cocoon.Official');
  assert.equal(fromHandle.valid, true);
  assert.equal(fromHandle.handle, '@cocoon.official');
  assert.equal(fromHandle.liveUrl, 'https://www.tiktok.com/@cocoon.official/live');

  const fromBare = parseLiveChannelInput('dermacare_vn');
  assert.equal(fromBare.valid, true);
  assert.equal(fromBare.handle, '@dermacare_vn');

  const fromUrl = parseLiveChannelInput('https://www.tiktok.com/@soundpulse.live/live?enter_from=share');
  assert.equal(fromUrl.valid, true);
  assert.equal(fromUrl.handle, '@soundpulse.live');
  assert.equal(fromUrl.liveUrl, 'https://www.tiktok.com/@soundpulse.live/live');
});

test('parseLiveChannelInput rejects non-TikTok hosts, non-HTTPS URLs, and malformed handles', () => {
  assert.equal(parseLiveChannelInput('').valid, false);
  assert.equal(parseLiveChannelInput('https://evil.example.com/@shop/live').valid, false);
  assert.equal(parseLiveChannelInput('http://www.tiktok.com/@shop/live').valid, false);
  assert.equal(parseLiveChannelInput('https://www.tiktok.com/explore').valid, false);
  assert.equal(parseLiveChannelInput('invalid handle!').valid, false);
});

test('evaluateThresholdAutoSnipe triggers strictly when realDiscountPct > minRealDiscountPct and blocks fake sales', () => {
  const makeDeal = (livePrice: number, realMarketPrice: number, listedOriginalPrice: number): LiveDeal => ({
    id: 'deal-test',
    channelId: 'ch-target',
    shopName: 'Cocoon Official',
    shopHandle: '@cocoon.official',
    title: 'Serum Phục Hồi Da 30ml',
    category: 'Mỹ phẩm',
    livePrice,
    listedOriginalPrice,
    realMarketPrice,
    shippingFee: 0,
    marketSources: ['Shopee Mall'],
    stockRemaining: 5,
    stockTotal: 20,
    expiresInSec: 90,
    droppedAt: new Date().toISOString(),
    sniped: false,
  });

  // 55% real discount vs 50% threshold -> eligible
  const deal55 = makeDeal(90000, 200000, 350000);
  const res55 = evaluateThresholdAutoSnipe(deal55, analyzeDeal(deal55), baseSettings, true, 'ch-target');
  assert.equal(res55.eligible, true);
  assert.equal(res55.meetsDiscountThreshold, true);

  // Exactly 50% real discount vs > 50% threshold -> skipped
  const deal50 = makeDeal(100000, 200000, 350000);
  const res50 = evaluateThresholdAutoSnipe(deal50, analyzeDeal(deal50), baseSettings, true, 'ch-target');
  assert.equal(res50.eligible, false);
  assert.equal(res50.meetsDiscountThreshold, false);

  // 25% real discount with user threshold lowered to 20% -> eligible even though verdict is 'fair'
  const deal25 = makeDeal(150000, 200000, 250000);
  const res25 = evaluateThresholdAutoSnipe(
    deal25,
    analyzeDeal(deal25),
    { ...baseSettings, minRealDiscountPct: 20 },
    true,
    'ch-target'
  );
  assert.equal(res25.eligible, true);

  // Inflated fake sale (claimed 70% off, actual 0% off) -> blocked
  const fakeDeal = makeDeal(210000, 200000, 700000);
  const resFake = evaluateThresholdAutoSnipe(fakeDeal, analyzeDeal(fakeDeal), baseSettings, true, 'ch-target');
  assert.equal(resFake.eligible, false);

  // Different channel when locked to ch-target -> skipped
  const otherChDeal = { ...deal55, channelId: 'ch-other' };
  const resOther = evaluateThresholdAutoSnipe(otherChDeal, analyzeDeal(otherChDeal), baseSettings, true, 'ch-target');
  assert.equal(resOther.eligible, false);
});

test('generateLiveRoomAutoSnipeScript embeds channel, account, threshold, bridge endpoint, and COD config safely', () => {
  const script = generateLiveRoomAutoSnipeScript({
    liveChannelHandle: '@cocoon.official',
    liveRoomUrl: 'https://www.tiktok.com/@cocoon.official/live',
    tiktokAccountHandle: '@minhanh.sanlive',
    minRealDiscountPct: 55,
    maxAutoOrderBudget: 350000,
    preferCod: true,
    autoSubmitOrder: false,
    benchmarks: MARKET_BENCHMARKS,
    ingestUrl: 'https://example.run.app/api/tiktok/ingest-live-deal',
    bridgeToken: 'brg_test_token_1234',
  });

  assert.match(script, /==UserScript==/);
  assert.match(script, /"liveChannelHandle": "@cocoon\.official"/);
  assert.match(script, /"expectedAccount": "@minhanh\.sanlive"/);
  assert.match(script, /"minRealDiscountPct": 55/);
  assert.match(script, /"preferCod": true/);
  assert.match(script, /"ingestUrl": "https:\/\/example\.run\.app\/api\/tiktok\/ingest-live-deal"/);
  assert.match(script, /X-Bridge-Token/);
  assert.match(script, /"debounceMs": 500/);
  assert.match(script, /"queueIntervalMs": 1200/);
  assert.match(script, /enqueueBridgePush/);
  assert.match(script, /scheduleDebouncedScan/);
});
