import type { FreeformSnipeConfig, FreeformSnipeMode, LiveDeal } from '../types/sniper';
import { formatVnd } from './dealAnalyzer';

export const PRICE_CEILING_PRESETS = [1000, 9000, 19000, 49000, 99000] as const;

export const DEFAULT_FREEFORM_SNIPE_CONFIG: FreeformSnipeConfig = {
  enabled: false,
  mode: 'tri_an_only',
  maxPriceVnd: 19000,
  maxOrdersPerSession: 3,
  preferCod: true,
  autoSubmitOrder: false,
  updatedAt: new Date(0).toISOString(),
};

const APPRECIATION_PATTERNS: RegExp[] = [
  /tri\s*ân/i,
  /tri\s*an\b/i,
  /quà\s*tặng/i,
  /qua\s*tang/i,
  /quà\s*tri\s*ân/i,
  /tặng\s*kèm/i,
  /tặng\s*khách/i,
  /suất\s*quà/i,
  /deal\s*0\s*[đd]/i,
  /deal\s*1\s*k\b/i,
  /deal\s*9\s*k\b/i,
  /\b0\s*[đ₫]\b/i,
  /\b1k\b/i,
  /\b9k\b/i,
  /giveaway/i,
  /\bgift\b/i,
  /miễn\s*phí/i,
  /giờ\s*vàng/i,
  /săn\s*quà/i,
];

/**
 * Detects whether a TikTok Live product is an appreciation gift ("quà tri ân")
 * or ultra-low appreciation deal ("deal tri ân").
 */
export function isAppreciationGiftOrDeal(title: string, livePrice: number): boolean {
  const cleanTitle = title.trim();
  if (APPRECIATION_PATTERNS.some((rx) => rx.test(cleanTitle))) {
    return true;
  }
  return Number.isFinite(livePrice) && livePrice >= 0 && livePrice <= 19000;
}

export interface FreeformSnipeDecision {
  eligible: boolean;
  matchedAppreciation: boolean;
  reason: string;
}

/**
 * Evaluates whether a deal qualifies for automatic checkout under the user's
 * Freeform Appreciation Gift & Price-Ceiling rule (regardless of shop/channel).
 */
export function evaluateFreeformCeilingSnipe(
  deal: Pick<LiveDeal, 'title' | 'livePrice' | 'sniped' | 'stockRemaining'>,
  config: FreeformSnipeConfig,
  vaultUnlocked: boolean,
  sessionSnipedCount = 0
): FreeformSnipeDecision {
  const matchedAppreciation = isAppreciationGiftOrDeal(deal.title, deal.livePrice);

  if (!config.enabled) {
    return {
      eligible: false,
      matchedAppreciation,
      reason: 'Chế độ chốt quà & deal tri ân theo trần giá đang tắt.',
    };
  }
  if (!vaultUnlocked) {
    return {
      eligible: false,
      matchedAppreciation,
      reason: 'Két tài khoản đang khóa — mở khóa PIN để tự động chốt theo trần giá.',
    };
  }
  if (deal.sniped) {
    return {
      eligible: false,
      matchedAppreciation,
      reason: 'Sản phẩm đã được chốt trước đó.',
    };
  }
  if (deal.stockRemaining <= 0) {
    return {
      eligible: false,
      matchedAppreciation,
      reason: 'Sản phẩm đã hết suất trên phiên Live.',
    };
  }
  if (sessionSnipedCount >= config.maxOrdersPerSession) {
    return {
      eligible: false,
      matchedAppreciation,
      reason: `Đã đạt giới hạn ${config.maxOrdersPerSession} đơn tự động trong phiên này.`,
    };
  }
  if (!Number.isFinite(deal.livePrice) || deal.livePrice < 0 || deal.livePrice > config.maxPriceVnd) {
    return {
      eligible: false,
      matchedAppreciation,
      reason: `Giá Live ${formatVnd(deal.livePrice)} vượt trần giá đặt ra (${formatVnd(config.maxPriceVnd)}).`,
    };
  }
  if (config.mode === 'tri_an_only' && !matchedAppreciation) {
    return {
      eligible: false,
      matchedAppreciation: false,
      reason: 'Sản phẩm không có dấu hiệu quà tri ân / deal tri ân (đang bật chế độ lọc Quà Tri Ân).',
    };
  }

  const modeLabel =
    config.mode === 'freeform_any' ? 'Deal tự do' : 'Quà / Deal tri ân';
  return {
    eligible: true,
    matchedAppreciation,
    reason: `${modeLabel} giá ${formatVnd(deal.livePrice)} ≤ trần ${formatVnd(config.maxPriceVnd)} — kích hoạt chốt ${config.preferCod ? 'COD' : 'nhanh'}.`,
  };
}

