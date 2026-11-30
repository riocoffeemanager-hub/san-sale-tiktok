import type { DealSourceLink, LiveDeal } from '../types/sniper';
import { parseTikTokShopUrl } from './tiktokShopLink';
import { parseLiveChannelInput } from './liveAutoSnipe';

export interface PublicTikTokProbeResult {
  reachable: boolean;
  httpStatus: number | null;
  isLikelyLive: boolean;
  pageTitle: string | null;
  ogImage: string | null;
  detectedPriceVnd: number | null;
  note: string;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

export function isSafeHttpsUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function extractPublicTikTokMeta(
  html: string,
  httpStatus: number
): PublicTikTokProbeResult {
  const safeHtml = typeof html === 'string' ? html.slice(0, 250_000) : '';

  const ogTitleMatch =
    /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']{2,220})["']/i.exec(safeHtml) ||
    /<meta[^>]+content=["']([^"']{2,220})["'][^>]+property=["']og:title["']/i.exec(safeHtml) ||
    /<title[^>]*>([^<]{2,220})<\/title>/i.exec(safeHtml);

  const ogImageMatch =
    /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']{8,400})["']/i.exec(safeHtml) ||
    /<meta[^>]+content=["']([^"']{8,400})["'][^>]+property=["']og:image["']/i.exec(safeHtml);

  const pageTitle = ogTitleMatch ? decodeHtmlEntities(ogTitleMatch[1]) : null;
  const rawImage = ogImageMatch ? decodeHtmlEntities(ogImageMatch[1]) : null;
  const ogImage = isSafeHttpsUrl(rawImage) ? rawImage : null;

  // Detect live room signals in TikTok public HTML payload (status:2 or "isLive":true or LiveRoomInfo)
  const isLikelyLive =
    /"isLive"\s*:\s*true/i.test(safeHtml) ||
    /"status"\s*:\s*2\b/.test(safeHtml) ||
    /\bis LIVE\b/i.test(pageTitle || '') ||
    /đang phát trực tiếp/i.test(pageTitle || '');

  // Extract JSON-LD or structured price if publicly embedded
  let detectedPriceVnd: number | null = null;
  const priceMatch = /"price"\s*:\s*"?(\d{3,9})"?/i.exec(safeHtml);
  if (priceMatch) {
    const parsed = Number(priceMatch[1]);
    if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 500_000_000) {
      detectedPriceVnd = Math.round(parsed);
    }
  }

  return {
    reachable: httpStatus >= 200 && httpStatus < 400,
    httpStatus,
    isLikelyLive,
    pageTitle,
    ogImage,
    detectedPriceVnd,
    note: isLikelyLive
      ? 'Phát hiện tín hiệu phòng livestream đang hoạt động công khai trên TikTok.'
      : httpStatus >= 200 && httpStatus < 400
      ? 'Đã kết nối trang TikTok công khai và tiến hành đối chiếu sản phẩm & giá thị trường thực tế.'
      : `TikTok phản hồi mã HTTP ${httpStatus}; hệ thống tiếp tục đối chiếu giá thực tế từ nguồn web công khai.`,
  };
}

interface RawGroundedDealItem {
  title?: unknown;
  shopName?: unknown;
  category?: unknown;
  livePrice?: unknown;
  listedOriginalPrice?: unknown;
  realMarketPrice?: unknown;
  shippingFee?: unknown;
  productUrl?: unknown;
  marketSources?: unknown;
}

