import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Pause,
  Radar,
  RefreshCw,
  X,
  Zap,
} from 'lucide-react';
import type { LiveChannel, MarketBenchmark, SniperSettings } from '../types/sniper';
import {
  generateLiveRoomAutoSnipeScript,
  parseLiveChannelInput,
} from '../utils/liveAutoSnipe';
import { parseTikTokAccountInput } from '../utils/tiktokAccount';

export interface QuickAutoSnipeActivation {
  channelHandle: string;
  channelName: string;
  liveUrl: string;
  accountHandle: string;
  accountProfileUrl: string;
  minRealDiscountPct: number;
}

export interface QuickAutoSnipeSummary {
  channelId: string;
  channelHandle: string;
  liveUrl: string;
  accountHandle: string;
  minRealDiscountPct: number;
  autoSnipedCount: number;
  skippedCount: number;
  probeNote?: string;
  scannedAt: string;
}

export interface BridgeSessionInfo {
  bridgeToken: string;
  ingestUrl: string;
  configUrl?: string;
}

interface QuickLiveAutoSnipePanelProps {
  activeChannel: LiveChannel | null;
  activeTikTokHandle: string;
  settings: SniperSettings;
  vaultUnlocked: boolean;
  benchmarks: MarketBenchmark[];
  lastSummary: QuickAutoSnipeSummary | null;
  scanningRealDeals: boolean;
  bridgeSession: BridgeSessionInfo | null;
  onActivateQuickSnipe: (payload: QuickAutoSnipeActivation) => Promise<void>;
  onPauseQuickSnipe: () => void;
  onScanArmedChannelNow: () => void;
  onGoToVault: () => void;
  onNotify: (title: string, message: string, kind: 'deal' | 'order' | 'warning' | 'security') => void;
}

const PRESET_DISCOUNTS = [30, 50, 70];