export interface SanitizedFreeformConfigResult {
  valid: boolean;
  config?: FreeformSnipeConfig;
  error?: string;
}

export function sanitizeFreeformConfig(raw: unknown): SanitizedFreeformConfigResult {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, error: 'Cấu hình trần giá tri ân không hợp lệ.' };
  }

  const body = raw as Record<string, unknown>;
  const enabled = Boolean(body.enabled);
  const rawMode = typeof body.mode === 'string' ? body.mode.trim() : 'tri_an_only';
  if (rawMode !== 'tri_an_only' && rawMode !== 'freeform_any') {
    return { valid: false, error: 'Chế độ chốt tri ân không hợp lệ.' };
  }
  const mode: FreeformSnipeMode = rawMode;

  const maxPriceNum = Number(body.maxPriceVnd);
  if (!Number.isFinite(maxPriceNum) || maxPriceNum < 0 || maxPriceNum > 50_000_000) {
    return { valid: false, error: 'Trần giá phải nằm trong khoảng 0đ – 50.000.000đ.' };
  }

  const maxOrdersNum = Number(body.maxOrdersPerSession ?? 3);
  if (!Number.isFinite(maxOrdersNum) || maxOrdersNum < 1 || maxOrdersNum > 20) {
    return { valid: false, error: 'Giới hạn số đơn/phiên phải nằm trong khoảng 1 – 20 đơn.' };
  }

  return {
    valid: true,
    config: {
      enabled,
      mode,
      maxPriceVnd: Math.round(maxPriceNum),
      maxOrdersPerSession: Math.round(maxOrdersNum),
      preferCod: body.preferCod !== false,
      autoSubmitOrder: Boolean(body.autoSubmitOrder),
      updatedAt: new Date().toISOString(),
    },
  };
}

export interface UniversalFreeformScriptOptions {
  config: FreeformSnipeConfig;
  tiktokAccountHandle: string;
  configUrl?: string;
  ingestUrl?: string;
  bridgeToken?: string;
  debounceMs?: number;
  queueIntervalMs?: number;
}

/**
 * Generates a universal TikTok Live & TikTok Shop Tampermonkey script.
 * Once installed, the user simply opens any TikTok Live room, opens ChốtNhanh Live,
 * picks their price ceiling, and toggles it ON — the script live-syncs the ceiling
 * from the app and automatically checks out any qualifying gift/deal <= maxPriceVnd.
 */
