import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DealAnalysisDrawer } from './components/DealAnalysisDrawer';
import { DealVerifierView } from './components/DealVerifierView';
import { LiveSniperView, type RealScanRequestPayload } from './components/LiveSniperView';
import { NotificationDrawer } from './components/NotificationDrawer';
import { OrderHistoryView } from './components/OrderHistoryView';
import type {
  BridgeSessionInfo,
  QuickAutoSnipeActivation,
  QuickAutoSnipeSummary,
} from './components/QuickLiveAutoSnipePanel';
import { RealCheckoutView } from './components/RealCheckoutView';
import { SecurityVaultView } from './components/SecurityVaultView';
import { Sidebar } from './components/Sidebar';
import { SpeedCodConfigView } from './components/SpeedCodConfigView';
import { TikTokAccountLinkView } from './components/TikTokAccountLinkView';
import { ToastStack } from './components/ToastStack';
import { TopBar } from './components/TopBar';
import {
  DEFAULT_SETTINGS,
  DEFAULT_VAULT_PROFILE,
  DEMO_VAULT_PIN,
  MARKET_BENCHMARKS,
} from './data/seedData';
import type {
  DealAnalysis,
  EncryptedVaultPayload,
  FreeformSnipeConfig,
  LinkedTikTokAccount,
  LiveChannel,
  LiveDeal,
  NavSection,
  NotificationItem,
  OrderRecord,
  RealCheckoutTarget,
  SniperSettings,
  VaultAccountProfile,
} from './types/sniper';
import { decryptVaultProfile, encryptVaultProfile } from './utils/cryptoVault';
import {
  analyzeDeal,
  estimateCheckoutLatencyMs,
  exportOrdersToCsv,
  formatVnd,
  generateNextOrderId,
} from './utils/dealAnalyzer';
import { evaluateThresholdAutoSnipe } from './utils/liveAutoSnipe';
import {
  DEFAULT_FREEFORM_SNIPE_CONFIG,
  evaluateFreeformCeilingSnipe,
} from './utils/freeformSnipe';
import { createDebouncer, RequestQueue, type QueueSnapshot } from './utils/debounceQueue';
import { playDealChime } from './utils/soundAlert';
import { normalizeHandleCompare } from './utils/tiktokAccount';

const STORAGE_KEYS = {
  settings: 'chotnhanh_settings_v1',
  orders: 'chotnhanh_orders_v2',
  channels: 'chotnhanh_channels_v2',
  deals: 'chotnhanh_real_deals_v1',
  vault: 'chotnhanh_encrypted_vault_v1',
  realTargets: 'chotnhanh_real_targets_v1',
  armedChannelId: 'chotnhanh_armed_channel_v1',
  freeformSnipe: 'chotnhanh_freeform_snipe_v1',
};

function loadJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

interface ScanApiResponse {
  ok?: boolean;
  error?: string;
  scannedAt?: string;
  channel?: {
    id: string;
    shopName: string;
    handle: string;
    liveUrl: string;
  };
  liveProbe?: {
    note?: string;
    isLikelyLive?: boolean;
    pageTitle?: string | null;
  } | null;
  deals?: LiveDeal[];
}

