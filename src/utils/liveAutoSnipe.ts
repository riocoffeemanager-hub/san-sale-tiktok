import type {
  DealAnalysis,
  LiveDeal,
  MarketBenchmark,
  SniperSettings,
} from '../types/sniper';
import { formatVnd } from './dealAnalyzer';

export interface ParsedLiveChannelInput {
  valid: boolean;
  handle: string;
  username: string;
  displayName: string;
  liveUrl: string;
  error?: string;
}

const ALLOWED_LIVE_HOSTS = new Set([
  'tiktok.com',
  'www.tiktok.com',
  'm.tiktok.com',
]);

const CHANNEL_USERNAME_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._]{1,23}$/;

export function parseLiveChannelInput(rawInput: string): ParsedLiveChannelInput {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      valid: false,
      handle: '',
      username: '',
      displayName: '',
      liveUrl: '',
      error: 'Vui lòng nhập ID kênh đang live (VD: @dermacare.vn) hoặc link phòng TikTok Live.',
    };
  }

  let candidate = trimmed;

  if (/^https?:\/\//i.test(trimmed) || trimmed.includes('://')) {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(trimmed);
    } catch {
      return {
        valid: false,
        handle: '',
        username: '',
        displayName: '',
        liveUrl: '',
        error: 'Đường dẫn kênh livestream TikTok không đúng định dạng.',
      };
    }

    if (parsedUrl.protocol !== 'https:') {
      return {
        valid: false,
        handle: '',
        username: '',
        displayName: '',
        liveUrl: '',
        error: 'Link kênh live bắt buộc sử dụng giao thức bảo mật https://.',
      };
    }

    if (!ALLOWED_LIVE_HOSTS.has(parsedUrl.hostname.toLowerCase())) {
      return {
        valid: false,
        handle: '',
        username: '',
        displayName: '',
        liveUrl: '',
        error: 'Link kênh live phải thuộc tên miền chính thức tiktok.com.',
      };
    }

    const segments = parsedUrl.pathname
      .split('/')
      .map((s) => s.trim())
      .filter(Boolean);

    if (segments.length === 0 || !segments[0].startsWith('@')) {
      return {
        valid: false,
        handle: '',
        username: '',
        displayName: '',
        liveUrl: '',
        error: 'Không tìm thấy @ID kênh trong link TikTok Live (VD: https://www.tiktok.com/@shop/live).',
      };
    }

    candidate = segments[0];
  } else if (trimmed.includes('/') || trimmed.includes(' ')) {
    return {
      valid: false,
      handle: '',
      username: '',
      displayName: '',
      liveUrl: '',
      error: 'ID kênh không được chứa khoảng trắng. Ví dụ: @cocoon.official hoặc link tiktok.com/@shop/live.',
    };
  }

  const username = candidate.startsWith('@') ? candidate.slice(1) : candidate;
  if (!CHANNEL_USERNAME_REGEX.test(username) || username.endsWith('.')) {
    return {
      valid: false,
      handle: '',
      username: '',
      displayName: '',
      liveUrl: '',
      error: 'ID kênh TikTok chỉ gồm 2–24 ký tự chữ, số, dấu chấm hoặc gạch dưới.',
    };
  }

  const normalized = username.toLowerCase();
  const displayName = normalized
    .split(/[._]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');

  return {
    valid: true,
    handle: `@${normalized}`,
    username: normalized,
    displayName: displayName || normalized,
    liveUrl: `https://www.tiktok.com/@${normalized}/live`,
  };
}

export interface ThresholdSnipeDecision {
  eligible: boolean;
  reason: string;
  meetsDiscountThreshold: boolean;
}

/**
 * Evaluates whether a live deal qualifies for automatic checkout based on the
 * user's real-market-price discount threshold ("giảm hơn tỉ lệ <tỉ lệ>%").
 */