export function generateUniversalFreeformScript(
  options: UniversalFreeformScriptOptions
): string {
  const initialConfig = {
    enabled: options.config.enabled,
    mode: options.config.mode,
    maxPriceVnd: Math.max(0, Math.round(options.config.maxPriceVnd)),
    maxOrdersPerSession: Math.max(1, Math.min(20, Math.round(options.config.maxOrdersPerSession))),
    preferCod: options.config.preferCod,
    autoSubmitOrder: options.config.autoSubmitOrder,
    expectedAccount: options.tiktokAccountHandle || '@hoangnam.deals',
    configUrl: options.configUrl || '',
    ingestUrl: options.ingestUrl || '',
    bridgeToken: options.bridgeToken || '',
    debounceMs: Math.max(150, Math.min(3000, Math.round(options.debounceMs ?? 450))),
    queueIntervalMs: Math.max(400, Math.min(5000, Math.round(options.queueIntervalMs ?? 1100))),
  };

  const serialized = JSON.stringify(initialConfig, null, 2);

  return `// ==UserScript==
// @name         ChotNhanh Live — San Qua Tri An & Deal Tu Do Theo Tran Gia (Universal TikTok)
// @namespace    https://chotnhanh.live
// @version      1.0.0
// @description  Mo bat ky phong TikTok Live nao, chon muc tran gia tren app ChotNhanh Live -> tu dong chot COD qua tri an & deal tu do <= tran gia
// @match        https://www.tiktok.com/*
// @match        https://shop.tiktok.com/*
// @match        https://shop-vn.tiktok.com/*
// @match        https://m.tiktok.com/*
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  const STATE = Object.assign({}, ${serialized});

  const APPRECIATION_PATTERNS = [
    /tri\\s*ân/i, /tri\\s*an\\b/i, /quà\\s*tặng/i, /qua\\s*tang/i,
    /tặng\\s*kèm/i, /tặng\\s*khách/i, /suất\\s*quà/i, /deal\\s*0\\s*[đd]/i,
    /deal\\s*1\\s*k\\b/i, /deal\\s*9\\s*k\\b/i, /\\b0\\s*[đ₫]\\b/i, /\\b1k\\b/i,
    /\\b9k\\b/i, /giveaway/i, /\\bgift\\b/i, /miễn\\s*phí/i, /giờ\\s*vàng/i, /săn\\s*quà/i
  ];
  const BUY_PATTERNS = [/mua ngay/i, /buy now/i, /chốt đơn/i, /mua với voucher/i, /nhận quà/i];
  const COD_PATTERNS = [/thanh toán khi nhận hàng/i, /cash on delivery/i, /\\bcod\\b/i];
  const PLACE_ORDER_PATTERNS = [/đặt hàng/i, /place order/i, /xác nhận đặt/i];

  function parseVnd(text) {
    const cleaned = (text || '').replace(/[^0-9]/g, '');
    return cleaned ? parseInt(cleaned, 10) : null;
  }

  function isAppreciationDeal(text, price) {
    if (APPRECIATION_PATTERNS.some((rx) => rx.test(text || ''))) return true;
    return typeof price === 'number' && price >= 0 && price <= 19000;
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

  // Live-sync price ceiling & ON/OFF toggle from ChotNhanh Live app
  function syncConfigFromApp() {
    if (!STATE.configUrl || !STATE.bridgeToken) return;
    fetch(STATE.configUrl, {
      method: 'GET',
      headers: { 'X-Bridge-Token': STATE.bridgeToken },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data || !data.config) return;
        STATE.enabled = Boolean(data.config.enabled);
        STATE.mode = data.config.mode === 'freeform_any' ? 'freeform_any' : 'tri_an_only';
        STATE.maxPriceVnd = Number(data.config.maxPriceVnd) || 0;
        STATE.maxOrdersPerSession = Number(data.config.maxOrdersPerSession) || 3;
        STATE.preferCod = data.config.preferCod !== false;
        STATE.autoSubmitOrder = Boolean(data.config.autoSubmitOrder);
      })
      .catch(function () {});
  }

  // Serial FIFO bridge push queue with deduplication
  const pushedKeys = new Set();
  const pushQueue = [];
  let queueBusy = false;

  function enqueueBridgePush(payload) {
    if (!STATE.ingestUrl || !STATE.bridgeToken) return;
    const key = (payload.title + '|' + payload.livePrice).toLowerCase();
    if (pushedKeys.has(key) || pushQueue.length >= 25) return;
    pushedKeys.add(key);
    pushQueue.push(payload);
    drainPushQueue();
  }

  function drainPushQueue() {
    if (queueBusy || pushQueue.length === 0) return;
    queueBusy = true;
    const item = pushQueue.shift();
    fetch(STATE.ingestUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Bridge-Token': STATE.bridgeToken,
      },
      body: JSON.stringify(item),
    })
      .catch(function () {})
      .finally(function () {
        setTimeout(function () {
          queueBusy = false;
          drainPushQueue();
        }, STATE.queueIntervalMs);
      });
  }

  let snipedOrdersThisSession = 0;
  const snipedCards = new Set();

  function getActiveChannelHandle() {
    const match = window.location.pathname.match(/\\/@([a-zA-Z0-9._]{2,24})/);
    return match ? '@' + match[1].toLowerCase() : '@tiktoklive';
  }

  function scanTikTokPage() {
    if (!STATE.enabled) return;

    // Buoc 1: Trang thanh toan -> uu tien COD va tu dong dat hang
    if (window.location.href.includes('checkout')) {
      if (STATE.preferCod) {
        const codBtn = findClickable(document, COD_PATTERNS);
        if (codBtn) codBtn.click();
      }
      if (STATE.autoSubmitOrder) {
        const placeBtn = findClickable(document, PLACE_ORDER_PATTERNS);
        if (placeBtn) {
          placeBtn.click();
          console.info('[ChotNhanh Tri An] Da dat hang COD cho nick:', STATE.expectedAccount);
        }
      }
      return;
    }

    if (snipedOrdersThisSession >= STATE.maxOrdersPerSession) return;

    // Buoc 2: Quet gio hang TikTok Live hoac the san pham TikTok Shop dang mo
    const cards = Array.from(
      document.querySelectorAll('[data-e2e*="product"], [class*="product-card"], [class*="ShoppingBag"], [class*="PinCard"]')
    );
    const channelHandle = getActiveChannelHandle();

    for (const card of cards) {
      const text = (card.textContent || '').trim();
      if (!text || text.length < 6) continue;

      const priceMatch = text.match(/(\\d{1,3}(?:[.,]\\d{3})+|\\d+)\\s*(?:đ|₫|vnd)/i);
      const livePrice = priceMatch ? parseVnd(priceMatch[1]) : null;
      if (livePrice === null) continue;

      const linkEl = card.querySelector('a[href*="tiktok.com"]');
      const productUrl = linkEl ? linkEl.href : window.location.href;
      const cardKey = (text.slice(0, 80) + '|' + livePrice).toLowerCase();

      enqueueBridgePush({
        title: text.slice(0, 120),
        channelHandle: channelHandle,
        sellerName: channelHandle.replace(/^@/, ''),
        livePrice: livePrice,
        listedPrice: Math.max(livePrice, STATE.maxPriceVnd),
        realMarketPrice: null,
        productUrl: productUrl,
      });

      if (snipedCards.has(cardKey)) continue;
      if (livePrice > STATE.maxPriceVnd) continue;
      if (STATE.mode === 'tri_an_only' && !isAppreciationDeal(text, livePrice)) continue;

      const buyBtn = findClickable(card, BUY_PATTERNS);
      if (buyBtn) {
        snipedCards.add(cardKey);
        snipedOrdersThisSession += 1;
        console.info(
          '[ChotNhanh Tri An] Phat hien deal ' + livePrice + 'd <= tran ' + STATE.maxPriceVnd + 'd (' + STATE.mode + ') -> Chot COD!'
        );
        buyBtn.click();
        return;
      }
    }
  }

  let debounceTimer = null;
  function scheduleDebouncedScan() {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(function () {
      debounceTimer = null;
      scanTikTokPage();
    }, STATE.debounceMs);
  }

  const observer = new MutationObserver(scheduleDebouncedScan);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  setInterval(scanTikTokPage, Math.max(900, STATE.queueIntervalMs));
  setInterval(syncConfigFromApp, 2500);
  syncConfigFromApp();

  console.info(
    '[ChotNhanh Tri An] San sang | Tran gia: ' + STATE.maxPriceVnd + 'd | Che do: ' + STATE.mode + ' | Nick: ' + STATE.expectedAccount
  );
})();
`;
}