export function QuickLiveAutoSnipePanel({
  activeChannel,
  activeTikTokHandle,
  settings,
  vaultUnlocked,
  benchmarks,
  lastSummary,
  scanningRealDeals,
  bridgeSession,
  onActivateQuickSnipe,
  onPauseQuickSnipe,
  onScanArmedChannelNow,
  onGoToVault,
  onNotify,
}: QuickLiveAutoSnipePanelProps) {
  const [channelInput, setChannelInput] = useState(activeChannel?.handle ?? '');
  const [accountInput, setAccountInput] = useState(
    vaultUnlocked && activeTikTokHandle.startsWith('@') ? activeTikTokHandle : ''
  );
  const [discountInput, setDiscountInput] = useState(String(settings.minRealDiscountPct));
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Script drawer state
  const [scriptDrawerOpen, setScriptDrawerOpen] = useState(false);
  const [autoSubmitOrder, setAutoSubmitOrder] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);

  useEffect(() => {
    if (vaultUnlocked && activeTikTokHandle.startsWith('@')) {
      setAccountInput(activeTikTokHandle);
    }
  }, [activeTikTokHandle, vaultUnlocked]);

  useEffect(() => {
    setDiscountInput(String(settings.minRealDiscountPct));
  }, [settings.minRealDiscountPct]);

  useEffect(() => {
    if (activeChannel?.handle) {
      setChannelInput(activeChannel.handle);
    }
  }, [activeChannel?.handle]);

  const parsedDiscountNum = useMemo(() => {
    const n = Number(discountInput);
    if (!Number.isFinite(n)) return settings.minRealDiscountPct;
    return Math.max(5, Math.min(95, Math.round(n)));
  }, [discountInput, settings.minRealDiscountPct]);

  const isArmed = Boolean(settings.autoCheckoutEnabled && activeChannel);
  const effectiveScriptTarget = useMemo(() => {
    if (activeChannel) {
      return {
        handle: activeChannel.handle,
        liveUrl: `https://www.tiktok.com/${activeChannel.handle}/live`,
      };
    }
    const parsedTyped = parseLiveChannelInput(channelInput);
    if (parsedTyped.valid) {
      return {
        handle: parsedTyped.handle,
        liveUrl: parsedTyped.liveUrl,
      };
    }
    return {
      handle: '@tiktoklive',
      liveUrl: 'https://www.tiktok.com/live',
    };
  }, [activeChannel, channelInput]);

  const activeLiveUrl = activeChannel
    ? `https://www.tiktok.com/${activeChannel.handle}/live`
    : lastSummary?.liveUrl ?? effectiveScriptTarget.liveUrl;

  const generatedScript = useMemo(() => {
    if (!scriptDrawerOpen) return '';
    return generateLiveRoomAutoSnipeScript({
      liveChannelHandle: effectiveScriptTarget.handle,
      liveRoomUrl: effectiveScriptTarget.liveUrl,
      tiktokAccountHandle: activeTikTokHandle.startsWith('@')
        ? activeTikTokHandle
        : '@hoangnam.deals',
      minRealDiscountPct: parsedDiscountNum,
      maxAutoOrderBudget: settings.maxAutoOrderBudget,
      preferCod: settings.defaultPaymentMethod === 'COD' || settings.preferCodForGifts,
      autoSubmitOrder,
      benchmarks,
      ingestUrl: bridgeSession?.ingestUrl,
      bridgeToken: bridgeSession?.bridgeToken,
    });
  }, [
    scriptDrawerOpen,
    effectiveScriptTarget,
    activeTikTokHandle,
    parsedDiscountNum,
    settings.maxAutoOrderBudget,
    settings.defaultPaymentMethod,
    settings.preferCodForGifts,
    autoSubmitOrder,
    benchmarks,
    bridgeSession,
  ]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!vaultUnlocked) {
      setFormError('Vui lòng mở khóa Két Tài Khoản bằng mã PIN trước khi bật tự động chốt đơn.');
      return;
    }

    const parsedChannel = parseLiveChannelInput(channelInput);
    if (!parsedChannel.valid) {
      setFormError(parsedChannel.error || 'Kênh đang live không hợp lệ.');
      return;
    }

    const parsedAccount = parseTikTokAccountInput(accountInput);
    if (!parsedAccount.valid) {
      setFormError(parsedAccount.error || 'Tài khoản TikTok chốt đơn không hợp lệ.');
      return;
    }

    const pct = Number(discountInput);
    if (!Number.isFinite(pct) || pct < 5 || pct > 95) {
      setFormError('Tỉ lệ giảm thực tối thiểu phải nằm trong khoảng 5% – 95%.');
      return;
    }

    setSubmitting(true);
    try {
      await onActivateQuickSnipe({
        channelHandle: parsedChannel.handle,
        channelName: parsedChannel.displayName,
        liveUrl: parsedChannel.liveUrl,
        accountHandle: parsedAccount.handle,
        accountProfileUrl: parsedAccount.profileUrl,
        minRealDiscountPct: Math.round(pct),
      });
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Không thể quét và kích hoạt tự động chốt kênh live.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyScript = async () => {
    if (!generatedScript) return;
    try {
      await navigator.clipboard.writeText(generatedScript);
      setCopiedScript(true);
      setTimeout(() => setCopiedScript(false), 2000);
    } catch {
      onNotify(
        'Sao chép thủ công',
        'Trình duyệt hạn chế clipboard, hãy bôi đen và sao chép trực tiếp đoạn mã.',
        'warning'
      );
    }
  };

  const handleDownloadUserScript = () => {
    if (!generatedScript) return;
    const cleanHandle = effectiveScriptTarget.handle.replace(/[^a-zA-Z0-9._-]/g, '') || 'tiktoklive';
    const blob = new Blob([generatedScript], { type: 'application/javascript;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chotnhanh-real-live-${cleanHandle}-gt${parsedDiscountNum}pct.user.js`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const busy = submitting || scanningRealDeals;

  return (
    <section
      aria-label="Khai báo nhanh tự động quét và chốt deal thật theo tỉ lệ giảm thực"
      className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm sm:text-base font-semibold text-slate-900">
            Quét kênh Live thật &amp; tự động chốt theo tỉ lệ % giảm thực
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
            Nhập kênh TikTok đang live, tài khoản chốt đơn và tỉ lệ % giảm thực mong muốn. Hệ thống quét dữ liệu thật từ TikTok &amp; đối chiếu giá thị trường qua Google Search, tự động chốt COD khi mức giảm thực vượt ngưỡng.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs shrink-0">
          <span className="text-slate-500 mr-1">Mức nhanh:</span>
          {PRESET_DISCOUNTS.map((preset) => {
            const active = parsedDiscountNum === preset;
            return (
              <button
                key={preset}
                type="button"
                onClick={() => setDiscountInput(String(preset))}
                className={`px-2.5 py-1 font-mono tabular-nums font-semibold rounded-md border transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                &gt;{preset}%
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => {
              setScriptDrawerOpen(true);
              setCopiedScript(false);
            }}
            className="ml-1 inline-flex items-center gap-1.5 px-2.5 py-1 font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap"
          >
            <Code2 className="w-3.5 h-3.5 text-rose-600 shrink-0" aria-hidden="true" />
            <span>Script Cầu Nối Live</span>
          </button>
        </div>
      </div>

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
      >
        <div className="md:col-span-4">
          <label
            htmlFor="quick-live-channel"
            className="block text-xs font-medium text-slate-700 mb-1"
          >
            Kênh đang live (ID @kênh hoặc link TikTok Live)
          </label>
          <input
            id="quick-live-channel"
            type="text"
            value={channelInput}
            onChange={(e) => {
              setChannelInput(e.target.value);
              if (formError) setFormError('');
            }}
            placeholder="VD: @cocoonvietnam hoặc tiktok.com/@shop/live"
            className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
          />
        </div>

        <div className="md:col-span-3">
          <label
            htmlFor="quick-tiktok-account"
            className="block text-xs font-medium text-slate-700 mb-1"
          >
            Tài khoản TikTok chốt đơn
          </label>
          <input
            id="quick-tiktok-account"
            type="text"
            value={accountInput}
            onChange={(e) => {
              setAccountInput(e.target.value);
              if (formError) setFormError('');
            }}
            placeholder="VD: @hoangnam.deals"
            className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
          />
        </div>

        <div className="md:col-span-2">
          <label
            htmlFor="quick-discount-pct"
            className="block text-xs font-medium text-slate-700 mb-1"
          >
            Giảm hơn (%)
          </label>
          <div className="relative">
            <input
              id="quick-discount-pct"
              type="number"
              min={5}
              max={95}
              step={1}
              value={discountInput}
              onChange={(e) => {
                setDiscountInput(e.target.value);
                if (formError) setFormError('');
              }}
              className="w-full pl-3 pr-7 py-2 text-sm font-mono tabular-nums font-semibold border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
            />
            <span
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-500 pointer-events-none"
              aria-hidden="true"
            >
              %
            </span>
          </div>
        </div>

        <div className="md:col-span-3 flex items-center gap-2">
          <button
            type="submit"
            disabled={busy}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 disabled:bg-rose-400 rounded-md transition-colors whitespace-nowrap"
          >
            {busy ? (
              <RefreshCw className="w-3.5 h-3.5 shrink-0 animate-spin" aria-hidden="true" />
            ) : (
              <Zap className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>
              {busy
                ? 'Đang quét thật...'
                : isArmed
                ? `Quét & cập nhật (>${parsedDiscountNum}%)`
                : `Quét & tự chốt > ${parsedDiscountNum}%`}
            </span>
          </button>

          {isArmed && (
            <button
              type="button"
              onClick={onPauseQuickSnipe}
              aria-label="Tạm dừng tự động chốt theo tỉ lệ"
              className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap shrink-0"
            >
              <Pause className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Dừng</span>
            </button>
          )}
        </div>
      </form>

      {formError && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 text-xs text-rose-600 font-medium">
          <span>{formError}</span>
          {!vaultUnlocked && (
            <button
              type="button"
              onClick={onGoToVault}
              className="underline font-semibold text-slate-900"
            >
              Mở khóa két ngay
            </button>
          )}
        </div>
      )}

      {isArmed && activeChannel && (
        <div
          data-testid="quick-auto-snipe-status"
          className="pt-3.5 border-t border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
        >
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Đang quét thật &amp; tự động chốt COD</span>
              </span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span className="text-slate-700">
                Kênh: <strong className="font-mono text-slate-900">{activeChannel.handle}</strong>
              </span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span className="text-slate-700">
                Nick: <strong className="font-mono text-slate-900">{activeTikTokHandle}</strong>
              </span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span className="text-slate-700">
                Điều kiện:{' '}
                <strong className="font-mono tabular-nums text-rose-600">
                  Giảm thực &gt; {settings.minRealDiscountPct}%
                </strong>
              </span>
            </div>

            {lastSummary && lastSummary.channelId === activeChannel.id && (
              <p className="text-xs text-slate-500 tabular-nums">
                Kết quả quét thật: tự chốt{' '}
                <strong className="text-slate-900">{lastSummary.autoSnipedCount} đơn</strong> vượt &gt;{' '}
                {lastSummary.minRealDiscountPct}%, bỏ qua{' '}
                <strong className="text-slate-900">{lastSummary.skippedCount} sản phẩm</strong> dưới ngưỡng hoặc giá ảo.
                {lastSummary.probeNote ? ` ${lastSummary.probeNote}` : ''}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={busy}
              onClick={onScanArmedChannelNow}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-60 rounded-md whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>Quét lại kênh thật</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setScriptDrawerOpen(true);
                setCopiedScript(false);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap"
            >
              <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Script Cầu Nối Live</span>
            </button>

            <a
              href={activeLiveUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Mở phòng Live thật</span>
            </a>
          </div>
        </div>
      )}

      {/* Slide-over Real-Time Live Basket Bridge + Auto-COD Script Drawer */}
      {scriptDrawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={`Script cầu nối quét giỏ hàng thật kênh ${effectiveScriptTarget.handle}`}
        >
          <div
            className="fixed inset-0 bg-slate-900/35"
            onClick={() => setScriptDrawerOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-2xl bg-white h-full border-l border-slate-200 flex flex-col">
            <div className="h-16 px-6 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-slate-900 truncate flex items-center gap-2">
                  <Radar className="w-4 h-4 text-rose-600 shrink-0" aria-hidden="true" />
                  <span>
                    Script Quét Giỏ Hàng Thật {effectiveScriptTarget.handle} (&gt; {parsedDiscountNum}%)
                  </span>
                </h2>
                <p className="text-xs text-slate-500 font-mono truncate">
                  Nick: {activeTikTokHandle} · Đồng bộ trực tiếp về bảng Săn Live
                </p>
              </div>
              <button
                type="button"
                onClick={() => setScriptDrawerOpen(false)}
                aria-label="Đóng cửa sổ Script Live"
                className="p-2 text-slate-500 hover:text-slate-900 rounded-md"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed">
                Cài đặt file <span className="font-mono font-semibold text-slate-900">.user.js</span> qua Tampermonkey hoặc dán vào Console ngay trên tab phòng livestream thật{' '}
                <span className="font-mono text-slate-900">{effectiveScriptTarget.liveUrl}</span>. Mỗi khi chủ shop ghim sản phẩm mới vào giỏ hàng, script sẽ <strong>đẩy dữ liệu deal thật về bảng Săn Live của bạn theo thời gian thực</strong>, đối chiếu giá thị trường và tự động chọn COD khi mức giảm thực lớn hơn{' '}
                <strong className="font-mono text-rose-600">{parsedDiscountNum}%</strong>.
              </p>

              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
                <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoSubmitOrder}
                    onChange={(e) => setAutoSubmitOrder(e.target.checked)}
                    className="w-4 h-4 accent-rose-600 rounded"
                  />
                  <span>
                    <strong className="font-semibold text-slate-900">
                      Tự động bấm nút Đặt hàng cuối
                    </strong>{' '}
                    (tắt để dừng ở bước đã chọn sẵn COD)
                  </span>
                </label>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyScript()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap"
                  >
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{copiedScript ? 'Đã sao chép' : 'Sao chép Script'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadUserScript}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Tải .user.js</span>
                  </button>
                </div>
              </div>

              <pre
                data-testid="generated-live-script"
                className="bg-slate-950 text-slate-100 text-xs font-mono p-4 rounded-lg overflow-x-auto leading-relaxed"
              >
                <code>{generatedScript}</code>
              </pre>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
