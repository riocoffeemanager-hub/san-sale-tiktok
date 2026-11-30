import type {
  DealAnalysis,
  DealVerdict,
  LiveDeal,
  OrderRecord,
  SniperSettings,
} from '../types/sniper';

const GIFT_KEYWORDS = [
  'quà tặng',
  'qua tang',
  'deal 1k',
  'deal 0đ',
  'deal 0d',
  'giá 1k',
  'săn 1k',
  'san 1k',
  'tri ân',
  'tri an',
  'tặng kèm',
  'tang kem',
  'flash gift',
  'quà live',
  'qua live',
  'mini gift',
  '0 đồng',
  '1.000đ',
  '1000đ',
];

export interface DealAnalysisInput {
  title: string;
  livePrice: number;
  listedOriginalPrice: number;
  realMarketPrice: number;
  shippingFee?: number;
}

export function detectGiftProduct(
  title: string,
  livePrice: number,
  realMarketPrice: number
): { isGift: boolean; signals: string[] } {
  const normalized = title.toLowerCase().trim();
  const signals: string[] = [];

  for (const kw of GIFT_KEYWORDS) {
    if (normalized.includes(kw)) {
      signals.push(`Từ khóa quà tặng: "${kw}"`);
      break;
    }
  }

  if (livePrice <= 1000) {
    signals.push('Mức giá tượng trưng 0đ – 1.000đ');
  } else if (livePrice <= 15000 && realMarketPrice >= 75000) {
    signals.push('Giá săn live thấp hơn 80% so với giá trị thực');
  }

  if (realMarketPrice > 0 && livePrice / realMarketPrice <= 0.15 && livePrice <= 29000) {
    if (!signals.some((s) => s.includes('80%'))) {
      signals.push('Tỷ lệ giá live / giá thực dưới 15% (suất quà trợ giá)');
    }
  }

  return {
    isGift: signals.length > 0,
    signals,
  };
}