export function evaluateThresholdAutoSnipe(
  deal: LiveDeal,
  analysis: DealAnalysis,
  settings: SniperSettings,
  vaultUnlocked: boolean,
  targetChannelId?: string | null
): ThresholdSnipeDecision {
  const meetsDiscountThreshold = analysis.realDiscountPct > settings.minRealDiscountPct;

  if (!settings.autoCheckoutEnabled) {
    return {
      eligible: false,
      meetsDiscountThreshold,
      reason: 'Chế độ tự động chốt đơn đang tắt.',
    };
  }
  if (!vaultUnlocked) {
    return {
      eligible: false,
      meetsDiscountThreshold,
      reason: 'Két tài khoản đang khóa — mở khóa PIN để tự động chốt đơn.',
    };
  }
  if (targetChannelId && targetChannelId !== 'all' && deal.channelId !== targetChannelId) {
    return {
      eligible: false,
      meetsDiscountThreshold,
      reason: 'Sản phẩm thuộc kênh live khác kênh đang khóa mục tiêu.',
    };
  }
  if (deal.sniped) {
    return {
      eligible: false,
      meetsDiscountThreshold,
      reason: 'Sản phẩm này đã được chốt đơn trước đó.',
    };
  }
  if (deal.stockRemaining <= 0) {
    return {
      eligible: false,
      meetsDiscountThreshold,
      reason: 'Sản phẩm đã hết suất trên giỏ hàng live.',
    };
  }
  if (settings.blockFakeSales && analysis.verdict === 'fake_sale') {
    return {
      eligible: false,
      meetsDiscountThreshold,
      reason: 'Đã chặn tự động vì giá live bị kê ảo so với giá thị trường thực.',
    };
  }
  if (settings.autoSnipeGiftOnly && !analysis.isGift) {
    return {
      eligible: false,
      meetsDiscountThreshold,
      reason: 'Đang bật chế độ chỉ tự động chốt sản phẩm quà tặng.',
    };
  }
  if (analysis.effectiveTotalCost > settings.maxAutoOrderBudget) {
    return {
      eligible: false,
      meetsDiscountThreshold,
      reason: `Tổng đơn ${formatVnd(analysis.effectiveTotalCost)} vượt ngân sách tối đa ${formatVnd(settings.maxAutoOrderBudget)}.`,
    };
  }
  if (!meetsDiscountThreshold) {
    return {
      eligible: false,
      meetsDiscountThreshold: false,
      reason: `Giảm thực ${analysis.realDiscountPct}% chưa vượt ngưỡng > ${settings.minRealDiscountPct}%.`,
    };
  }

  return {
    eligible: true,
    meetsDiscountThreshold: true,
    reason: `Giảm thực ${analysis.realDiscountPct}% > ${settings.minRealDiscountPct}% — tự động chốt ${settings.defaultPaymentMethod}.`,
  };
}

export interface LiveRoomScriptOptions {
  liveChannelHandle: string;
  liveRoomUrl: string;
  tiktokAccountHandle: string;
  minRealDiscountPct: number;
  maxAutoOrderBudget: number;
  preferCod: boolean;
  autoSubmitOrder: boolean;
  benchmarks: MarketBenchmark[];
  ingestUrl?: string;
  bridgeToken?: string;
  debounceMs?: number;
  queueIntervalMs?: number;
}

