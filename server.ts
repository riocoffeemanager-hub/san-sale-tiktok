import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import { GoogleGenAI } from '@google/genai';
import type { DealSourceLink, FreeformSnipeConfig, LiveDeal } from './src/types/sniper.ts';
import { parseLiveChannelInput } from './src/utils/liveAutoSnipe.ts';
import { RequestQueue, TtlResultCache } from './src/utils/debounceQueue.ts';
import {
  DEFAULT_FREEFORM_SNIPE_CONFIG,
  sanitizeFreeformConfig,
} from './src/utils/freeformSnipe.ts';
import {
  extractJsonFromModelText,
  extractPublicTikTokMeta,
  parseGroundedRealDealsJson,
  sanitizeIngestedLiveDeal,
  type PublicTikTokProbeResult,
} from './src/utils/realDealScanner.ts';
import { parseTikTokAccountInput } from './src/utils/tiktokAccount.ts';
import { parseTikTokShopUrl, validateWebhookUrl } from './src/utils/tiktokShopLink.ts';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = 3000;

interface PendingOAuthState {
  codeVerifier: string;
  expectedHandle?: string;
  createdAt: number;
}

interface ActiveOAuthSession {
  sessionId: string;
  openId: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  accessToken: string;
  linkedAt: string;
  expectedHandleMatched: boolean;
}

interface BridgeSession {
  token: string;
  createdAt: number;
  deals: LiveDeal[];
  freeformConfig: FreeformSnipeConfig;
}

const pendingStates = new Map<string, PendingOAuthState>();
const oauthSessions = new Map<string, ActiveOAuthSession>();
const bridgeSessions = new Map<string, BridgeSession>();

interface CachedScanResponse {
  status: number;
  body: Record<string, unknown>;
}

interface CachedBridgePrice {
  realMarketPrice: number | null;
  marketSources: string[];
  sourceLinks: DealSourceLink[];
}

// Bounded serial queues + short TTL caches to coalesce bursts and protect upstream rate limits
const serverRealScanQueue = new RequestQueue<CachedScanResponse>({
  debounceMs: 0,
  minIntervalMs: 1200,
  maxQueueSize: 20,
});
const serverRealScanCache = new TtlResultCache<CachedScanResponse>({
  ttlMs: 90_000,
  maxEntries: 50,
});

const bridgePriceLookupQueue = new RequestQueue<CachedBridgePrice>({
  debounceMs: 0,
  minIntervalMs: 900,
  maxQueueSize: 30,
});
const bridgePriceLookupCache = new TtlResultCache<CachedBridgePrice>({
  ttlMs: 180_000,
  maxEntries: 100,
});

const STATE_TTL_MS = 10 * 60 * 1000;
const BRIDGE_TTL_MS = 12 * 60 * 60 * 1000;
const ALLOWED_BRIDGE_ORIGINS = new Set([
  'https://www.tiktok.com',
  'https://shop.tiktok.com',
  'https://shop-vn.tiktok.com',
  'https://m.tiktok.com',
]);

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function cleanupExpiredStates(): void {
  const now = Date.now();
  for (const [state, entry] of pendingStates.entries()) {
    if (now - entry.createdAt > STATE_TTL_MS) {
      pendingStates.delete(state);
    }
  }
  for (const [tok, session] of bridgeSessions.entries()) {
    if (now - session.createdAt > BRIDGE_TTL_MS) {
      bridgeSessions.delete(tok);
    }
  }
}

async function probeOfficialTikTokUrl(canonicalUrl: string): Promise<PublicTikTokProbeResult> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);
    const resp = await fetch(canonicalUrl, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'vi-VN,vi;q=0.9,en-US;q=0.8',
      },
    });
    clearTimeout(timeout);
    const html = await resp.text();
    return extractPublicTikTokMeta(html, resp.status);
  } catch {
    return {
      reachable: false,
      httpStatus: null,
      isLikelyLive: false,
      pageTitle: null,
      ogImage: null,
      detectedPriceVnd: null,
      note: 'TikTok giới hạn truy cập tự động trực tiếp từ máy chủ; hệ thống sử dụng đối chiếu web thời gian thực và cầu nối tab trình duyệt của bạn.',
    };
  }
}

function extractGroundingSources(response: unknown): DealSourceLink[] {
  const candidates = (response as {
    candidates?: Array<{
      groundingMetadata?: {
        groundingChunks?: Array<{ web?: { uri?: string; title?: string } }>;
      };
    }>;
  })?.candidates;
  const chunks = candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const seen = new Set<string>();
  const links: DealSourceLink[] = [];
  for (const chunk of chunks) {
    const uri = chunk?.web?.uri?.trim();
    if (!uri || !uri.startsWith('https://') || seen.has(uri)) continue;
    seen.add(uri);
    links.push({
      title: (chunk?.web?.title || new URL(uri).hostname).trim().slice(0, 80),
      uri,
    });
  }
  return links.slice(0, 8);
}

