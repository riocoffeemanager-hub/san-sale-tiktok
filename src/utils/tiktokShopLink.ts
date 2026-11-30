import type { RealCheckoutTarget } from '../types/sniper';

export interface ParsedTikTokShopUrl {
  valid: boolean;
  kind: 'product' | 'live' | 'shortlink' | 'unknown';
  productId?: string;
  shopHandle?: string;
  canonicalUrl: string;
  error?: string;
}

const ALLOWED_SHOP_HOSTS = new Set([
  'tiktok.com',
  'www.tiktok.com',
  'm.tiktok.com',
  'shop.tiktok.com',
  'shop-vn.tiktok.com',
  'vt.tiktok.com',
  'vm.tiktok.com',
]);

export function parseTikTokShopUrl(rawInput: string): ParsedTikTokShopUrl {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      valid: false,
      kind: 'unknown',
      canonicalUrl: '',
      error: 'Vui lòng dán đường dẫn sản phẩm hoặc phòng livestream TikTok Shop.',
    };
  }

  // Allow users to paste a pure numeric TikTok Shop product ID directly (10-22 digits)
  if (/^\d{10,22}$/.test(trimmed)) {
    return {
      valid: true,
      kind: 'product',
      productId: trimmed,
      canonicalUrl: `https://shop.tiktok.com/view/product/${trimmed}`,
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      kind: 'unknown',
      canonicalUrl: '',
      error:
        'Đường dẫn không hợp lệ. Ví dụ: https://shop.tiktok.com/view/product/1729482910482910482 hoặc mã ID sản phẩm.',
    };
  }

  if (parsed.protocol !== 'https:') {
    return {
      valid: false,
      kind: 'unknown',
      canonicalUrl: '',
      error: 'Chỉ chấp nhận đường dẫn bảo mật https:// của TikTok Shop.',
    };
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_SHOP_HOSTS.has(host)) {
    return {
      valid: false,
      kind: 'unknown',
      canonicalUrl: '',
      error: 'Link phải thuộc tên miền chính thức tiktok.com hoặc shop.tiktok.com.',
    };
  }

  if (host === 'vt.tiktok.com' || host === 'vm.tiktok.com') {
    const code = parsed.pathname.replace(/^\/+|\/+$/g, '');
    if (!code || !/^[a-zA-Z0-9_-]{4,32}$/.test(code)) {
      return {
        valid: false,
        kind: 'unknown',
        canonicalUrl: '',
        error: 'Link rút gọn TikTok không đúng định dạng.',
      };
    }
    return {
      valid: true,
      kind: 'shortlink',
      canonicalUrl: `https://${host}/${code}`,
    };
  }

  // Product URL patterns: /view/product/<id>, /product/<id>, /shop/pdp/<id>
  const productMatch = /\/(?:view\/product|product|shop\/pdp)\/(\d{8,24})/i.exec(parsed.pathname);
  if (productMatch) {
    const productId = productMatch[1];
    return {
      valid: true,
      kind: 'product',
      productId,
      canonicalUrl: `https://shop.tiktok.com/view/product/${productId}`,
    };
  }

  // Livestream room pattern: /@handle/live
  const liveMatch = /^\/(@[a-zA-Z0-9._]{2,24})\/live\/?$/i.exec(parsed.pathname);
  if (liveMatch) {
    const shopHandle = liveMatch[1].toLowerCase();
    return {
      valid: true,
      kind: 'live',
      shopHandle,
      canonicalUrl: `https://www.tiktok.com/${shopHandle}/live`,
    };
  }

  return {
    valid: false,
    kind: 'unknown',
    canonicalUrl: '',
    error:
      'Không nhận diện được mã sản phẩm (/view/product/...) hoặc phòng live (/@shop/live) trong link TikTok.',
  };
}

function isPrivateOrBlockedHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    h === 'localhost' ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h === '::1' ||
    h === '0.0.0.0' ||
    h.startsWith('fe80:') ||
    h.startsWith('fc') ||
    h.startsWith('fd')
  ) {
    return true;
  }

  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }

  return false;
}

export function validateWebhookUrl(raw: string): { valid: boolean; url?: string; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, error: 'Vui lòng nhập đường dẫn Webhook HTTPS.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Đường dẫn Webhook không đúng định dạng URL.' };
  }

  if (parsed.protocol !== 'https:') {
    return { valid: false, error: 'Webhook bắt buộc sử dụng giao thức bảo mật HTTPS.' };
  }

  if (isPrivateOrBlockedHost(parsed.hostname)) {
    return {
      valid: false,
      error: 'Không cho phép gửi Webhook tới địa chỉ nội bộ hoặc localhost.',
    };
  }

  return { valid: true, url: parsed.toString() };
}

export function computeSecondsUntilDrop(dropTimeHHMMSS: string, now: Date = new Date()): number | null {
  const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(dropTimeHHMMSS.trim());
  if (!match) return null;

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = Number(match[3] ?? '0');

  if (hours > 23 || minutes > 59 || seconds > 59) return null;

  const target = new Date(now.getTime());
  target.setHours(hours, minutes, seconds, 0);

  let diffSec = Math.round((target.getTime() - now.getTime()) / 1000);
  if (diffSec < 0) {
    diffSec += 24 * 3600;
  }
  return diffSec;
}

