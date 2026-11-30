import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Gift,
  Globe,
  Layers,
  Lock,
  Pause,
  Play,
  Plus,
  Radar,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import type {
  DealAnalysis,
  FreeformSnipeConfig,
  LiveChannel,
  LiveDeal,
  MarketBenchmark,
  OrderRecord,
  SniperSettings,
} from '../types/sniper';
import { analyzeDeal, formatVnd } from '../utils/dealAnalyzer';
import { createDebouncer, type QueueSnapshot } from '../utils/debounceQueue';
import { isSafeHttpsUrl } from '../utils/realDealScanner';
import { FreeformGiftSnipePanel } from './FreeformGiftSnipePanel';
import { ProductThumb } from './ProductThumb';
import {
  QuickLiveAutoSnipePanel,
  type BridgeSessionInfo,
  type QuickAutoSnipeActivation,
  type QuickAutoSnipeSummary,
} from './QuickLiveAutoSnipePanel';

type FilterMode = 'all' | 'real_deal' | 'gifts' | 'fake_sale';

export interface RealScanRequestPayload {
  channelInput?: string;
  productUrl?: string;
  query?: string;
}

interface LiveSniperViewProps {
  deals: LiveDeal[];
  channels: LiveChannel[];
  orders: OrderRecord[];
  settings: SniperSettings;
  vaultUnlocked: boolean;
  activeTikTokHandle: string;
  armedChannelId: string | null;
  benchmarks: MarketBenchmark[];
  lastQuickSnipeSummary: QuickAutoSnipeSummary | null;
  bridgeSession: BridgeSessionInfo | null;
  freeformSnipeConfig: FreeformSnipeConfig;
  freeformSessionSnipedCount: number;
  scanningRealDeals: boolean;
  scanQueue: QueueSnapshot;
  scanError: string;
  scannerRunning: boolean;
  onUpdateFreeformSnipeConfig: (patch: Partial<FreeformSnipeConfig>) => void;
  onResetFreeformSessionCounter: () => void;
  onToggleScanner: () => void;
  onToggleAutoCheckout: () => void;
  onActivateQuickSnipe: (payload: QuickAutoSnipeActivation) => Promise<void>;
  onPauseQuickSnipe: () => void;
  onScanArmedChannelNow: () => void;
  onScanRealDeals: (payload: RealScanRequestPayload) => Promise<void>;
  onCancelQueueItem: (id: string) => void;
  onClearPendingQueue: () => void;
  onClearScannedDeals: () => void;
  onSnipeDeal: (dealId: string) => void;
  onInspectDeal: (deal: LiveDeal, analysis: DealAnalysis) => void;
  onAddChannel: (shopName: string, handle: string, category: string) => void;
  onToggleChannelWatch: (channelId: string) => void;
  onGoToVault: () => void;
  onGoToAccounts: () => void;
  onNotify: (title: string, message: string, kind: 'deal' | 'order' | 'warning' | 'security') => void;
}

const REAL_SCAN_SUGGESTIONS = [
  'Cocoon Vietnam',
  'La Roche-Posay B5',
  'Anker sạc nhanh',
  'LocknLock bình giữ nhiệt',
];