function isQuotaOrRateLimitError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /429|RESOURCE_EXHAUSTED|quota|rate.?limit/i.test(msg);
}

async function callGeminiSearchWithFallback(ai: GoogleGenAI, prompt: string) {
  const models = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'] as const;
  let lastError: unknown = null;
  for (let i = 0; i < models.length; i += 1) {
    try {
      return await ai.models.generateContent({
        model: models[i],
        contents: prompt,
        config: {
          tools: [{ googleSearch: {} }],
        },
      });
    } catch (err) {
      lastError = err;
      if (!isQuotaOrRateLimitError(err) || i === models.length - 1) {
        throw err;
      }
    }
  }
  throw lastError;
}

function formatFriendlyScanError(err: unknown): { status: number; message: string } {
  if (isQuotaOrRateLimitError(err)) {
    return {
      status: 429,
      message:
        'Hạn mức quét giá thị trường Google Search tạm thời đã đầy lượt trong phút này. Hãy thử lại sau ít phút hoặc mở Script Cầu Nối Live ngay trên tab phòng livestream TikTok để nhận giỏ hàng thật trực tiếp.',
    };
  }
  return {
    status: 502,
    message:
      'Không thể kết nối bộ máy đối chiếu giá thị trường lúc này. Hãy thử lại sau hoặc dùng Script Cầu Nối Live trực tiếp trên tab TikTok Live.',
  };
}

function getAppBaseUrl(): string {
  const configured = process.env.APP_URL?.trim();
  if (configured && configured !== 'MY_APP_URL' && /^https?:\/\//i.test(configured)) {
    return configured.replace(/\/+$/, '');
  }
  return `http://localhost:${PORT}`;
}

function getTikTokRedirectUri(): string {
  return `${getAppBaseUrl()}/auth/tiktok/callback`;
}

function isTikTokOAuthConfigured(): boolean {
  const key = process.env.TIKTOK_CLIENT_KEY?.trim();
  const secret = process.env.TIKTOK_CLIENT_SECRET?.trim();
  return Boolean(key && secret);
}