export function analyzeDeal(input: DealAnalysisInput): DealAnalysis {
  const livePrice = Math.max(0, Math.round(input.livePrice));
  const listedOriginalPrice = Math.max(livePrice, Math.round(input.listedOriginalPrice));
  const realMarketPrice = Math.max(1000, Math.round(input.realMarketPrice));
  const shippingFee = Math.max(0, Math.round(input.shippingFee ?? 0));

  const effectiveTotalCost = livePrice + shippingFee;
  const realSavingsVnd = realMarketPrice - effectiveTotalCost;

  const claimedDiscountPct =
    listedOriginalPrice > 0
      ? Math.round(((listedOriginalPrice - livePrice) / listedOriginalPrice) * 100)
      : 0;

  const realDiscountPct = Math.round(
    ((realMarketPrice - effectiveTotalCost) / realMarketPrice) * 100
  );

  const priceInflationPct = Math.round(
    ((listedOriginalPrice - realMarketPrice) / realMarketPrice) * 100
  );

  const isInflatedListPrice = priceInflationPct >= 25;

  const giftCheck = detectGiftProduct(input.title, livePrice, realMarketPrice);
  const reasons: string[] = [];

  let verdict: DealVerdict;
  let verdictLabel: string;
  let shortVerdictLabel: string;

  if (
    (giftCheck.isGift && effectiveTotalCost <= realMarketPrice * 0.55) ||
    realDiscountPct >= 35
  ) {
    verdict = 'real_deal';
    verdictLabel = giftCheck.isGift ? 'Quà Tặng Hời Thật' : 'Deal Hời Thật';
    shortVerdictLabel = giftCheck.isGift ? 'Quà Hời Thật' : 'Deal Hời Thật';
    reasons.push(
      `Tiết kiệm thực ${formatVnd(Math.max(0, realSavingsVnd))} (${realDiscountPct}% so với giá thị trường 30 ngày).`
    );
    if (giftCheck.isGift) {
      reasons.push(`Tự động nhận diện suất quà tặng (${giftCheck.signals[0]}).`);
    }
    if (isInflatedListPrice) {
      reasons.push(
        `Lưu ý: Giá niêm yết trên live cao hơn giá thị trường ${priceInflationPct}%, nhưng giá chốt thực tế vẫn rất hời.`
      );
    }
  } else if (realDiscountPct >= 15) {
    verdict = 'fair';
    verdictLabel = 'Cân Nhắc — Giảm Vừa Phải';
    shortVerdictLabel = 'Cân Nhắc';
    reasons.push(
      `Giảm thực ${realDiscountPct}% (lãi ${formatVnd(Math.max(0, realSavingsVnd))} sau phí vận chuyển).`
    );
    if (isInflatedListPrice) {
      reasons.push(
        `Shop kê giá gốc cao hơn thị trường ${priceInflationPct}% để tạo cảm giác giảm sâu ${claimedDiscountPct}%.`
      );
    }
  } else {
    verdict = 'fake_sale';
    verdictLabel = 'Giá Ảo — Không Nên Chốt';
    shortVerdictLabel = 'Giá Ảo';
    if (effectiveTotalCost >= realMarketPrice) {
      reasons.push(
        `Tổng chi phí (${formatVnd(effectiveTotalCost)}) ngang bằng hoặc cao hơn giá bán phổ biến (${formatVnd(realMarketPrice)}).`
      );
    } else {
      reasons.push(
        `Mức giảm thực chỉ đạt ${Math.max(0, realDiscountPct)}%, không đủ hấp dẫn so với rủi ro săn flash sale.`
      );
    }
    if (isInflatedListPrice) {
      reasons.push(
        `Phát hiện kê giá gốc ảo +${priceInflationPct}% (niêm yết ${formatVnd(listedOriginalPrice)} trong khi giá thực chỉ ${formatVnd(realMarketPrice)}).`
      );
    }
    if (shippingFee >= 25000 && livePrice <= 15000) {
      reasons.push(
        `Cảnh báo bẫy phí ship: giá quà thấp nhưng phí vận chuyển ${formatVnd(shippingFee)} đẩy tổng đơn gần bằng giá gốc.`
      );
    }
  }

  return {
    isGift: giftCheck.isGift,
    giftSignals: giftCheck.signals,
    claimedDiscountPct,
    realDiscountPct,
    priceInflationPct,
    isInflatedListPrice,
    effectiveTotalCost,
    realSavingsVnd,
    verdict,
    verdictLabel,
    shortVerdictLabel,
    reasons,
  };
}

export interface AutoSnipeDecision {
  eligible: boolean;
  reason: string;
}

export function evaluateAutoSnipeEligibility(
  deal: LiveDeal,
  analysis: DealAnalysis,
  settings: SniperSettings,
  vaultUnlocked: boolean
): AutoSnipeDecision {
  if (!settings.autoCheckoutEnabled) {
    return { eligible: false, reason: 'Chế độ tự động chốt đơn đang tắt.' };
  }
  if (!vaultUnlocked) {
    return {
      eligible: false,
      reason: 'Két tài khoản đang khóa — mở khóa để tự động chốt đơn an toàn.',
    };
  }
  if (deal.sniped) {
    return { eligible: false, reason: 'Sản phẩm này đã được chốt đơn trước đó.' };
  }
  if (deal.stockRemaining <= 0) {
    return { eligible: false, reason: 'Sản phẩm đã hết suất quà.' };
  }
  if (settings.blockFakeSales && analysis.verdict === 'fake_sale') {
    return { eligible: false, reason: 'Đã chặn tự động do phát hiện giá ảo.' };
  }
  if (settings.autoSnipeGiftOnly && !analysis.isGift) {
    return { eligible: false, reason: 'Đang bật chế độ chỉ tự động chốt sản phẩm quà tặng.' };
  }
  if (analysis.effectiveTotalCost > settings.maxAutoOrderBudget) {
    return {
      eligible: false,
      reason: `Tổng đơn ${formatVnd(analysis.effectiveTotalCost)} vượt ngân sách tối đa ${formatVnd(settings.maxAutoOrderBudget)}.`,
    };
  }
  if (analysis.realDiscountPct < settings.minRealDiscountPct) {
    return {
      eligible: false,
      reason: `Mức giảm thực ${analysis.realDiscountPct}% thấp hơn ngưỡng tối thiểu ${settings.minRealDiscountPct}%.`,
    };
  }
  if (analysis.verdict !== 'real_deal') {
    return { eligible: false, reason: 'Deal chưa đạt chuẩn Deal Hời Thật.' };
  }

  return {
    eligible: true,
    reason: `Đủ điều kiện chốt nhanh qua ${settings.defaultPaymentMethod}.`,
  };
}