export default function App() {
  const [activeSection, setActiveSection] = useState<NavSection>('live');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifDrawerOpen, setNotifDrawerOpen] = useState(false);

  const [settings, setSettings] = useState<SniperSettings>(() => ({
    ...DEFAULT_SETTINGS,
    ...loadJsonStorage<Partial<SniperSettings>>(STORAGE_KEYS.settings, {}),
  }));
  const [channels, setChannels] = useState<LiveChannel[]>(() =>
    loadJsonStorage<LiveChannel[]>(STORAGE_KEYS.channels, [])
  );
  const [armedChannelId, setArmedChannelId] = useState<string | null>(() =>
    loadJsonStorage<string | null>(STORAGE_KEYS.armedChannelId, null)
  );
  const [deals, setDeals] = useState<LiveDeal[]>(() =>
    loadJsonStorage<LiveDeal[]>(STORAGE_KEYS.deals, [])
  );
  const [orders, setOrders] = useState<OrderRecord[]>(() =>
    loadJsonStorage<OrderRecord[]>(STORAGE_KEYS.orders, [])
  );
  const [realTargets, setRealTargets] = useState<RealCheckoutTarget[]>(() =>
    loadJsonStorage<RealCheckoutTarget[]>(STORAGE_KEYS.realTargets, [])
  );
  const [freeformSnipeConfig, setFreeformSnipeConfig] = useState<FreeformSnipeConfig>(() => ({
    ...DEFAULT_FREEFORM_SNIPE_CONFIG,
    ...loadJsonStorage<Partial<FreeformSnipeConfig>>(STORAGE_KEYS.freeformSnipe, {}),
  }));
  const [freeformSessionSnipedCount, setFreeformSessionSnipedCount] = useState(0);
  const freeformSessionCountRef = useRef(0);
  const [lastQuickSnipeSummary, setLastQuickSnipeSummary] =
    useState<QuickAutoSnipeSummary | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [activeToasts, setActiveToasts] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const [scannerRunning, setScannerRunning] = useState(true);
  const [scanError, setScanError] = useState('');
  const [scanQueueSnapshot, setScanQueueSnapshot] = useState<QueueSnapshot>({
    active: null,
    pending: [],
    pendingCount: 0,
    totalInFlight: 0,
    completedCount: 0,
    dedupedCount: 0,
    droppedCount: 0,
  });

  const scanQueueRef = useRef<RequestQueue<void> | null>(null);
  if (!scanQueueRef.current) {
    scanQueueRef.current = new RequestQueue<void>({
      debounceMs: 350,
      minIntervalMs: 1200,
      maxQueueSize: 10,
      onChange: (snap) => setScanQueueSnapshot(snap),
    });
  }

  const scanningRealDeals = scanQueueSnapshot.totalInFlight > 0;
  const [bridgeSession, setBridgeSession] = useState<BridgeSessionInfo | null>(null);
  const seenBridgeDealIdsRef = useRef<Set<string>>(new Set());

  const [inspectedDealState, setInspectedDealState] = useState<{
    deal: LiveDeal;
    analysis: DealAnalysis;
  } | null>(null);

  // Encrypted Vault State
  const [encryptedVault, setEncryptedVault] = useState<EncryptedVaultPayload | null>(null);
  const [decryptedProfile, setDecryptedProfile] = useState<VaultAccountProfile | null>(
    DEFAULT_VAULT_PROFILE
  );
  const [vaultUnlocked, setVaultUnlocked] = useState(true);
  const [oauthBearerToken, setOAuthBearerToken] = useState<string | null>(null);
  const activePinRef = useRef<string>(DEMO_VAULT_PIN);
  const orderCounterRef = useRef(842);

  const normalizeVaultProfile = useCallback((profile: VaultAccountProfile): VaultAccountProfile => {
    if (profile.linkedAccounts && profile.linkedAccounts.length > 0) {
      return profile;
    }
    const fallbackAccount: LinkedTikTokAccount = {
      id: 'acc-primary-1',
      handle: profile.tiktokUsername.startsWith('@')
        ? profile.tiktokUsername
        : `@${profile.tiktokUsername}`,
      profileUrl: `https://www.tiktok.com/${
        profile.tiktokUsername.startsWith('@')
          ? profile.tiktokUsername
          : `@${profile.tiktokUsername}`
      }`,
      displayLabel: 'Tài khoản chính săn quà COD',
      contactInfo: profile.phoneNumber,
      sessionToken: profile.sessionToken,
      codRecipientName: profile.recipientName,
      codPhone: profile.phoneNumber,
      codAddress: `${profile.shippingAddress}, ${profile.districtCity}`,
      linkMethod: 'encrypted_session',
      verified: true,
      linkedAt: profile.updatedAt,
    };
    return {
      ...profile,
      activeAccountId: fallbackAccount.id,
      linkedAccounts: [fallbackAccount],
    };
  }, []);

  const linkedAccounts = useMemo<LinkedTikTokAccount[]>(() => {
    if (!decryptedProfile) return [];
    return normalizeVaultProfile(decryptedProfile).linkedAccounts ?? [];
  }, [decryptedProfile, normalizeVaultProfile]);

  const activeAccount = useMemo<LinkedTikTokAccount | null>(() => {
    if (linkedAccounts.length === 0) return null;
    const activeId = decryptedProfile?.activeAccountId;
    return linkedAccounts.find((a) => a.id === activeId) ?? linkedAccounts[0];
  }, [decryptedProfile?.activeAccountId, linkedAccounts]);

  const activeTikTokHandle =
    activeAccount?.handle ?? (vaultUnlocked ? '@hoangnam.deals' : 'Đang khóa két');

  // Initialize AES-256-GCM encrypted vault in localStorage on first run
  useEffect(() => {
    let cancelled = false;
    async function initVault() {
      const stored = loadJsonStorage<EncryptedVaultPayload | null>(STORAGE_KEYS.vault, null);
      if (stored && stored.ciphertextBase64) {
        if (!cancelled) {
          setEncryptedVault(stored);
          try {
            const profile = normalizeVaultProfile(
              await decryptVaultProfile(stored, DEMO_VAULT_PIN)
            );
            if (!cancelled) {
              setDecryptedProfile(profile);
              setVaultUnlocked(true);
              activePinRef.current = DEMO_VAULT_PIN;
            }
          } catch {
            if (!cancelled) {
              setDecryptedProfile(null);
              setVaultUnlocked(false);
            }
          }
        }
        return;
      }

      try {
        const freshEncrypted = await encryptVaultProfile(DEFAULT_VAULT_PROFILE, DEMO_VAULT_PIN);
        if (!cancelled) {
          localStorage.setItem(STORAGE_KEYS.vault, JSON.stringify(freshEncrypted));
          setEncryptedVault(freshEncrypted);
          setDecryptedProfile(DEFAULT_VAULT_PROFILE);
          setVaultUnlocked(true);
          activePinRef.current = DEMO_VAULT_PIN;
        }
      } catch {
        // Fallback if Web Crypto unavailable
      }
    }
    void initVault();
    return () => {
      cancelled = true;
    };
  }, [normalizeVaultProfile]);

  // Initialize in-memory Real-Time Live Basket Bridge session (never stored in localStorage)
  useEffect(() => {
    let cancelled = false;
    async function initBridge() {
      try {
        const resp = await fetch('/api/tiktok/bridge-session');
        if (!resp.ok) return;
        const data = (await resp.json()) as Partial<BridgeSessionInfo>;
        if (!cancelled && data.bridgeToken && data.ingestUrl) {
          setBridgeSession({
            bridgeToken: data.bridgeToken,
            ingestUrl: data.ingestUrl,
            configUrl: data.configUrl,
          });
        }
      } catch {
        // Bridge endpoint optional if offline
      }
    }
    void initBridge();
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist and debounced-sync Freeform Appreciation Gift & Price-Ceiling config to server bridge session
  const freeformSyncDebouncer = useMemo(
    () =>
      createDebouncer((token: string, cfg: FreeformSnipeConfig) => {
        void fetch('/api/tiktok/freeform-config', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Bridge-Token': token,
          },
          body: JSON.stringify(cfg),
        }).catch(() => {});
      }, 150),
    []
  );

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.freeformSnipe, JSON.stringify(freeformSnipeConfig));
    } catch {
      // ignore
    }
    if (bridgeSession?.bridgeToken) {
      freeformSyncDebouncer.call(bridgeSession.bridgeToken, freeformSnipeConfig);
    }
    return () => freeformSyncDebouncer.cancel();
  }, [bridgeSession?.bridgeToken, freeformSnipeConfig, freeformSyncDebouncer]);

  // Persist user settings, real deals, orders, channels, targets, and armed channel
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.orders, JSON.stringify(orders));
    } catch {
      // ignore
    }
  }, [orders]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.channels, JSON.stringify(channels));
    } catch {
      // ignore
    }
  }, [channels]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.deals, JSON.stringify(deals));
    } catch {
      // ignore
    }
  }, [deals]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.realTargets, JSON.stringify(realTargets));
    } catch {
      // ignore
    }
  }, [realTargets]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.armedChannelId, JSON.stringify(armedChannelId));
    } catch {
      // ignore
    }
  }, [armedChannelId]);

  const pushNotification = useCallback(
    (item: Omit<NotificationItem, 'id' | 'createdAt'>) => {
      const full: NotificationItem = {
        ...item,
        id: `ntf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: new Date().toISOString(),
      };
      setNotifications((prev) => [full, ...prev].slice(0, 40));
      setActiveToasts((prev) => [full, ...prev].slice(0, 3));
      setUnreadCount((c) => c + 1);

      if (settings.soundAlertEnabled && (item.kind === 'deal' || item.kind === 'order')) {
        playDealChime(item.kind);
      }

      setTimeout(() => {
        setActiveToasts((prev) => prev.filter((t) => t.id !== full.id));
      }, 6500);
    },
    [settings.soundAlertEnabled]
  );

  const evaluateAndMergeRealDeals = useCallback(
    (
      incomingDeals: LiveDeal[],
      options: {
        channelForSummary?: LiveChannel | null;
        nextSettings: SniperSettings;
        accountHandle: string;
        targetChannelLockId?: string | null;
        probeNote?: string;
        replaceExistingForChannel?: boolean;
      }
    ) => {
      const evaluatedIncoming: LiveDeal[] = [];
      const createdOrders: Omit<OrderRecord, 'id'>[] = [];
      let autoSnipedCount = 0;
      let freeformSnipedCount = 0;
      let skippedCount = 0;

      for (const deal of incomingDeals) {
        const analysis = analyzeDeal({
          title: deal.title,
          livePrice: deal.livePrice,
          listedOriginalPrice: deal.listedOriginalPrice,
          realMarketPrice: deal.realMarketPrice,
          shippingFee: deal.shippingFee,
        });

        const thresholdDecision = evaluateThresholdAutoSnipe(
          deal,
          analysis,
          options.nextSettings,
          vaultUnlocked,
          options.targetChannelLockId ?? null
        );

        const freeformDecision = evaluateFreeformCeilingSnipe(
          deal,
          freeformSnipeConfig,
          vaultUnlocked,
          freeformSessionCountRef.current + freeformSnipedCount
        );

        const triggeredByFreeform = !thresholdDecision.eligible && freeformDecision.eligible;

        if (thresholdDecision.eligible || freeformDecision.eligible) {
          autoSnipedCount += 1;
          if (triggeredByFreeform) {
            freeformSnipedCount += 1;
          }

          const preferCod = triggeredByFreeform
            ? freeformSnipeConfig.preferCod
            : analysis.isGift && options.nextSettings.preferCodForGifts;
          const effectiveMethod = preferCod ? 'COD' : options.nextSettings.defaultPaymentMethod;
          const latency = estimateCheckoutLatencyMs(
            { ...options.nextSettings, defaultPaymentMethod: effectiveMethod },
            orderCounterRef.current + autoSnipedCount
          );
          orderCounterRef.current += 1;

          evaluatedIncoming.push({
            ...deal,
            sniped: true,
            stockRemaining: Math.max(0, deal.stockRemaining - 1),
          });

          createdOrders.push({
            dealId: deal.id,
            title: deal.title,
            shopName: deal.shopName,
            tiktokAccountHandle: options.accountHandle,
            isGift: analysis.isGift || freeformDecision.matchedAppreciation,
            livePrice: deal.livePrice,
            realMarketPrice: deal.realMarketPrice,
            realSavingsVnd: analysis.realSavingsVnd,
            paymentMethod: effectiveMethod,
            checkoutLatencyMs: latency.totalMs,
            mode: 'auto',
            status: 'confirmed',
            createdAt: new Date().toISOString(),
          });
        } else {
          if (!deal.sniped) skippedCount += 1;
          evaluatedIncoming.push(deal);
        }
      }

      if (freeformSnipedCount > 0) {
        freeformSessionCountRef.current += freeformSnipedCount;
        setFreeformSessionSnipedCount(freeformSessionCountRef.current);
      }

      setDeals((prev) => {
        const incomingKeys = new Set(
          evaluatedIncoming.map((d) => `${d.title.toLowerCase()}|${d.livePrice}`)
        );
        const kept = prev.filter(
          (existing) => !incomingKeys.has(`${existing.title.toLowerCase()}|${existing.livePrice}`)
        );
        return [...evaluatedIncoming, ...kept].slice(0, 60);
      });

      if (createdOrders.length > 0) {
        setOrders((prev) => {
          let running = [...prev];
          for (let i = createdOrders.length - 1; i >= 0; i -= 1) {
            const nextId = generateNextOrderId(running);
            running = [{ id: nextId, ...createdOrders[i] }, ...running];
          }
          return running;
        });
      }

      if (options.channelForSummary) {
        setLastQuickSnipeSummary({
          channelId: options.channelForSummary.id,
          channelHandle: options.channelForSummary.handle,
          liveUrl: `https://www.tiktok.com/${options.channelForSummary.handle}/live`,
          accountHandle: options.accountHandle,
          minRealDiscountPct: options.nextSettings.minRealDiscountPct,
          autoSnipedCount,
          skippedCount,
          probeNote: options.probeNote,
          scannedAt: new Date().toISOString(),
        });
      }

      if (autoSnipedCount > 0) {
        pushNotification({
          title:
            freeformSnipedCount > 0
              ? `Tự động chốt ${autoSnipedCount} đơn tri ân COD (≤ ${formatVnd(freeformSnipeConfig.maxPriceVnd)})`
              : `Quét thật & tự động chốt ${autoSnipedCount} đơn COD (> ${options.nextSettings.minRealDiscountPct}%)`,
          message: `Nick ${options.accountHandle} · Đã kiểm tra điều kiện thực tế và bỏ qua ${skippedCount} sản phẩm chưa đạt ngưỡng.`,
          kind: 'order',
        });
      } else {
        pushNotification({
          title: `Đã quét ${evaluatedIncoming.length} deal thật & đối chiếu giá thị trường`,
          message: options.nextSettings.autoCheckoutEnabled || freeformSnipeConfig.enabled
            ? `Chưa có sản phẩm đạt ngưỡng chốt tự động (đã bỏ qua ${skippedCount} sản phẩm).`
            : 'Bạn có thể kiểm tra nguồn đối chiếu và bấm Chốt COD ngay.',
          kind: 'deal',
        });
      }
    },
    [freeformSnipeConfig, pushNotification, vaultUnlocked]
  );

  // Poll real deals pushed from the user's open TikTok Live tab via the authenticated bridge
  useEffect(() => {
    if (!scannerRunning || !bridgeSession?.bridgeToken) return;
    let cancelled = false;

    const pollBridge = async () => {
      try {
        const resp = await fetch('/api/tiktok/real-deals', {
          headers: { 'X-Bridge-Token': bridgeSession.bridgeToken },
        });
        if (!resp.ok || cancelled) return;
        const data = (await resp.json()) as { ok?: boolean; deals?: LiveDeal[] };
        const fresh = (data.deals ?? []).filter(
          (d) => !seenBridgeDealIdsRef.current.has(d.id)
        );
        if (fresh.length === 0 || cancelled) return;

        for (const d of fresh) {
          seenBridgeDealIdsRef.current.add(d.id);
        }

        evaluateAndMergeRealDeals(fresh, {
          nextSettings: settings,
          accountHandle: activeAccount?.handle || '@hoangnam.deals',
          targetChannelLockId: null,
        });
      } catch {
        // Ignore transient network errors during background poll
      }
    };

    const timer = setInterval(() => {
      void pollBridge();
    }, 4000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [activeAccount?.handle, bridgeSession, evaluateAndMergeRealDeals, scannerRunning, settings]);

  // Countdown tick on scanned deals
  useEffect(() => {
    if (!scannerRunning) return;
    const timer = setInterval(() => {
      setDeals((prev) =>
        prev.map((d) =>
          d.expiresInSec > 0 ? { ...d, expiresInSec: d.expiresInSec - 1 } : d
        )
      );
    }, 1000);
    return () => clearInterval(timer);
  }, [scannerRunning]);

  const executeCheckout = useCallback(
    (deal: LiveDeal, mode: 'auto' | 'manual') => {
      if (!vaultUnlocked) {
        pushNotification({
          title: 'Không thể chốt đơn khi két đang khóa',
          message: 'Vui lòng mở khóa Két Tài Khoản bằng mã PIN để đặt hàng an toàn.',
          kind: 'security',
        });
        return;
      }

      if (deal.sniped || deal.stockRemaining <= 0) {
        return;
      }

      const analysis = analyzeDeal({
        title: deal.title,
        livePrice: deal.livePrice,
        listedOriginalPrice: deal.listedOriginalPrice,
        realMarketPrice: deal.realMarketPrice,
        shippingFee: deal.shippingFee,
      });

      const effectiveMethod =
        analysis.isGift && settings.preferCodForGifts
          ? 'COD'
          : settings.defaultPaymentMethod;

      const latency = estimateCheckoutLatencyMs(
        { ...settings, defaultPaymentMethod: effectiveMethod },
        orderCounterRef.current
      );

      orderCounterRef.current += 1;

      setDeals((prev) =>
        prev.map((d) =>
          d.id === deal.id
            ? { ...d, sniped: true, stockRemaining: Math.max(0, d.stockRemaining - 1) }
            : d
        )
      );

      setOrders((prev) => {
        const newOrder: OrderRecord = {
          id: generateNextOrderId(prev),
          dealId: deal.id,
          title: deal.title,
          shopName: deal.shopName,
          tiktokAccountHandle: activeAccount?.handle || '@hoangnam.deals',
          isGift: analysis.isGift,
          livePrice: deal.livePrice,
          realMarketPrice: deal.realMarketPrice,
          realSavingsVnd: analysis.realSavingsVnd,
          paymentMethod: effectiveMethod,
          checkoutLatencyMs: latency.totalMs,
          mode,
          status: 'confirmed',
          createdAt: new Date().toISOString(),
        };
        return [newOrder, ...prev];
      });

      pushNotification({
        title:
          mode === 'auto'
            ? `Tự động chốt ${effectiveMethod} thành công (${latency.totalMs} ms)`
            : `Chốt nhanh ${effectiveMethod} thành công (${latency.totalMs} ms)`,
        message: `${deal.title} (${activeAccount?.handle || '@hoangnam.deals'}) — Giá ${formatVnd(deal.livePrice)} (tiết kiệm thực ${formatVnd(Math.max(0, analysis.realSavingsVnd))}).`,
        kind: 'order',
      });
    },
    [activeAccount?.handle, pushNotification, settings, vaultUnlocked]
  );

  const handleSnipeDealById = useCallback(
    (dealId: string) => {
      const target = deals.find((d) => d.id === dealId);
      if (!target) return;
      executeCheckout(target, 'manual');
    },
    [deals, executeCheckout]
  );

  const runRealBackendScan = useCallback(
    async (
      payload: RealScanRequestPayload,
      overrideOptions?: {
        nextSettings?: SniperSettings;
        accountHandle?: string;
        preferredChannel?: LiveChannel | null;
      }
    ): Promise<void> => {
      const queue = scanQueueRef.current;
      if (!queue) return;

      const rawLabel =
        payload.channelInput?.trim() ||
        payload.productUrl?.trim() ||
        payload.query?.trim() ||
        'Deal nổi bật TikTok Shop';
      const dedupeKey = [
        payload.channelInput?.trim().toLowerCase() ?? '',
        payload.productUrl?.trim().toLowerCase() ?? '',
        payload.query?.trim().toLowerCase() ?? '',
      ].join('|');

      const outcome = await queue.enqueue({
        key: dedupeKey,
        label: rawLabel.slice(0, 64),
        task: async () => {
          setScanError('');
          try {
            const resp = await fetch('/api/tiktok/scan-real-deals', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload),
            });
            const data = (await resp.json()) as ScanApiResponse;

            if (!resp.ok || !data.ok || !data.deals) {
              const msg = data.error || 'Không thể quét dữ liệu giá thực tế từ máy chủ.';
              setScanError(msg);
              pushNotification({
                title: 'Quét deal thật chưa thành công',
                message: msg,
                kind: 'warning',
              });
              return;
            }

            // Ensure channel exists in channels list when scanning a specific channel
            let matchedChannel: LiveChannel | null = overrideOptions?.preferredChannel ?? null;
            if (!matchedChannel && data.channel && payload.channelInput) {
              const existing = channels.find(
                (c) =>
                  normalizeHandleCompare(c.handle) ===
                  normalizeHandleCompare(data.channel!.handle)
              );
              if (existing) {
                matchedChannel = existing;
              } else {
                const createdCh: LiveChannel = {
                  id: data.channel.id,
                  shopName: data.channel.shopName,
                  handle: data.channel.handle,
                  category: data.deals[0]?.category || 'TikTok Shop',
                  viewers: 0,
                  isWatching: true,
                  trustScore: 92,
                };
                setChannels((prev) => [createdCh, ...prev]);
                matchedChannel = createdCh;
              }
            }

            const alignedDeals = matchedChannel
              ? data.deals.map((d) => ({ ...d, channelId: matchedChannel!.id }))
              : data.deals;

            evaluateAndMergeRealDeals(alignedDeals, {
              channelForSummary: matchedChannel,
              nextSettings: overrideOptions?.nextSettings ?? settings,
              accountHandle:
                overrideOptions?.accountHandle ?? (activeAccount?.handle || '@hoangnam.deals'),
              targetChannelLockId: matchedChannel?.id ?? null,
              probeNote: data.liveProbe?.note,
            });
          } catch {
            const msg = 'Lỗi kết nối tới máy chủ khi quét deal thật.';
            setScanError(msg);
            pushNotification({
              title: 'Lỗi kết nối quét thật',
              message: msg,
              kind: 'warning',
            });
          }
        },
      });

      if (outcome.status === 'rejected_full') {
        const msg = 'Hàng đợi quét đã đầy (tối đa 10 mục). Vui lòng đợi hoàn tất hoặc hủy bớt mục đang chờ.';
        setScanError(msg);
        pushNotification({
          title: 'Hàng đợi quét đã đầy',
          message: msg,
          kind: 'warning',
        });
      }
    },
    [activeAccount?.handle, channels, evaluateAndMergeRealDeals, pushNotification, settings]
  );

  const handleCancelQueuedScan = useCallback((id: string) => {
    scanQueueRef.current?.cancel(id);
  }, []);

  const handleClearPendingQueue = useCallback(() => {
    scanQueueRef.current?.clearPending();
  }, []);

  const handleUpdateSettings = (patch: Partial<SniperSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const handleAddChannel = (shopName: string, handle: string, category: string) => {
    const newCh: LiveChannel = {
      id: `ch-real-${normalizeHandleCompare(handle) || Date.now()}`,
      shopName,
      handle,
      category,
      viewers: 0,
      isWatching: true,
      trustScore: 90,
    };
    setChannels((prev) => [
      newCh,
      ...prev.filter((c) => normalizeHandleCompare(c.handle) !== normalizeHandleCompare(handle)),
    ]);
    pushNotification({
      title: `Đã thêm kênh theo dõi ${shopName}`,
      message: `Bấm Quét deal thật để đối chiếu sản phẩm và giá thị trường cho ${handle}.`,
      kind: 'deal',
    });
  };

  const handleToggleChannelWatch = (channelId: string) => {
    setChannels((prev) =>
      prev.map((c) => (c.id === channelId ? { ...c, isWatching: !c.isWatching } : c))
    );
  };

  const handleAddVerifiedDealToRadar = (payload: {
    title: string;
    category: string;
    livePrice: number;
    listedOriginalPrice: number;
    realMarketPrice: number;
    shippingFee: number;
  }) => {
    const created: LiveDeal = {
      id: `manual-deal-${Date.now()}`,
      channelId: channels[0]?.id ?? 'ch-manual',
      shopName: 'Khai báo đối chiếu thủ công',
      shopHandle: '@kiemtra.live',
      title: payload.title,
      category: payload.category,
      dataOrigin: 'manual_check',
      livePrice: payload.livePrice,
      listedOriginalPrice: payload.listedOriginalPrice,
      realMarketPrice: payload.realMarketPrice,
      shippingFee: payload.shippingFee,
      marketSources: ['Đối chiếu thủ công'],
      stockRemaining: 10,
      stockTotal: 20,
      expiresInSec: 180,
      droppedAt: new Date().toISOString(),
      sniped: false,
    };
    setDeals((prev) => [created, ...prev]);
    pushNotification({
      title: 'Đã thêm sản phẩm vào danh sách theo dõi',
      message: `${payload.title} · Giá live ${formatVnd(payload.livePrice)}.`,
      kind: 'deal',
      dealId: created.id,
    });
  };

  const handleExportCsv = () => {
    const csv = exportOrdersToCsv(orders);
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chotnhanh-live-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleUnlockVault = async (pin: string) => {
    if (!encryptedVault) {
      throw new Error('Két dữ liệu chưa sẵn sàng.');
    }
    const profile = normalizeVaultProfile(await decryptVaultProfile(encryptedVault, pin));
    activePinRef.current = pin.trim();
    setDecryptedProfile(profile);
    setVaultUnlocked(true);
    pushNotification({
      title: 'Đã mở khóa két tài khoản',
      message: 'Phiên TikTok và địa chỉ COD đã sẵn sàng cho chế độ chốt nhanh.',
      kind: 'security',
    });
  };

  const handleLockVault = () => {
    setVaultUnlocked(false);
    setDecryptedProfile(null);
    setSettings((prev) => ({ ...prev, autoCheckoutEnabled: false }));
    pushNotification({
      title: 'Đã khóa két tài khoản',
      message: 'Dữ liệu phiên đã ẩn và chế độ tự động chốt đơn đã tạm dừng an toàn.',
      kind: 'security',
    });
  };

  const handleSaveProfile = async (profile: VaultAccountProfile, newPin?: string) => {
    const merged: VaultAccountProfile = normalizeVaultProfile({
      ...decryptedProfile,
      ...profile,
      linkedAccounts: profile.linkedAccounts ?? decryptedProfile?.linkedAccounts,
      activeAccountId: profile.activeAccountId ?? decryptedProfile?.activeAccountId,
    });
    const pinToUse = newPin && newPin.trim().length >= 4 ? newPin.trim() : activePinRef.current;
    const encrypted = await encryptVaultProfile(merged, pinToUse);
    localStorage.setItem(STORAGE_KEYS.vault, JSON.stringify(encrypted));
    activePinRef.current = pinToUse;
    setEncryptedVault(encrypted);
    setDecryptedProfile(merged);
    setVaultUnlocked(true);
  };

  const handleAddLinkedAccount = async (account: LinkedTikTokAccount, makeActive: boolean) => {
    if (!decryptedProfile) {
      throw new Error('Vui lòng mở khóa Két Bảo Mật trước khi liên kết tài khoản.');
    }
    const current = normalizeVaultProfile(decryptedProfile);
    const existing = current.linkedAccounts ?? [];
    const updatedList = existing.some((a) => a.id === account.id)
      ? existing.map((a) => (a.id === account.id ? account : a))
      : [account, ...existing];
    const nextActiveId = makeActive ? account.id : current.activeAccountId || account.id;
    const nextActive = updatedList.find((a) => a.id === nextActiveId) ?? account;

    await handleSaveProfile({
      ...current,
      tiktokUsername: nextActive.handle,
      sessionToken: nextActive.sessionToken,
      linkedAccounts: updatedList,
      activeAccountId: nextActive.id,
      updatedAt: new Date().toISOString(),
    });

    pushNotification({
      title: `Đã liên kết tài khoản ${account.handle}`,
      message: makeActive
        ? 'Đã đặt làm tài khoản chỉ định chốt đơn COD mặc định.'
        : 'Tài khoản đã được mã hóa AES-256 và lưu vào danh sách liên kết.',
      kind: 'security',
    });
  };

  const handleSelectActiveAccount = async (accountId: string) => {
    if (!decryptedProfile) return;
    const current = normalizeVaultProfile(decryptedProfile);
    const target = (current.linkedAccounts ?? []).find((a) => a.id === accountId);
    if (!target) return;

    await handleSaveProfile({
      ...current,
      tiktokUsername: target.handle,
      sessionToken: target.sessionToken,
      activeAccountId: target.id,
      updatedAt: new Date().toISOString(),
    });

    pushNotification({
      title: `Đã chuyển tài khoản chốt đơn: ${target.handle}`,
      message: 'Các lệnh chốt COD và tự động săn quà sẽ áp dụng cho tài khoản này.',
      kind: 'security',
    });
  };

  const handleRemoveLinkedAccount = async (accountId: string) => {
    if (!decryptedProfile) return;
    const current = normalizeVaultProfile(decryptedProfile);
    const existing = current.linkedAccounts ?? [];
    if (existing.length <= 1) return;

    const target = existing.find((a) => a.id === accountId);
    const remaining = existing.filter((a) => a.id !== accountId);
    const nextActive =
      current.activeAccountId === accountId
        ? remaining[0]
        : remaining.find((a) => a.id === current.activeAccountId) ?? remaining[0];

    if (target?.linkMethod === 'oauth' && oauthBearerToken) {
      void fetch('/api/tiktok/disconnect', {
        method: 'POST',
        headers: { Authorization: `Bearer ${oauthBearerToken}` },
      });
      setOAuthBearerToken(null);
    }

    await handleSaveProfile({
      ...current,
      tiktokUsername: nextActive.handle,
      sessionToken: nextActive.sessionToken,
      linkedAccounts: remaining,
      activeAccountId: nextActive.id,
      updatedAt: new Date().toISOString(),
    });

    if (target) {
      pushNotification({
        title: `Đã hủy liên kết ${target.handle}`,
        message: `Tài khoản chốt đơn hiện tại: ${nextActive.handle}.`,
        kind: 'security',
      });
    }
  };

  const handleResetVault = async () => {
    const encrypted = await encryptVaultProfile(DEFAULT_VAULT_PROFILE, DEMO_VAULT_PIN);
    localStorage.setItem(STORAGE_KEYS.vault, JSON.stringify(encrypted));
    activePinRef.current = DEMO_VAULT_PIN;
    setEncryptedVault(encrypted);
    setDecryptedProfile(DEFAULT_VAULT_PROFILE);
    setVaultUnlocked(true);
    pushNotification({
      title: 'Đã khôi phục két dữ liệu mẫu',
      message: `Mã PIN đã được đặt lại về ${DEMO_VAULT_PIN}.`,
      kind: 'security',
    });
  };

  const handleActivateQuickSnipe = async (payload: QuickAutoSnipeActivation) => {
    if (!vaultUnlocked || !decryptedProfile) {
      throw new Error('Vui lòng mở khóa Két Bảo Mật bằng mã PIN trước khi bật tự động chốt đơn.');
    }

    // 1. Reuse existing channel or create and watch the declared live channel
    let targetChannel =
      channels.find(
        (c) => normalizeHandleCompare(c.handle) === normalizeHandleCompare(payload.channelHandle)
      ) ?? null;

    if (!targetChannel) {
      targetChannel = {
        id: `ch-real-${normalizeHandleCompare(payload.channelHandle)}`,
        shopName: payload.channelName,
        handle: payload.channelHandle,
        category: 'TikTok Live',
        viewers: 0,
        isWatching: true,
        trustScore: 92,
      };
      setChannels((prev) => [targetChannel!, ...prev]);
    } else if (!targetChannel.isWatching) {
      const targetId = targetChannel.id;
      targetChannel = { ...targetChannel, isWatching: true };
      setChannels((prev) =>
        prev.map((c) => (c.id === targetId ? { ...c, isWatching: true } : c))
      );
    }

    // 2. Link or switch to the declared TikTok account inside the encrypted AES-256 vault
    const existingAccount = linkedAccounts.find(
      (a) => normalizeHandleCompare(a.handle) === normalizeHandleCompare(payload.accountHandle)
    );
    if (existingAccount) {
      if (existingAccount.id !== activeAccount?.id) {
        await handleSelectActiveAccount(existingAccount.id);
      }
    } else {
      const quickAccount: LinkedTikTokAccount = {
        id: `acc-quick-${Date.now()}`,
        handle: payload.accountHandle,
        profileUrl: payload.accountProfileUrl,
        displayLabel: 'Tài khoản khai báo săn live nhanh',
        contactInfo: decryptedProfile.phoneNumber,
        sessionToken: decryptedProfile.sessionToken || `ttk_quick_${Date.now().toString(36)}`,
        codRecipientName: decryptedProfile.recipientName,
        codPhone: decryptedProfile.phoneNumber,
        codAddress: `${decryptedProfile.shippingAddress}, ${decryptedProfile.districtCity}`,
        linkMethod: 'encrypted_session',
        verified: true,
        linkedAt: new Date().toISOString(),
      };
      await handleAddLinkedAccount(quickAccount, true);
    }

    // 3. Arm threshold settings & channel lock
    const nextSettings: SniperSettings = {
      ...settings,
      autoCheckoutEnabled: true,
      minRealDiscountPct: payload.minRealDiscountPct,
    };
    setSettings(nextSettings);
    setArmedChannelId(targetChannel.id);
    setScannerRunning(true);

    // 4. Execute REAL backend scan for the declared live channel
    await runRealBackendScan(
      { channelInput: payload.liveUrl },
      {
        nextSettings,
        accountHandle: payload.accountHandle,
        preferredChannel: targetChannel,
      }
    );
  };

  const handlePauseQuickSnipe = () => {
    setSettings((prev) => ({ ...prev, autoCheckoutEnabled: false }));
    pushNotification({
      title: 'Đã tạm dừng tự động chốt theo tỉ lệ %',
      message: 'Bạn có thể bật lại bất kỳ lúc nào ngay tại khung quét kênh live.',
      kind: 'security',
    });
  };

  const handleScanArmedChannelNow = () => {
    if (!armedChannelId) return;
    const targetChannel = channels.find((c) => c.id === armedChannelId);
    if (!targetChannel) return;
    void runRealBackendScan(
      { channelInput: targetChannel.handle },
      {
        nextSettings: settings,
        accountHandle: activeAccount?.handle || '@hoangnam.deals',
        preferredChannel: targetChannel,
      }
    );
  };

  const handleTopBarRealScan = () => {
    const armedCh = armedChannelId
      ? channels.find((c) => c.id === armedChannelId) ?? null
      : null;
    if (armedCh) {
      void runRealBackendScan(
        { channelInput: armedCh.handle },
        {
          nextSettings: settings,
          accountHandle: activeAccount?.handle || '@hoangnam.deals',
          preferredChannel: armedCh,
        }
      );
      return;
    }
    void runRealBackendScan({
      query: 'flash sale quà tặng deal hời nổi bật TikTok Shop Việt Nam',
    });
  };

  const liveRealDealsCount = useMemo(
    () =>
      deals.filter((d) => {
        const a = analyzeDeal({
          title: d.title,
          livePrice: d.livePrice,
          listedOriginalPrice: d.listedOriginalPrice,
          realMarketPrice: d.realMarketPrice,
          shippingFee: d.shippingFee,
        });
        return a.verdict === 'real_deal' && !d.sniped && d.stockRemaining > 0;
      }).length,
    [deals]
  );

  const handleAddRealTarget = (target: RealCheckoutTarget) => {
    setRealTargets((prev) => [target, ...prev]);
    pushNotification({
      title: `Đã khai báo mục tiêu thật: ${target.title}`,
      message: `Giá trần ${formatVnd(target.maxPriceVnd)} · Giờ tung quà ${target.dropTime} · Nick ${activeTikTokHandle}.`,
      kind: 'deal',
    });
  };

  const handleDeleteRealTarget = (id: string) => {
    setRealTargets((prev) => prev.filter((t) => t.id !== id));
  };

  const handleMarkRealTargetLaunched = (id: string) => {
    setRealTargets((prev) =>
      prev.map((t) => (t.id === id && t.status === 'armed' ? { ...t, status: 'launched' } : t))
    );
  };

  const handleMarkRealTargetCompleted = (target: RealCheckoutTarget) => {
    if (target.status === 'completed') return;
    const analysis = analyzeDeal({
      title: target.title,
      livePrice: target.maxPriceVnd,
      listedOriginalPrice: target.listedOriginalPrice,
      realMarketPrice: target.realMarketPrice,
      shippingFee: 0,
    });

    setRealTargets((prev) =>
      prev.map((t) => (t.id === target.id ? { ...t, status: 'completed' } : t))
    );

    setOrders((prev) => {
      const completedOrder: OrderRecord = {
        id: generateNextOrderId(prev),
        dealId: target.id,
        title: target.title,
        shopName: target.shopHandle || 'TikTok Shop Thực Tế',
        tiktokAccountHandle: activeAccount?.handle || '@hoangnam.deals',
        isGift: analysis.isGift,
        livePrice: target.maxPriceVnd,
        realMarketPrice: target.realMarketPrice,
        realSavingsVnd: analysis.realSavingsVnd,
        paymentMethod: settings.defaultPaymentMethod,
        checkoutLatencyMs: estimateCheckoutLatencyMs(settings, prev.length).totalMs,
        mode: 'manual',
        status: 'confirmed',
        createdAt: new Date().toISOString(),
      };
      return [completedOrder, ...prev];
    });

    pushNotification({
      title: 'Đã ghi nhận đơn chốt thật trên TikTok Shop',
      message: `${target.title} (${activeTikTokHandle}) · Tiết kiệm thực ${formatVnd(Math.max(0, analysis.realSavingsVnd))}.`,
      kind: 'order',
    });
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        liveRealDealsCount={liveRealDealsCount}
        realTargetsCount={realTargets.filter((t) => t.status !== 'completed').length}
        linkedAccountsCount={linkedAccounts.length}
        activeTikTokHandle={activeTikTokHandle}
        ordersCount={orders.filter((o) => o.status === 'confirmed').length}
        vaultUnlocked={vaultUnlocked}
        codDefaultActive={settings.defaultPaymentMethod === 'COD'}
        soundAlertEnabled={settings.soundAlertEnabled}
        onToggleSound={() =>
          handleUpdateSettings({ soundAlertEnabled: !settings.soundAlertEnabled })
        }
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          activeSection={activeSection}
          unreadNotifications={unreadCount}
          scanningRealDeals={scanningRealDeals}
          queuedScansCount={scanQueueSnapshot.pendingCount}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onOpenNotifications={() => {
            setNotifDrawerOpen(true);
            setUnreadCount(0);
          }}
          onScanRealDealsQuick={handleTopBarRealScan}
          onExportCsv={handleExportCsv}
          vaultUnlocked={vaultUnlocked}
          onLockVault={handleLockVault}
          onGoToVault={() => setActiveSection('vault')}
        />

        <main className="flex-1 p-4 sm:p-6 max-w-[1280px] w-full mx-auto">
          {activeSection === 'live' && (
            <LiveSniperView
              deals={deals}
              channels={channels}
              orders={orders}
              settings={settings}
              vaultUnlocked={vaultUnlocked}
              activeTikTokHandle={activeTikTokHandle}
              armedChannelId={armedChannelId}
              benchmarks={MARKET_BENCHMARKS}
              lastQuickSnipeSummary={lastQuickSnipeSummary}
              bridgeSession={bridgeSession}
              freeformSnipeConfig={freeformSnipeConfig}
              freeformSessionSnipedCount={freeformSessionSnipedCount}
              scanningRealDeals={scanningRealDeals}
              scanQueue={scanQueueSnapshot}
              scanError={scanError}
              scannerRunning={scannerRunning}
              onUpdateFreeformSnipeConfig={(patch) =>
                setFreeformSnipeConfig((prev) => ({
                  ...prev,
                  ...patch,
                  updatedAt: new Date().toISOString(),
                }))
              }
              onResetFreeformSessionCounter={() => {
                freeformSessionCountRef.current = 0;
                setFreeformSessionSnipedCount(0);
              }}
              onToggleScanner={() => setScannerRunning((r) => !r)}
              onToggleAutoCheckout={() => {
                if (!vaultUnlocked) {
                  setActiveSection('vault');
                  return;
                }
                handleUpdateSettings({
                  autoCheckoutEnabled: !settings.autoCheckoutEnabled,
                });
              }}
              onActivateQuickSnipe={handleActivateQuickSnipe}
              onPauseQuickSnipe={handlePauseQuickSnipe}
              onScanArmedChannelNow={handleScanArmedChannelNow}
              onScanRealDeals={runRealBackendScan}
              onCancelQueueItem={handleCancelQueuedScan}
              onClearPendingQueue={handleClearPendingQueue}
              onClearScannedDeals={() => setDeals([])}
              onSnipeDeal={handleSnipeDealById}
              onInspectDeal={(deal, analysis) =>
                setInspectedDealState({ deal, analysis })
              }
              onAddChannel={handleAddChannel}
              onToggleChannelWatch={handleToggleChannelWatch}
              onGoToVault={() => setActiveSection('vault')}
              onGoToAccounts={() => setActiveSection('accounts')}
              onNotify={(title, message, kind) =>
                pushNotification({ title, message, kind })
              }
            />
          )}

          {activeSection === 'real_checkout' && (
            <RealCheckoutView
              targets={realTargets}
              activeTikTokHandle={activeTikTokHandle}
              settings={settings}
              onAddTarget={handleAddRealTarget}
              onDeleteTarget={handleDeleteRealTarget}
              onMarkLaunched={handleMarkRealTargetLaunched}
              onMarkCompleted={handleMarkRealTargetCompleted}
              onNotify={(title, message, kind) =>
                pushNotification({ title, message, kind })
              }
            />
          )}

          {activeSection === 'accounts' && (
            <TikTokAccountLinkView
              vaultUnlocked={vaultUnlocked}
              decryptedProfile={decryptedProfile}
              linkedAccounts={linkedAccounts}
              activeAccountId={activeAccount?.id ?? ''}
              oauthBearerToken={oauthBearerToken}
              onSetOAuthBearerToken={setOAuthBearerToken}
              onAddLinkedAccount={handleAddLinkedAccount}
              onSelectActiveAccount={handleSelectActiveAccount}
              onRemoveLinkedAccount={handleRemoveLinkedAccount}
              onGoToVault={() => setActiveSection('vault')}
              onNotify={(title, message, kind) =>
                pushNotification({ title, message, kind })
              }
            />
          )}

          {activeSection === 'speed' && (
            <SpeedCodConfigView
              settings={settings}
              onUpdateSettings={handleUpdateSettings}
            />
          )}

          {activeSection === 'verifier' && (
            <DealVerifierView
              benchmarks={MARKET_BENCHMARKS}
              onAddVerifiedDealToRadar={handleAddVerifiedDealToRadar}
            />
          )}

          {activeSection === 'orders' && (
            <OrderHistoryView
              orders={orders}
              onClearHistory={() => setOrders([])}
              onGoToLive={() => setActiveSection('live')}
            />
          )}

          {activeSection === 'vault' && (
            <SecurityVaultView
              vaultUnlocked={vaultUnlocked}
              decryptedProfile={decryptedProfile}
              encryptedPayload={encryptedVault}
              settings={settings}
              onUnlockVault={handleUnlockVault}
              onLockVault={handleLockVault}
              onSaveProfile={handleSaveProfile}
              onResetVault={handleResetVault}
              onUpdateSettings={handleUpdateSettings}
            />
          )}
        </main>
      </div>

      <DealAnalysisDrawer
        deal={inspectedDealState?.deal ?? null}
        analysis={inspectedDealState?.analysis ?? null}
        defaultPaymentMethod={settings.defaultPaymentMethod}
        vaultUnlocked={vaultUnlocked}
        onClose={() => setInspectedDealState(null)}
        onSnipeDeal={handleSnipeDealById}
      />

      <NotificationDrawer
        open={notifDrawerOpen}
        notifications={notifications}
        onClose={() => setNotifDrawerOpen(false)}
        onClearAll={() => {
          setNotifications([]);
          setUnreadCount(0);
        }}
      />

      <ToastStack
        toasts={activeToasts}
        onDismiss={(id) =>
          setActiveToasts((prev) => prev.filter((t) => t.id !== id))
        }
        onQuickSnipeFromToast={handleSnipeDealById}
      />
    </div>
  );
}