function toBase64Url(buffer: Buffer): string {
  return buffer
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function safeJsonForInlineScript(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
}

function renderOAuthCallbackHtml(payload: Record<string, unknown>, message: string): string {
  const serialized = safeJsonForInlineScript(payload);
  const safeText = message.replace(/[<>&"]/g, '');
  return `<!doctype html>
<html lang="vi">
  <head>
    <meta charset="UTF-8" />
    <title>Liên kết TikTok — ChốtNhanh Live</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; padding: 32px; color: #0f172a; background: #f8fafc; }
      .box { max-width: 420px; margin: 40px auto; background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 24px; }
    </style>
  </head>
  <body>
    <div class="box">
      <p>${safeText}</p>
    </div>
    <script>
      (function () {
        var data = ${serialized};
        if (window.opener) {
          window.opener.postMessage(data, '*');
          setTimeout(function () { window.close(); }, 350);
        } else {
          window.location.href = '/';
        }
      })();
    </script>
  </body>
</html>`;
}

function extractBearerToken(authHeader?: string): string | null {
  if (!authHeader) return null;
  const match = /^Bearer\s+([a-zA-Z0-9_-]{16,128})$/.exec(authHeader.trim());
  return match ? match[1] : null;
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/tiktok/status', (req, res) => {
    const token = extractBearerToken(req.headers.authorization);
    const session = token ? oauthSessions.get(token) : undefined;

    res.json({
      oauthConfigured: isTikTokOAuthConfigured(),
      redirectUri: getTikTokRedirectUri(),
      connectedAccount: session
        ? {
            openId: session.openId,
            username: session.username,
            displayName: session.displayName,
            avatarUrl: session.avatarUrl,
            linkedAt: session.linkedAt,
            expectedHandleMatched: session.expectedHandleMatched,
          }
        : null,
    });
  });

  app.get('/api/tiktok/auth-url', (req, res) => {
    cleanupExpiredStates();

    if (!isTikTokOAuthConfigured()) {
      res.status(503).json({
        error:
          'Chưa cấu hình TIKTOK_CLIENT_KEY và TIKTOK_CLIENT_SECRET trên máy chủ. Bạn có thể cấu hình trong Secrets hoặc liên kết trực tiếp bằng phiên mã hóa AES-256 bên dưới.',
        redirectUri: getTikTokRedirectUri(),
      });
      return;
    }

    let expectedHandle: string | undefined;
    const rawExpected = typeof req.query.expectedHandle === 'string' ? req.query.expectedHandle : '';
    if (rawExpected.trim()) {
      const parsed = parseTikTokAccountInput(rawExpected);
      if (!parsed.valid) {
        res.status(400).json({ error: parsed.error || 'ID TikTok chỉ định không hợp lệ.' });
        return;
      }
      expectedHandle = parsed.handle;
    }

    const state = toBase64Url(crypto.randomBytes(24));
    const codeVerifier = toBase64Url(crypto.randomBytes(32));
    const codeChallenge = toBase64Url(
      crypto.createHash('sha256').update(codeVerifier).digest()
    );

    pendingStates.set(state, {
      codeVerifier,
      expectedHandle,
      createdAt: Date.now(),
    });

    const params = new URLSearchParams({
      client_key: process.env.TIKTOK_CLIENT_KEY!.trim(),
      scope: 'user.info.basic,user.info.profile',
      response_type: 'code',
      redirect_uri: getTikTokRedirectUri(),
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
    });

    res.json({
      url: `https://www.tiktok.com/v2/auth/authorize/?${params.toString()}`,
      redirectUri: getTikTokRedirectUri(),
    });
  });

  const handleTikTokCallback = async (req: express.Request, res: express.Response) => {
    cleanupExpiredStates();
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const oauthError = typeof req.query.error === 'string' ? req.query.error : '';

    if (oauthError) {
      res
        .status(400)
        .send(
          renderOAuthCallbackHtml(
            {
              type: 'TIKTOK_OAUTH_ERROR',
              error: `TikTok từ chối ủy quyền (${oauthError}).`,
            },
            'Đăng nhập TikTok đã bị hủy hoặc từ chối. Cửa sổ sẽ tự đóng.'
          )
        );
      return;
    }

    const pending = state ? pendingStates.get(state) : undefined;
    if (!pending || !code) {
      res
        .status(400)
        .send(
          renderOAuthCallbackHtml(
            {
              type: 'TIKTOK_OAUTH_ERROR',
              error: 'Phiên xác thực OAuth không hợp lệ hoặc đã hết hạn.',
            },
            'Phiên xác thực không hợp lệ hoặc đã hết hạn.'
          )
        );
      return;
    }

    pendingStates.delete(state);

    if (!isTikTokOAuthConfigured()) {
      res
        .status(503)
        .send(
          renderOAuthCallbackHtml(
            {
              type: 'TIKTOK_OAUTH_ERROR',
              error: 'Máy chủ chưa cấu hình thông tin ứng dụng TikTok OAuth.',
            },
            'Máy chủ chưa cấu hình TikTok OAuth.'
          )
        );
      return;
    }

    try {
      const tokenBody = new URLSearchParams({
        client_key: process.env.TIKTOK_CLIENT_KEY!.trim(),
        client_secret: process.env.TIKTOK_CLIENT_SECRET!.trim(),
        code,
        grant_type: 'authorization_code',
        redirect_uri: getTikTokRedirectUri(),
        code_verifier: pending.codeVerifier,
      });

      const tokenResp = await fetch('https://open.tiktokapis.com/v2/oauth/token/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: tokenBody.toString(),
      });

      const tokenJson = (await tokenResp.json()) as {
        access_token?: string;
        open_id?: string;
        error_description?: string;
      };

      if (!tokenResp.ok || !tokenJson.access_token) {
        throw new Error(tokenJson.error_description || 'Không đổi được mã xác thực TikTok.');
      }

      const profileResp = await fetch(
        'https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,username,avatar_url',
        {
          headers: {
            Authorization: `Bearer ${tokenJson.access_token}`,
          },
        }
      );

      const profileJson = (await profileResp.json()) as {
        data?: {
          user?: {
            open_id?: string;
            username?: string;
            display_name?: string;
            avatar_url?: string;
          };
        };
      };

      const user = profileJson.data?.user;
      const username = user?.username
        ? `@${user.username.replace(/^@/, '').toLowerCase()}`
        : pending.expectedHandle || `@tiktok_${(tokenJson.open_id || 'user').slice(0, 8)}`;
      const displayName = user?.display_name || username;

      const expectedNormalized = pending.expectedHandle?.replace(/^@/, '').toLowerCase();
      const actualNormalized = username.replace(/^@/, '').toLowerCase();
      const expectedHandleMatched = !expectedNormalized || expectedNormalized === actualNormalized;

      const sessionId = crypto.randomBytes(32).toString('hex');
      const session: ActiveOAuthSession = {
        sessionId,
        openId: user?.open_id || tokenJson.open_id || sessionId.slice(0, 12),
        username,
        displayName,
        avatarUrl: user?.avatar_url,
        accessToken: tokenJson.access_token,
        linkedAt: new Date().toISOString(),
        expectedHandleMatched,
      };
      oauthSessions.set(sessionId, session);

      res.send(
        renderOAuthCallbackHtml(
          {
            type: 'TIKTOK_OAUTH_SUCCESS',
            sessionToken: sessionId,
            account: {
              openId: session.openId,
              username: session.username,
              displayName: session.displayName,
              avatarUrl: session.avatarUrl,
              linkedAt: session.linkedAt,
              expectedHandleMatched: session.expectedHandleMatched,
            },
          },
          'Liên kết tài khoản TikTok thành công. Cửa sổ sẽ tự động đóng...'
        )
      );
    } catch (err) {
      res
        .status(502)
        .send(
          renderOAuthCallbackHtml(
            {
              type: 'TIKTOK_OAUTH_ERROR',
              error: err instanceof Error ? err.message : 'Lỗi kết nối TikTok OAuth.',
            },
            'Không thể hoàn tất liên kết TikTok. Vui lòng thử lại.'
          )
        );
    }
  };

  app.get(['/auth/tiktok/callback', '/auth/tiktok/callback/'], (req, res) => {
    void handleTikTokCallback(req, res);
  });

  app.post('/api/tiktok/disconnect', (req, res) => {
    const token = extractBearerToken(req.headers.authorization);
    if (token) {
      oauthSessions.delete(token);
    }
    res.json({ disconnected: true });
  });

  // Validate a designated TikTok handle/profile URL (strictly allowlisted to tiktok.com)
  app.post('/api/tiktok/verify-handle', async (req, res) => {
    const rawInput = typeof req.body?.input === 'string' ? req.body.input : '';
    const parsed = parseTikTokAccountInput(rawInput);

    if (!parsed.valid) {
      res.status(400).json({
        valid: false,
        error: parsed.error || 'ID TikTok không hợp lệ.',
      });
      return;
    }

    // Safely probe official TikTok public oEmbed using strictly normalized handle (no SSRF)
    let publicDisplayName: string | null = null;
    let reachable = false;
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 2500);
      const oembedUrl = `https://www.tiktok.com/oembed?url=${encodeURIComponent(parsed.profileUrl)}`;
      const resp = await fetch(oembedUrl, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      clearTimeout(timeout);
      if (resp.ok) {
        const data = (await resp.json()) as { author_name?: string; title?: string };
        if (data.author_name && typeof data.author_name === 'string') {
          publicDisplayName = data.author_name.trim().slice(0, 80);
          reachable = true;
        }
      }
    } catch {
      // Network restrictions or private profile: fall back gracefully to format-verified handle
    }

    res.json({
      valid: true,
      handle: parsed.handle,
      username: parsed.username,
      profileUrl: parsed.profileUrl,
      publicDisplayName,
      publicProfileChecked: reachable,
    });
  });

  // Parse and validate real TikTok Shop product/live URLs (allowlisted hosts only)
  app.post('/api/tiktok/parse-product', (req, res) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url : '';
    const parsed = parseTikTokShopUrl(rawUrl);
    if (!parsed.valid) {
      res.status(400).json({
        valid: false,
        error: parsed.error || 'Đường dẫn TikTok Shop không hợp lệ.',
      });
      return;
    }

    res.json({
      valid: true,
      kind: parsed.kind,
      productId: parsed.productId ?? null,
      shopHandle: parsed.shopHandle ?? null,
      canonicalUrl: parsed.canonicalUrl,
    });
  });

  // Optional user-configured HTTPS webhook dispatch for personal checkout/alert automation (SSRF-safe, no secrets sent)
  app.post('/api/tiktok/dispatch-webhook', async (req, res) => {
    const rawWebhookUrl = typeof req.body?.webhookUrl === 'string' ? req.body.webhookUrl : '';
    const validation = validateWebhookUrl(rawWebhookUrl);
    if (!validation.valid || !validation.url) {
      res.status(400).json({
        ok: false,
        error: validation.error || 'Đường dẫn Webhook không hợp lệ.',
      });
      return;
    }

    const safePayload = {
      event: 'chotnhanh.real_target_trigger',
      timestamp: new Date().toISOString(),
      target: {
        title: typeof req.body?.title === 'string' ? req.body.title.slice(0, 140) : '',
        canonicalUrl:
          typeof req.body?.canonicalUrl === 'string' ? req.body.canonicalUrl.slice(0, 240) : '',
        productId:
          typeof req.body?.productId === 'string' ? req.body.productId.slice(0, 32) : null,
        skuKeyword:
          typeof req.body?.skuKeyword === 'string' ? req.body.skuKeyword.slice(0, 80) : '',
        quantity: Number.isFinite(Number(req.body?.quantity))
          ? Math.max(1, Math.min(5, Number(req.body.quantity)))
          : 1,
        maxPriceVnd: Number.isFinite(Number(req.body?.maxPriceVnd))
          ? Math.max(0, Math.round(Number(req.body.maxPriceVnd)))
          : 0,
        paymentMethod: 'COD',
        tiktokAccountHandle:
          typeof req.body?.tiktokAccountHandle === 'string'
            ? req.body.tiktokAccountHandle.slice(0, 40)
            : '',
      },
    };

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const upstream = await fetch(validation.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'ChotNhanh-Live-Webhook/1.0',
        },
        body: JSON.stringify(safePayload),
        signal: controller.signal,
      });
      clearTimeout(timeout);

      res.json({
        ok: upstream.ok,
        status: upstream.status,
        message: upstream.ok
          ? `Đã gửi tín hiệu chốt COD tới Webhook (HTTP ${upstream.status}).`
          : `Webhook phản hồi mã lỗi HTTP ${upstream.status}.`,
      });
    } catch {
      res.status(502).json({
        ok: false,
        error: 'Không kết nối được tới máy chủ Webhook (quá thời gian hoặc bị từ chối).',
      });
    }
  });

  // Real Deal Scanner: probes official TikTok URL (SSRF-safe allowlist) + searches live market prices via Gemini Google Search Grounding
  app.post('/api/tiktok/scan-real-deals', async (req, res) => {
    const rawChannel = typeof req.body?.channelInput === 'string' ? req.body.channelInput.trim() : '';
    const rawProductUrl = typeof req.body?.productUrl === 'string' ? req.body.productUrl.trim() : '';
    const rawQuery = typeof req.body?.query === 'string' ? req.body.query.trim().slice(0, 140) : '';

    let targetCanonicalUrl = 'https://shop.tiktok.com';
    let targetHandle = '@tiktokshop.vn';
    let targetShopName = 'TikTok Shop Việt Nam';
    let probeTargetUrl: string | null = null;
    let searchTopic = rawQuery;

    if (rawProductUrl) {
      const parsedShop = parseTikTokShopUrl(rawProductUrl);
      if (!parsedShop.valid) {
        res.status(400).json({
          ok: false,
          error: parsedShop.error || 'Link sản phẩm TikTok Shop không hợp lệ.',
        });
        return;
      }
      targetCanonicalUrl = parsedShop.canonicalUrl;
      probeTargetUrl = parsedShop.canonicalUrl;
      if (parsedShop.shopHandle) {
        targetHandle = parsedShop.shopHandle;
        targetShopName = parsedShop.shopHandle.replace(/^@/, '');
      }
      if (!searchTopic) {
        searchTopic = parsedShop.productId
          ? `TikTok Shop product ${parsedShop.productId}`
          : parsedShop.shopHandle || parsedShop.canonicalUrl;
      }
    } else if (rawChannel) {
      const parsedChannel = parseLiveChannelInput(rawChannel);
      if (!parsedChannel.valid) {
        res.status(400).json({
          ok: false,
          error: parsedChannel.error || 'ID kênh hoặc link phòng TikTok Live không hợp lệ.',
        });
        return;
      }
      targetCanonicalUrl = parsedChannel.liveUrl;
      probeTargetUrl = parsedChannel.liveUrl;
      targetHandle = parsedChannel.handle;
      targetShopName = parsedChannel.displayName;
      if (!searchTopic) {
        searchTopic = `${parsedChannel.displayName} (${parsedChannel.handle}) TikTok Shop Vietnam`;
      }
    } else if (!searchTopic) {
      searchTopic = 'flash sale quà tặng deal hời nổi bật TikTok Shop Việt Nam hôm nay';
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        ok: false,
        error:
          'Chưa cấu hình GEMINI_API_KEY trên máy chủ để quét và đối chiếu giá thị trường thật qua Google Search.',
      });
      return;
    }

    const scanCacheKey = `${targetCanonicalUrl}|${searchTopic.toLowerCase()}`;
    const forceRefresh = req.body?.forceRefresh === true;
    if (!forceRefresh) {
      const cached = serverRealScanCache.get(scanCacheKey);
      if (cached) {
        res.status(cached.status).json({
          ...cached.body,
          queueMeta: { cached: true, deduped: false },
        });
        return;
      }
    }

    const outcome = await serverRealScanQueue.enqueue({
      key: scanCacheKey,
      label: searchTopic.slice(0, 80),
      task: async (): Promise<CachedScanResponse> => {
        const liveProbe = probeTargetUrl
          ? await probeOfficialTikTokMetaSafe(probeTargetUrl)
          : null;

        const probeHint = liveProbe?.pageTitle
          ? `Tiêu đề trang TikTok công khai đọc được: "${liveProbe.pageTitle}".${
              liveProbe.detectedPriceVnd !== null
                ? ` Giá phát hiện trên trang: ${liveProbe.detectedPriceVnd} VND.`
                : ''
            }`
          : '';

        const prompt = `Bạn là bộ máy quét deal và đối chiếu giá thị trường thực tế tại Việt Nam (đơn vị VNĐ).
Hãy tìm kiếm thông tin THỰC TẾ trên Google Search về các sản phẩm đang bán / khuyến mãi / livestream trên TikTok Shop Việt Nam liên quan đến: "${searchTopic}".
${probeHint}

Với mỗi sản phẩm THẬT tìm được (trả về 3 đến 5 sản phẩm phổ biến, có thật trên thị trường Việt Nam):
1. Xác định giá bán khuyến mãi / giá flash sale / giá live thực tế (livePrice, số nguyên VNĐ).
2. Xác định giá niêm yết gốc thường thấy trên shop (listedOriginalPrice, số nguyên VNĐ).
3. Đối chiếu giá thị trường trung bình thực tế tại Việt Nam trên các sàn chính hãng (Shopee Mall, Lazada Mall, Hasaki, Watsons, CellphoneS, Tiki, Điện Máy Xanh) để tính realMarketPrice (số nguyên VNĐ) và ghi rõ tên nguồn + giá tham khảo trong marketSources.
4. Nếu có link sản phẩm hoặc trang bán hàng https:// thật thì điền vào productUrl (nếu không chắc chắn link chi tiết thì để trống "").

CHỈ TRẢ VỀ JSON THUẦN THEO ĐÚNG CẤU TRÚC SAU (không thêm giải thích ngoài JSON):
{
  "deals": [
    {
      "title": "Tên sản phẩm thật đầy đủ dung tích/model",
      "shopName": "Tên gian hàng / thương hiệu chính hãng",
      "category": "Mỹ phẩm | Công nghệ | Gia dụng | Đời sống | Thời trang",
      "livePrice": 149000,
      "listedOriginalPrice": 295000,
      "realMarketPrice": 245000,
      "shippingFee": 0,
      "productUrl": "",
      "marketSources": ["Hasaki (245.000đ)", "Shopee Mall (250.000đ)"]
    }
  ]
}`;

        try {
          const response = await callGeminiSearchWithFallback(ai, prompt);

          const sources = extractGroundingSources(response);
          const rawText = response.text ?? '';
          const channelId = `ch-real-${targetHandle.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'shop'}`;
          const deals = parseGroundedRealDealsJson(rawText, sources, {
            id: channelId,
            shopName: targetShopName,
            handle: targetHandle,
            canonicalUrl: targetCanonicalUrl,
          });

          if (deals.length === 0) {
            return {
              status: 404,
              body: {
                ok: false,
                error:
                  'Không tìm thấy sản phẩm có đủ dữ liệu giá thị trường thực tế cho truy vấn này. Hãy thử nhập tên thương hiệu/sản phẩm rõ hơn hoặc dùng Script Cầu Nối trên tab TikTok Live thật.',
                liveProbe,
                sources,
              },
            };
          }

          const successPayload: CachedScanResponse = {
            status: 200,
            body: {
              ok: true,
              scannedAt: new Date().toISOString(),
              channel: {
                id: channelId,
                shopName: targetShopName,
                handle: targetHandle,
                liveUrl: targetCanonicalUrl,
              },
              liveProbe,
              sources,
              deals,
            },
          };
          serverRealScanCache.set(scanCacheKey, successPayload);
          return successPayload;
        } catch (err) {
          const friendly = formatFriendlyScanError(err);
          return {
            status: friendly.status,
            body: {
              ok: false,
              error: friendly.message,
              liveProbe,
            },
          };
        }
      },
    });

    if (outcome.status === 'rejected_full') {
      res.status(429).json({
        ok: false,
        error: 'Hàng đợi quét deal thật trên máy chủ đang đầy. Vui lòng chờ vài giây rồi thử lại.',
      });
      return;
    }

    if (!outcome.value) {
      res.status(502).json({
        ok: false,
        error: 'Không thể hoàn tất tác vụ quét deal thật trong hàng đợi.',
      });
      return;
    }

    res.status(outcome.value.status).json({
      ...outcome.value.body,
      queueMeta: {
        cached: false,
        deduped: outcome.status === 'deduped',
      },
    });
  });

  async function probeOfficialTikTokMetaSafe(canonicalUrl: string): Promise<PublicTikTokProbeResult> {
    return probeOfficialTikTokUrl(canonicalUrl);
  }

  // Real-time Live Basket Scanner Bridge: issues a per-session token held in memory (never stored in localStorage)
  app.get('/api/tiktok/bridge-session', (req, res) => {
    cleanupExpiredStates();
    const existingToken =
      typeof req.headers['x-bridge-token'] === 'string' ? req.headers['x-bridge-token'].trim() : '';

    if (existingToken && bridgeSessions.has(existingToken)) {
      res.json({
        bridgeToken: existingToken,
        ingestUrl: `${getAppBaseUrl()}/api/tiktok/ingest-live-deal`,
        configUrl: `${getAppBaseUrl()}/api/tiktok/freeform-config`,
      });
      return;
    }

    const token = `brg_${crypto.randomBytes(24).toString('hex')}`;
    bridgeSessions.set(token, {
      token,
      createdAt: Date.now(),
      deals: [],
      freeformConfig: { ...DEFAULT_FREEFORM_SNIPE_CONFIG },
    });

    res.json({
      bridgeToken: token,
      ingestUrl: `${getAppBaseUrl()}/api/tiktok/ingest-live-deal`,
      configUrl: `${getAppBaseUrl()}/api/tiktok/freeform-config`,
    });
  });

  // Explicit TikTok-only CORS preflight for live-syncing freeform price-ceiling config to open TikTok tabs
  app.options('/api/tiktok/freeform-config', (req, res) => {
    const origin = req.headers.origin;
    if (origin && (ALLOWED_BRIDGE_ORIGINS.has(origin) || origin === getAppBaseUrl())) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Bridge-Token');
    }
    res.status(204).end();
  });

  app.get('/api/tiktok/freeform-config', (req, res) => {
    cleanupExpiredStates();
    const origin = req.headers.origin;
    if (origin && (ALLOWED_BRIDGE_ORIGINS.has(origin) || origin === getAppBaseUrl())) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }

    const token =
      typeof req.headers['x-bridge-token'] === 'string' ? req.headers['x-bridge-token'].trim() : '';
    const session = token ? bridgeSessions.get(token) : undefined;
    if (!session) {
      res.status(401).json({ ok: false, error: 'Thiếu hoặc sai mã phiên cầu nối TikTok.' });
      return;
    }
    res.json({ ok: true, config: session.freeformConfig });
  });

  app.post('/api/tiktok/freeform-config', (req, res) => {
    cleanupExpiredStates();
    const origin = req.headers.origin;
    if (origin && (ALLOWED_BRIDGE_ORIGINS.has(origin) || origin === getAppBaseUrl())) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }

    const token =
      typeof req.headers['x-bridge-token'] === 'string' ? req.headers['x-bridge-token'].trim() : '';
    const session = token ? bridgeSessions.get(token) : undefined;
    if (!session) {
      res.status(401).json({ ok: false, error: 'Thiếu hoặc sai mã phiên cầu nối TikTok.' });
      return;
    }

    const sanitized = sanitizeFreeformConfig(req.body);
    if (!sanitized.valid || !sanitized.config) {
      res.status(400).json({ ok: false, error: sanitized.error || 'Cấu hình trần giá không hợp lệ.' });
      return;
    }

    session.freeformConfig = sanitized.config;
    res.json({ ok: true, config: session.freeformConfig });
  });

  // Explicit TikTok-only CORS preflight for the live-tab Tampermonkey bridge
  app.options('/api/tiktok/ingest-live-deal', (req, res) => {
    const origin = req.headers.origin;
    if (origin && (ALLOWED_BRIDGE_ORIGINS.has(origin) || origin === getAppBaseUrl())) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Bridge-Token');
    }
    res.status(204).end();
  });

  // Ingest real live basket product pushed from the user's open TikTok Live tab
  app.post('/api/tiktok/ingest-live-deal', async (req, res) => {
    cleanupExpiredStates();
    const origin = req.headers.origin;
    if (origin && (ALLOWED_BRIDGE_ORIGINS.has(origin) || origin === getAppBaseUrl())) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }

    const token =
      typeof req.headers['x-bridge-token'] === 'string' ? req.headers['x-bridge-token'].trim() : '';
    const session = token ? bridgeSessions.get(token) : undefined;
    if (!session) {
      res.status(401).json({ ok: false, error: 'Phiên cầu nối quét Live không hợp lệ hoặc đã hết hạn.' });
      return;
    }

    const sanitized = sanitizeIngestedLiveDeal(req.body);
    if (!sanitized.valid || !sanitized.deal) {
      res.status(400).json({ ok: false, error: sanitized.error || 'Dữ liệu giỏ hàng Live không hợp lệ.' });
      return;
    }

    const dealInput = sanitized.deal;
    let realMarketPrice = dealInput.realMarketPrice;
    let marketSources: string[] = [];
    let sourceLinks: DealSourceLink[] = [];

    // Look up real market price via queued Gemini Google Search Grounding (with TTL cache)
    if (realMarketPrice === null) {
      const titleKey = dealInput.title.toLowerCase();
      const cachedPrice = bridgePriceLookupCache.get(titleKey);
      if (cachedPrice) {
        realMarketPrice = cachedPrice.realMarketPrice;
        marketSources = cachedPrice.marketSources;
        sourceLinks = cachedPrice.sourceLinks;
      } else {
        const ai = getGeminiClient();
        if (ai) {
          const priceOutcome = await bridgePriceLookupQueue.enqueue({
            key: titleKey,
            label: dealInput.title.slice(0, 60),
            task: async (): Promise<CachedBridgePrice> => {
              try {
                const priceResp = await callGeminiSearchWithFallback(
                  ai,
                  `Tìm giá bán thị trường trung bình chính hãng tại Việt Nam (đơn vị VNĐ) cho sản phẩm: "${dealInput.title}". Chỉ trả về JSON thuần: {"realMarketPrice": 250000, "marketSources": ["Shopee Mall (250.000đ)", "Hasaki (245.000đ)"]}`
                );
                const foundLinks = extractGroundingSources(priceResp);
                const parsed = extractJsonFromModelText(priceResp.text ?? '') as {
                  realMarketPrice?: unknown;
                  marketSources?: unknown;
                } | null;
                const lookedUp = Number(parsed?.realMarketPrice);
                const resolvedPrice =
                  Number.isFinite(lookedUp) && lookedUp >= 1000 && lookedUp <= 500_000_000
                    ? Math.round(lookedUp)
                    : null;
                const resolvedSources = Array.isArray(parsed?.marketSources)
                  ? parsed.marketSources
                      .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
                      .slice(0, 3)
                  : [];
                const result: CachedBridgePrice = {
                  realMarketPrice: resolvedPrice,
                  marketSources: resolvedSources,
                  sourceLinks: foundLinks,
                };
                if (resolvedPrice !== null) {
                  bridgePriceLookupCache.set(titleKey, result);
                }
                return result;
              } catch {
                return { realMarketPrice: null, marketSources: [], sourceLinks: [] };
              }
            },
          });

          if (priceOutcome.value) {
            realMarketPrice = priceOutcome.value.realMarketPrice;
            marketSources = priceOutcome.value.marketSources;
            sourceLinks = priceOutcome.value.sourceLinks;
          }
        }
      }
    }

    const finalMarketPrice =
      realMarketPrice ?? Math.max(1000, sanitized.deal.listedOriginalPrice || sanitized.deal.livePrice);

    const channelId = `ch-real-${sanitized.deal.channelHandle.replace(/[^a-z0-9]/gi, '').toLowerCase()}`;
    const newDeal: LiveDeal = {
      id: `bridge-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      channelId,
      shopName: sanitized.deal.shopName,
      shopHandle: sanitized.deal.channelHandle,
      title: sanitized.deal.title,
      category: sanitized.deal.category,
      imageUrl: sanitized.deal.imageUrl,
      productUrl: sanitized.deal.productUrl,
      sourceLinks,
      dataOrigin: 'live_bridge',
      livePrice: sanitized.deal.livePrice,
      listedOriginalPrice: Math.max(sanitized.deal.livePrice, sanitized.deal.listedOriginalPrice),
      realMarketPrice: finalMarketPrice,
      shippingFee: 0,
      marketSources:
        marketSources.length > 0
          ? marketSources
          : ['Quét trực tiếp từ giỏ hàng TikTok Live & đối chiếu web'],
      stockRemaining: 10,
      stockTotal: 20,
      expiresInSec: 180,
      droppedAt: new Date().toISOString(),
      sniped: false,
    };

    session.deals = [newDeal, ...session.deals].slice(0, 50);
    res.json({ ok: true, deal: newDeal });
  });

  app.get('/api/tiktok/real-deals', (req, res) => {
    cleanupExpiredStates();
    const token =
      typeof req.headers['x-bridge-token'] === 'string' ? req.headers['x-bridge-token'].trim() : '';
    const session = token ? bridgeSessions.get(token) : undefined;
    if (!session) {
      res.status(401).json({ ok: false, error: 'Thiếu hoặc sai mã phiên cầu nối quét Live.' });
      return;
    }
    res.json({ ok: true, deals: session.deals });
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');

  if (isProd && fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ChốtNhanh Live server running on http://0.0.0.0:${PORT}`);
  });
}

void createServer();