export function LiveSniperView({
  deals,
  channels,
  orders,
  settings,
  vaultUnlocked,
  activeTikTokHandle,
  armedChannelId,
  benchmarks,
  lastQuickSnipeSummary,
  bridgeSession,
  freeformSnipeConfig,
  freeformSessionSnipedCount,
  scanningRealDeals,
  scanQueue,
  scanError,
  scannerRunning,
  onUpdateFreeformSnipeConfig,
  onResetFreeformSessionCounter,
  onToggleScanner,
  onToggleAutoCheckout,
  onActivateQuickSnipe,
  onPauseQuickSnipe,
  onScanArmedChannelNow,
  onScanRealDeals,
  onCancelQueueItem,
  onClearPendingQueue,
  onClearScannedDeals,
  onSnipeDeal,
  onInspectDeal,
  onAddChannel,
  onToggleChannelWatch,
  onGoToVault,
  onGoToAccounts,
  onNotify,
}: LiveSniperViewProps) {
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [selectedChannelId, setSelectedChannelId] = useState<string>(armedChannelId ?? 'all');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');
  const [realScanInput, setRealScanInput] = useState('');
  const [localScanError, setLocalScanError] = useState('');

  const [showAddChannel, setShowAddChannel] = useState(false);
  const [newShopName, setNewShopName] = useState('');
  const [newHandle, setNewHandle] = useState('');
  const [newCategory, setNewCategory] = useState('Mỹ phẩm');
  const [channelFormError, setChannelFormError] = useState('');

  const searchDebouncer = useMemo(
    () => createDebouncer((val: string) => setDebouncedSearchQuery(val), 200),
    []
  );

  useEffect(() => {
    searchDebouncer.call(searchQuery);
    return () => searchDebouncer.cancel();
  }, [searchQuery, searchDebouncer]);

  useEffect(() => {
    if (armedChannelId) {
      setSelectedChannelId(armedChannelId);
    }
  }, [armedChannelId]);

  const activeArmedChannel = useMemo(
    () => (armedChannelId ? channels.find((c) => c.id === armedChannelId) ?? null : null),
    [armedChannelId, channels]
  );

  const analyzedDeals = useMemo(() => {
    return deals.map((deal) => ({
      deal,
      analysis: analyzeDeal({
        title: deal.title,
        livePrice: deal.livePrice,
        listedOriginalPrice: deal.listedOriginalPrice,
        realMarketPrice: deal.realMarketPrice,
        shippingFee: deal.shippingFee,
      }),
    }));
  }, [deals]);

  const filteredDeals = useMemo(() => {
    const q = debouncedSearchQuery.trim().toLowerCase();
    return analyzedDeals.filter(({ deal, analysis }) => {
      if (selectedChannelId !== 'all' && deal.channelId !== selectedChannelId) {
        return false;
      }
      if (filterMode === 'real_deal' && analysis.verdict !== 'real_deal') {
        return false;
      }
      if (filterMode === 'gifts' && !analysis.isGift) {
        return false;
      }
      if (filterMode === 'fake_sale' && analysis.verdict !== 'fake_sale') {
        return false;
      }
      if (q) {
        const hay = `${deal.title} ${deal.shopName} ${deal.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [analyzedDeals, filterMode, selectedChannelId, debouncedSearchQuery]);

  const confirmedOrders = useMemo(
    () => orders.filter((o) => o.status === 'confirmed'),
    [orders]
  );

  const totalRealSavings = useMemo(
    () => confirmedOrders.reduce((sum, o) => sum + Math.max(0, o.realSavingsVnd), 0),
    [confirmedOrders]
  );

  const avgCheckoutMs = useMemo(() => {
    if (confirmedOrders.length === 0) return 0;
    const sum = confirmedOrders.reduce((acc, o) => acc + o.checkoutLatencyMs, 0);
    return Math.round(sum / confirmedOrders.length);
  }, [confirmedOrders]);

  const activeRealDealsCount = useMemo(
    () =>
      analyzedDeals.filter(
        ({ deal, analysis }) =>
          analysis.verdict === 'real_deal' && !deal.sniped && deal.stockRemaining > 0
      ).length,
    [analyzedDeals]
  );

  const handleChannelSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleanName = newShopName.trim();
    const cleanHandle = newHandle.trim();
    if (!cleanName || !cleanHandle) {
      setChannelFormError('Vui lòng nhập tên kênh và ID TikTok (ví dụ: @cocoonvietnam).');
      return;
    }
    const formattedHandle = cleanHandle.startsWith('@') ? cleanHandle : `@${cleanHandle}`;
    onAddChannel(cleanName, formattedHandle, newCategory);
    setNewShopName('');
    setNewHandle('');
    setChannelFormError('');
    setShowAddChannel(false);
  };

  const handleRealScanSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalScanError('');
    const raw = realScanInput.trim();
    if (!raw) {
      setLocalScanError(
        'Nhập tên sản phẩm/thương hiệu, @ID kênh live hoặc dán link sản phẩm TikTok Shop để quét thật.'
      );
      return;
    }

    setSelectedChannelId('all');

    if (/^https?:\/\//i.test(raw) || /^\d{10,22}$/.test(raw)) {
      if (/tiktok\.com\/@[^/]+\/live/i.test(raw)) {
        await onScanRealDeals({ channelInput: raw });
      } else {
        await onScanRealDeals({ productUrl: raw });
      }
      return;
    }

    if (raw.startsWith('@')) {
      await onScanRealDeals({ channelInput: raw });
      return;
    }

    await onScanRealDeals({ query: raw });
  };

  const formatCountdown = (sec: number) => {
    const clamped = Math.max(0, sec);
    const m = Math.floor(clamped / 60);
    const s = clamped % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const combinedScanError = localScanError || scanError;

  return (
    <div className="space-y-6">
      {!vaultUnlocked && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm text-amber-900">
            <Lock className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
            <span>
              Két tài khoản đang khóa. Mở khóa bằng mã PIN để kích hoạt chốt đơn COD và tự động chốt deal thật.
            </span>
          </div>
          <button
            type="button"
            onClick={onGoToVault}
            className="px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md whitespace-nowrap"
          >
            Mở khóa két
          </button>
        </div>
      )}

      {/* 4-column flat summary strip */}
      <section
        aria-label="Tổng quan phiên săn live"
        className="border border-slate-200 rounded-lg overflow-hidden bg-slate-200 grid grid-cols-2 lg:grid-cols-4 gap-px"
      >
        <div className="bg-white p-4 sm:p-5">
          <div className="text-xs text-slate-500">Deal thật hời đã quét</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {activeRealDealsCount}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Đối chiếu giá thị trường thật
          </div>
        </div>
        <div className="bg-white p-4 sm:p-5">
          <div className="text-xs text-slate-500">Đơn COD đã chốt thành công</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
            {confirmedOrders.length}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Ưu tiên thanh toán khi nhận
          </div>
        </div>
        <div className="bg-white p-4 sm:p-5">
          <div className="text-xs text-slate-500">Tổng tiết kiệm thực tế</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {formatVnd(totalRealSavings)}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            So với giá bán thị trường thực
          </div>
        </div>
        <div className="bg-white p-4 sm:p-5">
          <div className="text-xs text-slate-500">Tốc độ chốt đơn trung bình</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-rose-600 mt-1">
            {avgCheckoutMs > 0 ? `${avgCheckoutMs} ms` : '—'}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Luồng tối ưu thanh toán COD
          </div>
        </div>
      </section>

      {/* 1-Click Freeform Appreciation Gift & Price-Ceiling Auto-Snipe */}
      <FreeformGiftSnipePanel
        config={freeformSnipeConfig}
        sessionSnipedCount={freeformSessionSnipedCount}
        activeTikTokHandle={activeTikTokHandle}
        vaultUnlocked={vaultUnlocked}
        bridgeSession={bridgeSession}
        onUpdateConfig={onUpdateFreeformSnipeConfig}
        onResetSessionCounter={onResetFreeformSessionCounter}
        onGoToVault={onGoToVault}
        onNotify={onNotify}
      />

      {/* Quick 1-Step Live Channel + Account + Discount % Auto-Snipe */}
      <QuickLiveAutoSnipePanel
        activeChannel={activeArmedChannel}
        activeTikTokHandle={activeTikTokHandle}
        settings={settings}
        vaultUnlocked={vaultUnlocked}
        benchmarks={benchmarks}
        lastSummary={lastQuickSnipeSummary}
        scanningRealDeals={scanningRealDeals}
        bridgeSession={bridgeSession}
        onActivateQuickSnipe={onActivateQuickSnipe}
        onPauseQuickSnipe={onPauseQuickSnipe}
        onScanArmedChannelNow={onScanArmedChannelNow}
        onGoToVault={onGoToVault}
        onNotify={onNotify}
      />

      {/* Dedicated Real Deal Scanner Bar (URL / Brand / Product Keyword) */}
      <section
        aria-label="Bộ quét deal thật TikTok Shop và giá thị trường"
        className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 space-y-3.5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Quét deal thật theo link sản phẩm, kênh hoặc từ khóa thương hiệu
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Dán link TikTok Shop, @kênh live hoặc nhập tên sản phẩm. Máy chủ kiểm tra trang TikTok công khai và đối chiếu giá bán thực tế từ các sàn uy tín kèm nguồn trích dẫn.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleScanner}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
            >
              {scannerRunning ? (
                <>
                  <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Tạm dừng nhận cầu nối</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Tiếp tục nhận cầu nối</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => setShowAddChannel((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Thêm kênh theo dõi</span>
            </button>
          </div>
        </div>

        <form onSubmit={(e) => void handleRealScanSubmit(e)} className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1 min-w-0">
            <Globe
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="real-deal-scan-input"
              type="text"
              value={realScanInput}
              onChange={(e) => {
                setRealScanInput(e.target.value);
                if (localScanError) setLocalScanError('');
              }}
              aria-label="Nhập link sản phẩm TikTok Shop, @kênh hoặc từ khóa cần quét thật"
              placeholder="VD: Cocoon nước tẩy trang, @cocoonvietnam, hoặc https://shop.tiktok.com/view/product/..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            {scanningRealDeals ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Radar className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>
              {scanningRealDeals
                ? 'Thêm vào hàng đợi'
                : 'Quét deal thật'}
            </span>
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500">Quét nhanh thương hiệu thật:</span>
          {REAL_SCAN_SUGGESTIONS.map((term) => {
            const termLower = term.toLowerCase();
            const isRunning = scanQueue.active?.label.toLowerCase() === termLower;
            const isQueued = scanQueue.pending.some((p) => p.label.toLowerCase() === termLower);
            return (
              <button
                key={term}
                type="button"
                onClick={() => {
                  setRealScanInput(term);
                  setSelectedChannelId('all');
                  void onScanRealDeals({ query: term });
                }}
                className={`px-2.5 py-1 text-xs font-medium border rounded-md transition-colors whitespace-nowrap ${
                  isRunning
                    ? 'bg-slate-900 text-white border-slate-900'
                    : isQueued
                    ? 'bg-amber-50 text-amber-800 border-amber-300'
                    : 'text-slate-700 bg-slate-50 hover:bg-slate-100 border-slate-200'
                }`}
              >
                {term}
                {isRunning ? ' · Đang quét' : isQueued ? ' · Đang chờ' : ''}
              </button>
            );
          })}
        </div>

        {scanQueue.totalInFlight > 0 && (
          <div
            data-testid="scan-queue-panel"
            className="bg-slate-50 border border-slate-200 rounded-md p-3 space-y-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2 text-slate-700">
                <Layers className="w-3.5 h-3.5 text-slate-600 shrink-0" aria-hidden="true" />
                <span className="font-semibold text-slate-900">
                  Hàng đợi quét tuần tự
                </span>
                <span className="text-slate-500 font-mono tabular-nums">
                  (Debounce 350ms · Giãn cách 1.2s · {scanQueue.pendingCount} đang chờ
                  {scanQueue.dedupedCount > 0 ? ` · Đã gộp ${scanQueue.dedupedCount} trùng lặp` : ''})
                </span>
              </div>

              {scanQueue.pendingCount > 0 && (
                <button
                  type="button"
                  onClick={onClearPendingQueue}
                  className="text-xs font-medium text-rose-600 hover:text-rose-700 whitespace-nowrap"
                >
                  Xóa hàng đợi chờ
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              {scanQueue.active && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-slate-900 text-white rounded-md font-medium">
                  <RefreshCw className="w-3 h-3 animate-spin shrink-0" aria-hidden="true" />
                  <span className="truncate max-w-[220px]">
                    Đang quét: {scanQueue.active.label}
                  </span>
                </span>
              )}

              {scanQueue.pending.map((item, idx) => (
                <span
                  key={item.id}
                  className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 bg-white border border-slate-200 text-slate-700 rounded-md"
                >
                  <Clock className="w-3 h-3 text-slate-400 shrink-0" aria-hidden="true" />
                  <span className="font-mono text-slate-400">#{idx + 1}</span>
                  <span className="truncate max-w-[180px]">{item.label}</span>
                  <button
                    type="button"
                    onClick={() => onCancelQueueItem(item.id)}
                    aria-label={`Hủy mục ${item.label}`}
                    className="p-0.5 text-slate-400 hover:text-rose-600 rounded"
                  >
                    <X className="w-3 h-3" aria-hidden="true" />
                  </button>
                </span>
              ))}
            </div>
          </div>
        )}

        {combinedScanError && (
          <p role="alert" className="text-xs font-medium text-rose-600">
            {combinedScanError}
          </p>
        )}

        {showAddChannel && (
          <form
            onSubmit={handleChannelSubmit}
            className="pt-3 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
          >
            <div>
              <label htmlFor="new-shop-name" className="block text-xs font-medium text-slate-700 mb-1">
                Tên Shop / Kênh
              </label>
              <input
                id="new-shop-name"
                type="text"
                value={newShopName}
                onChange={(e) => setNewShopName(e.target.value)}
                placeholder="VD: Cocoon Vietnam"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
              />
            </div>
            <div>
              <label htmlFor="new-shop-handle" className="block text-xs font-medium text-slate-700 mb-1">
                ID TikTok Live
              </label>
              <input
                id="new-shop-handle"
                type="text"
                value={newHandle}
                onChange={(e) => setNewHandle(e.target.value)}
                placeholder="VD: @cocoonvietnam"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
              />
            </div>
            <div>
              <label htmlFor="new-shop-category" className="block text-xs font-medium text-slate-700 mb-1">
                Ngành hàng
              </label>
              <select
                id="new-shop-category"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:border-slate-900"
              >
                <option value="Mỹ phẩm">Mỹ phẩm</option>
                <option value="Công nghệ">Công nghệ</option>
                <option value="Gia dụng">Gia dụng</option>
                <option value="Đời sống">Đời sống</option>
                <option value="Thời trang">Thời trang</option>
              </select>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md whitespace-nowrap"
              >
                Theo dõi kênh
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowAddChannel(false);
                  setChannelFormError('');
                }}
                className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                Hủy
              </button>
            </div>
            {channelFormError && (
              <p className="sm:col-span-4 text-xs text-rose-600">{channelFormError}</p>
            )}
          </form>
        )}

        {channels.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setSelectedChannelId('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                selectedChannelId === 'all'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              Tất cả kênh ({channels.filter((c) => c.isWatching).length})
            </button>

            {channels.map((ch) => {
              const active = selectedChannelId === ch.id;
              return (
                <div key={ch.id} className="inline-flex items-center">
                  <button
                    type="button"
                    onClick={() => setSelectedChannelId(ch.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-l-md border transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <span>{ch.shopName}</span>
                    <span className={`mx-1.5 ${active ? 'text-slate-500' : 'text-slate-300'}`} aria-hidden="true">
                      ·
                    </span>
                    <span className={`font-mono ${active ? 'text-slate-300' : 'text-slate-400'}`}>
                      {ch.handle}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleChannelWatch(ch.id)}
                    aria-label={
                      ch.isWatching
                        ? `Tắt theo dõi kênh ${ch.shopName}`
                        : `Bật theo dõi kênh ${ch.shopName}`
                    }
                    className={`px-2 py-1.5 text-xs border-y border-r rounded-r-md transition-colors whitespace-nowrap ${
                      ch.isWatching
                        ? 'bg-emerald-50 text-emerald-700 border-slate-200 hover:bg-emerald-100'
                        : 'bg-slate-100 text-slate-500 border-slate-200 hover:bg-slate-200'
                    }`}
                  >
                    {ch.isWatching ? 'Đang quét' : 'Tắt'}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Main Real Deals Feed */}
      <section aria-label="Danh sách sản phẩm và quà tặng thật đã quét" className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div
              role="group"
              aria-label="Lọc theo kết quả phân tích giá"
              className="inline-flex items-center p-1 bg-slate-100 rounded-lg"
            >
              {(
                [
                  { id: 'all', label: 'Tất cả' },
                  { id: 'real_deal', label: 'Deal Hời Thật' },
                  { id: 'gifts', label: 'Quà Tặng' },
                  { id: 'fake_sale', label: 'Giá Ảo' },
                ] as { id: FilterMode; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterMode(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    filterMode === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative min-w-[240px] sm:w-64 flex-1 sm:flex-none">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Tìm sản phẩm hoặc shop"
                placeholder="Lọc theo sản phẩm hoặc shop..."
                className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-200 rounded-md focus:outline-none focus:border-slate-900"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="text-xs text-slate-600 flex flex-wrap items-center gap-2">
              <span>
                Tài khoản:{' '}
                <button
                  type="button"
                  onClick={onGoToAccounts}
                  className="font-mono font-semibold text-slate-900 underline decoration-slate-300 underline-offset-2 hover:decoration-slate-900"
                >
                  {activeTikTokHandle || 'Chưa liên kết'}
                </button>
              </span>
              <span className="text-slate-300" aria-hidden="true">
                ·
              </span>
              <span>
                Mặc định:{' '}
                <span className="font-semibold text-slate-900">
                  {settings.defaultPaymentMethod === 'COD' ? 'COD' : settings.defaultPaymentMethod}
                </span>
              </span>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={settings.autoCheckoutEnabled}
              onClick={onToggleAutoCheckout}
              className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                settings.autoCheckoutEnabled
                  ? 'bg-emerald-700 text-white border-emerald-700 hover:bg-emerald-800'
                  : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
              }`}
            >
              <span>
                Tự động chốt đơn: {settings.autoCheckoutEnabled ? 'Đang bật' : 'Đang tắt'}
              </span>
            </button>

            {deals.length > 0 && (
              <button
                type="button"
                onClick={onClearScannedDeals}
                aria-label="Xóa danh sách deal đã quét"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-slate-500 hover:text-rose-700 border border-slate-200 rounded-lg whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Xóa danh sách</span>
              </button>
            )}
          </div>
        </div>

        {/* Feed rows */}
        <div className="divide-y divide-slate-200" data-testid="live-deals-list">
          {scanningRealDeals && filteredDeals.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <RefreshCw className="w-5 h-5 text-rose-600 animate-spin mx-auto" aria-hidden="true" />
              <p className="text-sm font-semibold text-slate-900">
                Đang quét deal thật &amp; đối chiếu giá thị trường Việt Nam...
              </p>
              <p className="text-xs text-slate-500">
                Hệ thống đang kiểm tra dữ liệu công khai từ TikTok Shop và so sánh giá trên các sàn chính hãng.
              </p>
            </div>
          ) : filteredDeals.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <p className="text-sm font-semibold text-slate-900">
                Chưa có deal thật nào trong danh sách
              </p>
              <p className="text-xs text-slate-500 max-w-lg mx-auto leading-relaxed">
                Toàn bộ dữ liệu mô phỏng đã được gỡ bỏ. Hãy nhập kênh TikTok đang live ở khung phía trên, gõ tên sản phẩm/link TikTok Shop để quét thật, hoặc chạy <strong>Script Cầu Nối Live</strong> trên tab livestream để nhận giỏ hàng thật theo thời gian thực.
              </p>
              <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  disabled={scanningRealDeals}
                  onClick={() => void onScanRealDeals({ query: 'Cocoon Vietnam flash sale TikTok Shop' })}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg whitespace-nowrap"
                >
                  <Radar className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Quét deal thật ngay</span>
                </button>
              </div>
            </div>
          ) : (
            filteredDeals.map(({ deal, analysis }) => {
              const stockPct = Math.max(
                0,
                Math.min(100, Math.round((deal.stockRemaining / Math.max(1, deal.stockTotal)) * 100))
              );
              const verdictTone =
                analysis.verdict === 'real_deal'
                  ? 'text-emerald-700'
                  : analysis.verdict === 'fair'
                  ? 'text-amber-700'
                  : 'text-rose-700';

              const VerdictIcon =
                analysis.verdict === 'real_deal'
                  ? CheckCircle2
                  : analysis.verdict === 'fair'
                  ? AlertTriangle
                  : ShieldAlert;

              const isBlockedFake = settings.blockFakeSales && analysis.verdict === 'fake_sale';
              const safeProductUrl = isSafeHttpsUrl(deal.productUrl) ? deal.productUrl : null;
              const originLabel =
                deal.dataOrigin === 'live_bridge'
                  ? 'Giỏ hàng Live thật'
                  : deal.dataOrigin === 'manual_check'
                  ? 'Kiểm tra thủ công'
                  : 'Quét giá thực Google';

              return (
                <article
                  key={deal.id}
                  className="p-4 sm:p-5 hover:bg-slate-50/70 transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  {/* Left: Thumbnail + Product info & metadata */}
                  <div className="flex items-start gap-3.5 min-w-0 flex-1">
                    <ProductThumb src={deal.imageUrl} alt={deal.title} size="md" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                        <span className="font-medium text-slate-700">{deal.shopName}</span>
                        <span aria-hidden="true">·</span>
                        <span>{deal.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="text-slate-600">{originLabel}</span>
                        {analysis.isGift && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 font-semibold text-rose-700">
                              <Gift className="w-3.5 h-3.5" aria-hidden="true" />
                              Quà tặng nhận diện tự động
                            </span>
                          </>
                        )}
                      </div>

                      <h3 className="text-sm sm:text-base font-semibold text-slate-900 mt-1 leading-snug">
                        {deal.title}
                      </h3>

                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                        <span className={`inline-flex items-center gap-1 font-semibold ${verdictTone}`}>
                          <VerdictIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>{analysis.shortVerdictLabel}</span>
                        </span>

                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>

                        <span className="text-slate-600 tabular-nums">
                          {analysis.realDiscountPct > 0
                            ? `Giảm thực ${analysis.realDiscountPct}% (tiết kiệm ${formatVnd(Math.max(0, analysis.realSavingsVnd))})`
                            : `Cao hơn giá thị trường ${formatVnd(Math.abs(analysis.realSavingsVnd))}`}
                        </span>

                        {analysis.verdict !== 'fake_sale' && (
                          <>
                            <span className="text-slate-300" aria-hidden="true">
                              ·
                            </span>
                            <span
                              className={`font-mono tabular-nums font-medium ${
                                analysis.realDiscountPct > settings.minRealDiscountPct
                                  ? 'text-emerald-700'
                                  : 'text-slate-500'
                              }`}
                            >
                              {analysis.realDiscountPct > settings.minRealDiscountPct
                                ? `Đạt ngưỡng >${settings.minRealDiscountPct}%`
                                : `Dưới ngưỡng >${settings.minRealDiscountPct}%`}
                            </span>
                          </>
                        )}

                        {analysis.isInflatedListPrice && (
                          <>
                            <span className="text-slate-300" aria-hidden="true">
                              ·
                            </span>
                            <span className="text-amber-700 font-medium tabular-nums">
                              Shop kê giá gốc +{analysis.priceInflationPct}%
                            </span>
                          </>
                        )}
                      </div>

                      {deal.sourceLinks && deal.sourceLinks.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500">
                          <span>Nguồn đối chiếu thật:</span>
                          {deal.sourceLinks.slice(0, 3).map((src, idx) => (
                            <span key={src.uri} className="inline-flex items-center gap-1">
                              {idx > 0 && <span aria-hidden="true">·</span>}
                              <a
                                href={src.uri}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-slate-700 hover:text-rose-600 underline decoration-slate-300 underline-offset-2 truncate max-w-[180px]"
                              >
                                {src.title}
                              </a>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Middle: Transparent Price Comparison Grid */}
                  <div className="grid grid-cols-3 gap-4 lg:w-[330px] shrink-0 border-t lg:border-t-0 pt-3 lg:pt-0 border-slate-100">
                    <div>
                      <div className="text-xs text-slate-500">Giá Quét</div>
                      <div className="text-base font-bold font-mono tabular-nums text-rose-600 mt-0.5">
                        {formatVnd(deal.livePrice)}
                      </div>
                      <div className="text-xs text-slate-400 font-mono tabular-nums">
                        {deal.shippingFee === 0 ? 'Freeship' : `+${formatVnd(deal.shippingFee)} ship`}
                      </div>
                    </div>

                    <div>
                      <div className="text-xs text-slate-500">Giá thị trường</div>
                      <div className="text-sm font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
                        {formatVnd(deal.realMarketPrice)}
                      </div>
                      <div className="text-xs text-slate-400 font-mono tabular-nums line-through">
                        {formatVnd(deal.listedOriginalPrice)}
                      </div>
                    </div>

                    <div>
                      <div className="text-xs text-slate-500">Phiên quét</div>
                      <div className="text-sm font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
                        {deal.stockRemaining}/{deal.stockTotal}
                      </div>
                      <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mt-1">
                        <div
                          className={`h-full rounded-full ${
                            deal.stockRemaining <= 5 ? 'bg-rose-600' : 'bg-slate-700'
                          }`}
                          style={{ width: `${stockPct}%` }}
                        />
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
                        Còn {formatCountdown(deal.expiresInSec)}
                      </div>
                    </div>
                  </div>

                  {/* Right: Actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-slate-100">
                    {safeProductUrl && (
                      <a
                        href={safeProductUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Mở link</span>
                      </a>
                    )}

                    <button
                      type="button"
                      onClick={() => onInspectDeal(deal, analysis)}
                      className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
                    >
                      Phân tích giá
                    </button>

                    <button
                      type="button"
                      disabled={deal.sniped || deal.stockRemaining <= 0 || !vaultUnlocked}
                      onClick={() => onSnipeDeal(deal.id)}
                      aria-label={`Chốt COD ngay sản phẩm ${deal.title}`}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                        deal.sniped
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : isBlockedFake
                          ? 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200'
                          : 'bg-rose-600 text-white hover:bg-rose-700 disabled:bg-slate-200 disabled:text-slate-500'
                      }`}
                    >
                      <Zap className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {deal.sniped
                          ? 'Đã chốt COD'
                          : deal.stockRemaining <= 0
                          ? 'Hết suất'
                          : !vaultUnlocked
                          ? 'Cần mở két'
                          : isBlockedFake
                          ? 'Chốt thủ công'
                          : settings.defaultPaymentMethod === 'COD'
                          ? 'Chốt COD ngay'
                          : 'Chốt nhanh'}
                      </span>
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
