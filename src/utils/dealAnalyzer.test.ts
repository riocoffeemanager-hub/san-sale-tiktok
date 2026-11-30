import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeDeal,
  detectGiftProduct,
  estimateCheckoutLatencyMs,
  evaluateAutoSnipeEligibility,
  exportOrdersToCsv,
  generateNextOrderId,
} from './dealAnalyzer';
import type { LiveDeal, OrderRecord, SniperSettings } from '../types/sniper';

const baseSettings: SniperSettings = {
  autoCheckoutEnabled: true,
  defaultPaymentMethod: 'COD',
  preferCodForGifts: true,
  autoSnipeGiftOnly: false,
  minRealDiscountPct: 35,
  maxAutoOrderBudget: 300000,
  blockFakeSales: true,
  prewarmAddressAndCarrier: true,
  skipUpsellDialogs: true,
  autoApplyFreeship: true,
  keepAliveSession: true,
  soundAlertEnabled: false,
  autoLockMinutes: 15,
};

test('detectGiftProduct detects gift keywords and 1k giveaway pricing', () => {
  const res = detectGiftProduct('Quà tặng Tri Ân Serum Cấp Ẩm 30ml Deal 1k', 1000, 290000);
  assert.equal(res.isGift, true);
  assert.ok(res.signals.length >= 2);
});

test('analyzeDeal classifies genuine 1k gift as real_deal with accurate real savings', () => {
  const analysis = analyzeDeal({
    title: 'Quà tặng Tai nghe Bluetooth không dây Deal 1k',
    livePrice: 1000,
    listedOriginalPrice: 499000,
    realMarketPrice: 289000,
    shippingFee: 0,
  });

  assert.equal(analysis.isGift, true);
  assert.equal(analysis.verdict, 'real_deal');
  assert.equal(analysis.realSavingsVnd, 288000);
  assert.equal(analysis.realDiscountPct, 100);
  assert.equal(analysis.isInflatedListPrice, true);
});

test('analyzeDeal catches inflated fake sale where live price equals real market value', () => {
  const analysis = analyzeDeal({
    title: 'Máy sấy tóc ion âm giảm sốc 65%',
    livePrice: 369000,
    listedOriginalPrice: 990000,
    realMarketPrice: 349000,
    shippingFee: 22000,
  });

  assert.equal(analysis.verdict, 'fake_sale');
  assert.equal(analysis.isInflatedListPrice, true);
  assert.ok(analysis.priceInflationPct >= 100);
  assert.ok(analysis.realSavingsVnd < 0);
});

test('evaluateAutoSnipeEligibility blocks when vault is locked or deal is fake_sale', () => {
  const deal: LiveDeal = {
    id: 'd-1',
    channelId: 'ch-1',
    shopName: 'Shop Mall',
    shopHandle: '@shopmall',
    title: 'Quà tặng Bình giữ nhiệt 1k',
    category: 'Gia dụng',
    livePrice: 1000,
    listedOriginalPrice: 290000,
    realMarketPrice: 185000,
    shippingFee: 0,
    marketSources: ['Shopee Mall'],
    stockRemaining: 5,
    stockTotal: 20,
    expiresInSec: 90,
    droppedAt: new Date().toISOString(),
    sniped: false,
  };

  const realAnalysis = analyzeDeal(deal);
  const lockedDecision = evaluateAutoSnipeEligibility(deal, realAnalysis, baseSettings, false);
  assert.equal(lockedDecision.eligible, false);
  assert.match(lockedDecision.reason, /khóa/i);

  const unlockedDecision = evaluateAutoSnipeEligibility(deal, realAnalysis, baseSettings, true);
  assert.equal(unlockedDecision.eligible, true);

  const fakeDeal: LiveDeal = {
    ...deal,
    id: 'd-2',
    title: 'Bình giữ nhiệt giảm sốc',
    livePrice: 199000,
    listedOriginalPrice: 520000,
    realMarketPrice: 185000,
  };
  const fakeAnalysis = analyzeDeal(fakeDeal);
  const fakeDecision = evaluateAutoSnipeEligibility(fakeDeal, fakeAnalysis, baseSettings, true);
  assert.equal(fakeDecision.eligible, false);
  assert.match(fakeDecision.reason, /giá ảo/i);
});

test('estimateCheckoutLatencyMs proves COD optimized path is significantly faster than e-wallet', () => {
  const codFast = estimateCheckoutLatencyMs(baseSettings, 0);
  const momoSlow = estimateCheckoutLatencyMs(
    {
      ...baseSettings,
      defaultPaymentMethod: 'MOMO',
      prewarmAddressAndCarrier: false,
      skipUpsellDialogs: false,
    },
    0
  );

  assert.ok(codFast.totalMs < 250, `Expected COD fast checkout < 250ms, got ${codFast.totalMs}`);
  assert.ok(momoSlow.totalMs > 1800, `Expected unoptimized wallet > 1800ms, got ${momoSlow.totalMs}`);
  assert.ok(codFast.totalMs * 5 < momoSlow.totalMs);
});

test('exportOrdersToCsv formats Vietnamese headers and escapes commas safely', () => {
  const orders: OrderRecord[] = [
    {
      id: 'ORD-01',
      dealId: 'd-1',
      title: 'Quà tặng, Serum 30ml',
      shopName: 'Beauty Mall',
      isGift: true,
      livePrice: 1000,
      realMarketPrice: 280000,
      realSavingsVnd: 279000,
      paymentMethod: 'COD',
      checkoutLatencyMs: 175,
      mode: 'auto',
      status: 'confirmed',
      createdAt: '2026-11-29T19:00:00.000Z',
    },
  ];

  const csv = exportOrdersToCsv(orders);
  assert.match(csv, /^Mã đơn,Thời gian/);
  assert.match(csv, /"Quà tặng, Serum 30ml"/);
  assert.match(csv, /COD,175,Tự động,Đã chốt thành công/);
});

test('generateNextOrderId increments beyond highest existing persisted order number', () => {
  const existing: OrderRecord[] = [
    {
      id: 'CN-261129-843',
      dealId: 'd-1',
      title: 'Test',
      shopName: 'Shop',
      isGift: true,
      livePrice: 1000,
      realMarketPrice: 200000,
      realSavingsVnd: 199000,
      paymentMethod: 'COD',
      checkoutLatencyMs: 170,
      mode: 'manual',
      status: 'confirmed',
      createdAt: '2026-11-29T19:00:00.000Z',
    },
  ];
  assert.equal(generateNextOrderId(existing), 'CN-261129-844');
});