export interface CheckoutLatencyBreakdown {
  totalMs: number;
  detectMs: number;
  verifyPriceMs: number;
  addressAndVoucherMs: number;
  paymentSubmitMs: number;
  standardWalletCompareMs: number;
  savedMsVsStandard: number;
}

export function estimateCheckoutLatencyMs(
  settings: SniperSettings,
  jitterSeed = 0
): CheckoutLatencyBreakdown {
  const jitter = ((Math.abs(jitterSeed) % 29) - 14);
  const detectMs = settings.keepAliveSession ? 32 : 115;
  const verifyPriceMs = 28;
  const addressAndVoucherMs =
    (settings.prewarmAddressAndCarrier ? 45 : 340) +
    (settings.skipUpsellDialogs ? 0 : 280) +
    (settings.autoApplyFreeship ? 18 : 110);

  const paymentSubmitMs =
    settings.defaultPaymentMethod === 'COD'
      ? 68
      : settings.defaultPaymentMethod === 'TIKTOK_PAY'
      ? 620
      : 1480;

  const totalMs = Math.max(95, detectMs + verifyPriceMs + addressAndVoucherMs + paymentSubmitMs + jitter);
  const standardWalletCompareMs = 2380;
  const savedMsVsStandard = Math.max(0, standardWalletCompareMs - totalMs);

  return {
    totalMs,
    detectMs,
    verifyPriceMs,
    addressAndVoucherMs,
    paymentSubmitMs,
    standardWalletCompareMs,
    savedMsVsStandard,
  };
}

export function formatVnd(value: number): string {
  const rounded = Math.round(value);
  return `${rounded.toLocaleString('vi-VN')}đ`;
}

export function formatTimeShort(isoString: string): string {
  try {
    const date = new Date(isoString);
    return date.toLocaleTimeString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return isoString;
  }
}

export function exportOrdersToCsv(orders: OrderRecord[]): string {
  const headers = [
    'Mã đơn',
    'Thời gian',
    'Sản phẩm',
    'Kênh Live',
    'Tài khoản TikTok',
    'Loại',
    'Giá chốt (VND)',
    'Giá thị trường (VND)',
    'Tiết kiệm thực (VND)',
    'Thanh toán',
    'Tốc độ (ms)',
    'Chế độ',
    'Trạng thái',
  ];

  const escapeCsv = (val: string | number) => {
    const str = String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const statusMap: Record<OrderRecord['status'], string> = {
    confirmed: 'Đã chốt thành công',
    blocked_fake: 'Đã chặn - Giá ảo',
    out_of_stock: 'Hết suất',
  };

  const rows = orders.map((o) =>
    [
      o.id,
      o.createdAt,
      o.title,
      o.shopName,
      o.tiktokAccountHandle || '@hoangnam.deals',
      o.isGift ? 'Quà tặng' : 'Deal giảm giá',
      o.livePrice,
      o.realMarketPrice,
      o.realSavingsVnd,
      o.paymentMethod,
      o.checkoutLatencyMs,
      o.mode === 'auto' ? 'Tự động' : '1 chạm',
      statusMap[o.status],
    ]
      .map(escapeCsv)
      .join(',')
  );

  return [headers.join(','), ...rows].join('\n');
}

export function generateNextOrderId(existingOrders: OrderRecord[]): string {
  let maxSeq = 841;
  for (const order of existingOrders) {
    const match = /-(\d+)$/.exec(order.id);
    if (match) {
      const seq = Number(match[1]);
      if (Number.isFinite(seq) && seq > maxSeq) {
        maxSeq = seq;
      }
    }
  }
  return `CN-261129-${maxSeq + 1}`;
}