export interface HelperScriptOptions {
  preferCod: boolean;
  autoSubmitOrder: boolean;
  tiktokAccountHandle: string;
}

export function generateTikTokCheckoutScript(
  target: RealCheckoutTarget,
  options: HelperScriptOptions
): string {
  const config = {
    targetId: target.id,
    productId: target.productId ?? '',
    canonicalUrl: target.canonicalUrl,
    title: target.title,
    skuKeyword: target.skuKeyword.trim(),
    quantity: Math.max(1, Math.min(5, target.quantity)),
    maxPriceVnd: Math.max(0, Math.round(target.maxPriceVnd)),
    dropTime: target.dropTime,
    preferCod: options.preferCod,
    autoSubmitOrder: options.autoSubmitOrder,
    expectedAccount: options.tiktokAccountHandle,
    buyerNote: target.buyerNote.trim(),
  };

  const serializedConfig = JSON.stringify(config, null, 2);

  return `// ==UserScript==
// @name         ChotNhanh Live — Tro Ly Chot COD TikTok Shop (${target.productId || target.id})
// @namespace    https://chotnhanh.live
// @version      1.0.0
// @description  Tu dong kiem tra gia tran, chon phan loai va uu tien COD tren tab TikTok Shop da dang nhap cua ban
// @match        https://shop.tiktok.com/*
// @match        https://shop-vn.tiktok.com/*
// @match        https://www.tiktok.com/*
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  const CONFIG = ${serializedConfig};

  const BUY_PATTERNS = [/mua ngay/i, /buy now/i, /chốt đơn/i, /mua với voucher/i];
  const COD_PATTERNS = [/thanh toán khi nhận hàng/i, /cash on delivery/i, /\\bcod\\b/i];
  const PLACE_ORDER_PATTERNS = [/đặt hàng/i, /place order/i, /xác nhận đặt/i];

  function parseVndFromText(text) {
    const cleaned = (text || '').replace(/[^0-9]/g, '');
    return cleaned ? parseInt(cleaned, 10) : null;
  }

  function findClickableByPatterns(patterns) {
    const nodes = Array.from(document.querySelectorAll('button, [role="button"], label, div'));
    return nodes.find((el) => {
      const text = (el.textContent || '').trim();
      if (!text || text.length > 60) return false;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return false;
      return patterns.some((rx) => rx.test(text));
    });
  }

  function checkPriceCeiling() {
    const priceEl = document.querySelector('[data-e2e*="price"], [class*="price"]');
    if (!priceEl) return true;
    const detected = parseVndFromText(priceEl.textContent);
    if (detected === null) return true;
    if (detected > CONFIG.maxPriceVnd) {
      console.warn('[ChotNhanh] Gia hien tai (' + detected + 'd) vuot gia tran (' + CONFIG.maxPriceVnd + 'd). Tam dung.');
      return false;
    }
    return true;
  }

  function runCheckoutStep() {
    if (CONFIG.productId && !window.location.href.includes(CONFIG.productId) && !window.location.href.includes('checkout')) {
      return;
    }

    // 1. Chon phan loai SKU neu da khai bao
    if (CONFIG.skuKeyword) {
      const skuRx = new RegExp(CONFIG.skuKeyword.replace(/[.*+?^\${}()|[\\]\\\\]/g, '\\\\$&'), 'i');
      const skuBtn = findClickableByPatterns([skuRx]);
      if (skuBtn && !skuBtn.getAttribute('aria-selected')) {
        skuBtn.click();
      }
    }

    // 2. Kiem tra gia tran truoc khi bam Mua Ngay
    if (!window.location.href.includes('checkout')) {
      if (!checkPriceCeiling()) return;
      const buyBtn = findClickableByPatterns(BUY_PATTERNS);
      if (buyBtn) {
        buyBtn.click();
      }
      return;
    }

    // 3. O trang thanh toan: uu tien chon COD
    if (CONFIG.preferCod) {
      const codEl = findClickableByPatterns(COD_PATTERNS);
      if (codEl) {
        codEl.click();
      }
    }

    // 4. Dat hang neu bat che do tu bam cuoi
    if (CONFIG.autoSubmitOrder) {
      const submitBtn = findClickableByPatterns(PLACE_ORDER_PATTERNS);
      if (submitBtn) {
        submitBtn.click();
        console.info('[ChotNhanh] Da kich hoat nut Dat hang COD cho:', CONFIG.title);
      }
    } else {
      console.info('[ChotNhanh] Da chon san COD — vui long bam Dat hang de xac nhan cuoi.');
    }
  }

  const observer = new MutationObserver(() => runCheckoutStep());
  observer.observe(document.documentElement, { childList: true, subtree: true });
  setTimeout(runCheckoutStep, 300);
  console.info('[ChotNhanh] Tro ly chot COD da san sang cho:', CONFIG.title, '| Gia tran:', CONFIG.maxPriceVnd + 'd');
})();
`;
}