export function extractJsonFromModelText(rawText: string): unknown {
  const trimmed = (rawText || '').trim();
  if (!trimmed) return null;

  // Strip optional markdown code fences
  const fenceMatch = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    // Try extracting the outermost JSON object or array
    const objStart = candidate.indexOf('{');
    const objEnd = candidate.lastIndexOf('}');
    if (objStart >= 0 && objEnd > objStart) {
      try {
        return JSON.parse(candidate.slice(objStart, objEnd + 1));
      } catch {
        // continue
      }
    }
    const arrStart = candidate.indexOf('[');
    const arrEnd = candidate.lastIndexOf(']');
    if (arrStart >= 0 && arrEnd > arrStart) {
      try {
        return JSON.parse(candidate.slice(arrStart, arrEnd + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

export function parseGroundedRealDealsJson(
  rawText: string,
  groundingSources: DealSourceLink[],
  fallbackChannel: {
    id: string;
    shopName: string;
    handle: string;
    canonicalUrl: string;
  }
): LiveDeal[] {
  const parsed = extractJsonFromModelText(rawText);
  if (!parsed) return [];

  const rawArray: RawGroundedDealItem[] = Array.isArray(parsed)
    ? (parsed as RawGroundedDealItem[])
    : typeof parsed === 'object' && parsed !== null && Array.isArray((parsed as { deals?: unknown }).deals)
    ? ((parsed as { deals: RawGroundedDealItem[] }).deals)
    : [];

  const safeSources: DealSourceLink[] = groundingSources
    .filter((s) => isSafeHttpsUrl(s.uri))
    .slice(0, 6)
    .map((s) => ({
      title: (s.title || new URL(s.uri).hostname).trim().slice(0, 80),
      uri: s.uri.trim(),
    }));

  const nowIso = new Date().toISOString();
  const ts = Date.now();
  const normalized: LiveDeal[] = [];

  for (let i = 0; i < rawArray.length && normalized.length < 8; i += 1) {
    const item = rawArray[i];
    if (!item || typeof item !== 'object') continue;

    const title = typeof item.title === 'string' ? item.title.trim().slice(0, 140) : '';
    const livePrice = Number(item.livePrice);
    const realMarketPrice = Number(item.realMarketPrice);
    const listedOriginalRaw = Number(item.listedOriginalPrice);
    const shippingFeeRaw = Number(item.shippingFee ?? 0);

    if (!title || title.length < 4) continue;
    if (!Number.isFinite(livePrice) || livePrice < 0 || livePrice > 500_000_000) continue;
    if (!Number.isFinite(realMarketPrice) || realMarketPrice < 1000 || realMarketPrice > 500_000_000) {
      continue;
    }

    const listedOriginalPrice =
      Number.isFinite(listedOriginalRaw) && listedOriginalRaw >= livePrice
        ? Math.round(listedOriginalRaw)
        : Math.max(Math.round(livePrice), Math.round(realMarketPrice));

    const shippingFee =
      Number.isFinite(shippingFeeRaw) && shippingFeeRaw >= 0 && shippingFeeRaw <= 200_000
        ? Math.round(shippingFeeRaw)
        : 0;

    const shopName =
      typeof item.shopName === 'string' && item.shopName.trim()
        ? item.shopName.trim().slice(0, 80)
        : fallbackChannel.shopName;

    const category =
      typeof item.category === 'string' && item.category.trim()
        ? item.category.trim().slice(0, 40)
        : 'TikTok Shop';

    const marketSources = Array.isArray(item.marketSources)
      ? item.marketSources
          .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
          .map((s) => s.trim().slice(0, 80))
          .slice(0, 4)
      : safeSources.map((s) => s.title).slice(0, 3);

    const productUrl = isSafeHttpsUrl(item.productUrl)
      ? item.productUrl.trim()
      : fallbackChannel.canonicalUrl;

    normalized.push({
      id: `real-scan-${ts}-${i}`,
      channelId: fallbackChannel.id,
      shopName,
      shopHandle: fallbackChannel.handle,
      title,
      category,
      productUrl,
      sourceLinks: safeSources,
      dataOrigin: 'web_scan',
      livePrice: Math.round(livePrice),
      listedOriginalPrice,
      realMarketPrice: Math.round(realMarketPrice),
      shippingFee,
      marketSources:
        marketSources.length > 0 ? marketSources : ['Đối chiếu giá thị trường qua Google Search'],
      stockRemaining: 10,
      stockTotal: 20,
      expiresInSec: 300,
      droppedAt: nowIso,
      sniped: false,
    });
  }

  return normalized;
}

export interface SanitizedIngestedDeal {
  valid: boolean;
  error?: string;
  deal?: {
    channelHandle: string;
    shopName: string;
    title: string;
    category: string;
    livePrice: number;
    listedOriginalPrice: number;
    realMarketPrice: number | null;
    productUrl: string;
    imageUrl?: string;
  };
}

export function sanitizeIngestedLiveDeal(body: unknown): SanitizedIngestedDeal {
  if (!body || typeof body !== 'object') {
    return { valid: false, error: 'Dữ liệu sản phẩm livestream không hợp lệ.' };
  }
  const input = body as Record<string, unknown>;

  const title = typeof input.title === 'string' ? input.title.trim().slice(0, 140) : '';
  if (title.length < 3) {
    return { valid: false, error: 'Thiếu tên sản phẩm từ giỏ hàng livestream.' };
  }

  const livePrice = Number(input.livePrice);
  if (!Number.isFinite(livePrice) || livePrice < 0 || livePrice > 500_000_000) {
    return { valid: false, error: 'Giá live không hợp lệ.' };
  }

  const listedRaw = Number(input.listedOriginalPrice);
  const listedOriginalPrice =
    Number.isFinite(listedRaw) && listedRaw >= livePrice
      ? Math.round(listedRaw)
      : Math.round(livePrice);

  const marketRaw = Number(input.realMarketPrice);
  const realMarketPrice =
    Number.isFinite(marketRaw) && marketRaw >= 1000 && marketRaw <= 500_000_000
      ? Math.round(marketRaw)
      : null;

  const rawChannel = typeof input.channelHandle === 'string' ? input.channelHandle : '';
  const parsedChannel = parseLiveChannelInput(rawChannel);
  if (!parsedChannel.valid) {
    return { valid: false, error: parsedChannel.error || 'ID kênh live không hợp lệ.' };
  }

  let productUrl = parsedChannel.liveUrl;
  if (typeof input.productUrl === 'string' && input.productUrl.trim()) {
    const parsedShop = parseTikTokShopUrl(input.productUrl);
    if (!parsedShop.valid) {
      return { valid: false, error: 'Link sản phẩm đẩy lên phải thuộc tên miền TikTok Shop chính thức.' };
    }
    productUrl = parsedShop.canonicalUrl;
  }

  const imageUrl = isSafeHttpsUrl(input.imageUrl) ? input.imageUrl.trim() : undefined;
  const shopName =
    typeof input.shopName === 'string' && input.shopName.trim()
      ? input.shopName.trim().slice(0, 80)
      : parsedChannel.displayName;
  const category =
    typeof input.category === 'string' && input.category.trim()
      ? input.category.trim().slice(0, 40)
      : 'TikTok Live';

  return {
    valid: true,
    deal: {
      channelHandle: parsedChannel.handle,
      shopName,
      title,
      category,
      livePrice: Math.round(livePrice),
      listedOriginalPrice,
      realMarketPrice,
      productUrl,
      imageUrl,
    },
  };
}