export function generateLiveRoomAutoSnipeScript(options: LiveRoomScriptOptions): string {
  const benchmarkMap = options.benchmarks.map((b) => ({
    keyword: b.productName.toLowerCase(),
    medianMarketPrice: b.medianMarketPrice,
  }));

  const config = {
    liveChannelHandle: options.liveChannelHandle,
    liveRoomUrl: options.liveRoomUrl,
    expectedAccount: options.tiktokAccountHandle,
    minRealDiscountPct: Math.max(1, Math.min(99, Math.round(options.minRealDiscountPct))),
    maxAutoOrderBudget: Math.max(1000, Math.round(options.maxAutoOrderBudget)),
    preferCod: options.preferCod,
    autoSubmitOrder: options.autoSubmitOrder,
    ingestUrl: options.ingestUrl || '',
    bridgeToken: options.bridgeToken || '',
    debounceMs: Math.max(150, Math.min(3000, Math.round(options.debounceMs ?? 500))),
    queueIntervalMs: Math.max(400, Math.min(5000, Math.round(options.queueIntervalMs ?? 1200))),
    benchmarks: benchmarkMap,
  };

  const serializedConfig = JSON.stringify(config, null, 2);

  return `// ==UserScript==
// @name         ChotNhanh Live — Quet Deal That & Tu Dong Chot COD ${options.liveChannelHandle} (>${config.minRealDiscountPct}%)
// @namespace    https://chotnhanh.live
// @version      2.1.0
// @description  Quet gio hang truc tiep tren phong TikTok Live (co Debounce & Queue), day deal that ve ChotNhanh Live va tu dong chot COD khi giam thuc > ${config.minRealDiscountPct}%
// @match        https://www.tiktok.com/*
// @match        https://shop.tiktok.com/*
// @match        https://shop-vn.tiktok.com/*
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  const CONFIG = ${serializedConfig};

  const BUY_PATTERNS = [/mua ngay/i, /buy now/i, /chốt đơn/i, /mua với voucher/i];
  const COD_PATTERNS = [/thanh toán khi nhận hàng/i, /cash on delivery/i, /\\bcod\\b/i];
  const PLACE_ORDER_PATTERNS = [/đặt hàng/i, /place order/i, /xác nhận đặt/i];

  function parseVnd(text) {
    const cleaned = (text || '').replace(/[^0-9]/g, '');
    return cleaned ? parseInt(cleaned, 10) : null;
  }

  function findMarketPrice(titleText) {
    const normalized = (titleText || '').toLowerCase();
    for (const item of CONFIG.benchmarks) {
      const tokens = item.keyword.split(/\\s+/).filter((t) => t.length >= 3);
      const matches = tokens.filter((t) => normalized.includes(t)).length;
      if (matches >= 2) return item.medianMarketPrice;
    }
    return null;
  }

  function findClickable(root, patterns) {
    const nodes = Array.from((root || document).querySelectorAll('button, [role="button"], label, a'));
    return nodes.find((el) => {
      const txt = (el.textContent || '').trim();
      if (!txt || txt.length > 60) return false;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return false;
      return patterns.some((rx) => rx.test(txt));
    });
  }

  // Serial FIFO bridge push queue with deduplication and bounded size
  const pushedKeys = new Set();
  const pushQueue = [];
  let queueBusy = false;

  function enqueueBridgePush(payload) {
    if (!CONFIG.ingestUrl || !CONFIG.bridgeToken) return;
    const key = (payload.title + '|' + payload.livePrice).toLowerCase();
    if (pushedKeys.has(key)) return;
    if (pushQueue.length >= 25) return;
    pushedKeys.add(key);
    pushQueue.push(payload);
    drainPushQueue();
  }

  function drainPushQueue() {
    if (queueBusy || pushQueue.length === 0) return;
    queueBusy = true;
    const item = pushQueue.shift();

    fetch(CONFIG.ingestUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Bridge-Token': CONFIG.bridgeToken,
      },
      body: JSON.stringify(item),
    })
      .catch(function () {})
      .finally(function () {
        setTimeout(function () {
          queueBusy = false;
          drainPushQueue();
        }, CONFIG.queueIntervalMs);
      });
  }

  let triggered = false;

  function scanLiveBasket() {
    // Buoc 1: Trang thanh toan -> uu tien chon COD
    if (window.location.href.includes('checkout')) {
      if (CONFIG.preferCod) {
        const codBtn = findClickable(document, COD_PATTERNS);
        if (codBtn) codBtn.click();
      }
      if (CONFIG.autoSubmitOrder) {
        const placeBtn = findClickable(document, PLACE_ORDER_PATTERNS);
        if (placeBtn) {
          placeBtn.click();
          console.info('[ChotNhanh] Da kich hoat Dat hang COD cho tai khoan:', CONFIG.expectedAccount);
        }
      }
      return;
    }

    // Buoc 2: Quet the san pham trong gio hang TikTok Live
    const cards = Array.from(document.querySelectorAll('[data-e2e*="product"], [class*="product-card"], [class*="ShoppingBag"]'));
    for (const card of cards) {
      const text = (card.textContent || '').trim();
      if (!text || text.length < 8) continue;

      const priceMatch = text.match(/(\\d{1,3}(?:[.,]\\d{3})+|\\d+)\\s*(?:đ|₫|vnd)/i);
      const livePrice = priceMatch ? parseVnd(priceMatch[1]) : null;
      if (livePrice === null) continue;

      const linkEl = card.querySelector('a[href*="tiktok.com"]');
      const productUrl = linkEl ? linkEl.href : window.location.href;
      const marketPrice = findMarketPrice(text);

      enqueueBridgePush({
        title: text.slice(0, 120),
        channelHandle: CONFIG.liveChannelHandle,
        sellerName: CONFIG.liveChannelHandle.replace(/^@/, ''),
        livePrice: livePrice,
        listedPrice: marketPrice || livePrice,
        realMarketPrice: marketPrice,
        productUrl: productUrl,
      });

      if (triggered || !marketPrice || livePrice > CONFIG.maxAutoOrderBudget) continue;

      const realDiscountPct = Math.round(((marketPrice - livePrice) / marketPrice) * 100);
      if (realDiscountPct > CONFIG.minRealDiscountPct) {
        const buyBtn = findClickable(card, BUY_PATTERNS);
        if (buyBtn) {
          triggered = true;
          console.info(
            '[ChotNhanh] Phat hien giam thuc ' + realDiscountPct + '% (> ' + CONFIG.minRealDiscountPct + '%) — Dang chot COD cho ' + CONFIG.expectedAccount
          );
          buyBtn.click();
          return;
        }
      }
    }
  }

  // Debounce rapid DOM mutations from TikTok Live basket updates
  let debounceTimer = null;
  function scheduleDebouncedScan() {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(function () {
      debounceTimer = null;
      scanLiveBasket();
    }, CONFIG.debounceMs);
  }

  const observer = new MutationObserver(scheduleDebouncedScan);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  setInterval(scanLiveBasket, Math.max(1000, CONFIG.queueIntervalMs));
  console.info(
    '[ChotNhanh] Dang giam sat kenh ' + CONFIG.liveChannelHandle + ' (Debounce ' + CONFIG.debounceMs + 'ms | Queue ' + CONFIG.queueIntervalMs + 'ms) | Tai khoan: ' + CONFIG.expectedAccount
  );
})();
`;
}
