import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Gift,
  Pause,
  Play,
  X,
} from 'lucide-react';
import type { FreeformSnipeConfig, FreeformSnipeMode } from '../types/sniper';
import { formatVnd } from '../utils/dealAnalyzer';
import {
  generateUniversalFreeformScript,
  PRICE_CEILING_PRESETS,
} from '../utils/freeformSnipe';
import type { BridgeSessionInfo } from './QuickLiveAutoSnipePanel';

interface FreeformGiftSnipePanelProps {
  config: FreeformSnipeConfig;
  sessionSnipedCount: number;
  activeTikTokHandle: string;
  vaultUnlocked: boolean;
  bridgeSession: BridgeSessionInfo | null;
  onUpdateConfig: (patch: Partial<FreeformSnipeConfig>) => void;
  onResetSessionCounter: () => void;
  onGoToVault: () => void;
  onNotify: (title: string, message: string, kind: 'deal' | 'order' | 'warning' | 'security') => void;
}

export function FreeformGiftSnipePanel({
  config,
  sessionSnipedCount,
  activeTikTokHandle,
  vaultUnlocked,
  bridgeSession,
  onUpdateConfig,
  onResetSessionCounter,
  onGoToVault,
  onNotify,
}: FreeformGiftSnipePanelProps) {
  const [priceDraft, setPriceDraft] = useState(String(config.maxPriceVnd));
  const [scriptDrawerOpen, setScriptDrawerOpen] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);
  const [validationError, setValidationError] = useState('');

  const handleSelectPreset = (price: number) => {
    setPriceDraft(String(price));
    setValidationError('');
    onUpdateConfig({ maxPriceVnd: price });
  };

  const handlePriceInputChange = (raw: string) => {
    setPriceDraft(raw);
    setValidationError('');
    const cleaned = raw.replace(/[^0-9]/g, '');
    if (!cleaned) return;
    const parsed = Number(cleaned);
    if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 50_000_000) {
      onUpdateConfig({ maxPriceVnd: Math.round(parsed) });
    }
  };

  const handleToggleEnabled = () => {
    setValidationError('');
    if (!config.enabled && !vaultUnlocked) {
      setValidationError('Vui lòng mở khóa Két Tài Khoản bằng mã PIN trước khi bật chốt tự động.');
      return;
    }

    const parsed = Number(priceDraft.replace(/[^0-9]/g, ''));
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 50_000_000) {
      setValidationError('Mức trần giá không hợp lệ (nhập từ 0đ đến 50.000.000đ).');
      return;
    }

    const nextEnabled = !config.enabled;
    onUpdateConfig({
      enabled: nextEnabled,
      maxPriceVnd: Math.round(parsed),
    });

    onNotify(
      nextEnabled
        ? `Đã bật chốt tự do ≤ ${formatVnd(Math.round(parsed))}`
        : 'Đã tạm dừng chốt quà & deal tri ân tự do',
      nextEnabled
        ? `Chế độ ${config.mode === 'freeform_any' ? 'Deal tự do (mọi SP)' : 'Quà & Deal tri ân'} · Ưu tiên COD · Đồng bộ tự động sang tab TikTok đang mở.`
        : 'Bạn có thể điều chỉnh lại trần giá bất kỳ lúc nào.',
      nextEnabled ? 'order' : 'warning'
    );
  };

  const handleModeChange = (mode: FreeformSnipeMode) => {
    onUpdateConfig({ mode });
  };

  const generatedScript = useMemo(() => {
    if (!scriptDrawerOpen) return '';
    return generateUniversalFreeformScript({
      config,
      tiktokAccountHandle: activeTikTokHandle.startsWith('@')
        ? activeTikTokHandle
        : '@hoangnam.deals',
      configUrl: bridgeSession?.configUrl,
      ingestUrl: bridgeSession?.ingestUrl,
      bridgeToken: bridgeSession?.bridgeToken,
    });
  }, [scriptDrawerOpen, config, activeTikTokHandle, bridgeSession]);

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

  const handleDownloadScript = () => {
    if (!generatedScript) return;
    const blob = new Blob([generatedScript], { type: 'application/javascript;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chotnhanh-tri-an-tu-do-${config.maxPriceVnd}d.user.js`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <section
      aria-label="Chốt quà tri ân và deal tri ân tự do theo trần giá"
      className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Gift className="w-4 h-4 text-rose-600 shrink-0" aria-hidden="true" />
            <h2 className="text-sm sm:text-base font-semibold text-slate-900">
              Chốt Quà Tri Ân &amp; Deal Tri Ân Tự Do theo Trần Giá
            </h2>
          </div>
          <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
            Không cần nhập trước tên shop hay sản phẩm. Khi mở TikTok Live, chỉ cần chọn mức trần giá bên dưới và bấm bật — phần mềm tự động chốt COD mọi quà tri ân hoặc deal ≤ trần giá.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setScriptDrawerOpen(true);
              setCopiedScript(false);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap"
          >
            <Code2 className="w-3.5 h-3.5 text-rose-600 shrink-0" aria-hidden="true" />
            <span>Script Săn Tự Do</span>
          </button>

          <a
            href="https://www.tiktok.com/live"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md whitespace-nowrap"
          >
            <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Mở TikTok Live</span>
          </a>
        </div>
      </div>

      {/* Price Ceiling Presets + Custom Input + Scope Mode + ON/OFF */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
        <div className="lg:col-span-5 space-y-1.5">
          <span className="block text-xs font-medium text-slate-700">
            Chọn nhanh mức trần giá tối đa
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {PRICE_CEILING_PRESETS.map((preset) => {
              const active = config.maxPriceVnd === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => handleSelectPreset(preset)}
                  className={`px-2.5 py-1.5 text-xs font-mono tabular-nums font-semibold rounded-md border transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  ≤ {formatVnd(preset)}
                </button>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-2">
          <label
            htmlFor="freeform-max-price"
            className="block text-xs font-medium text-slate-700 mb-1"
          >
            Trần giá tùy chọn (đ)
          </label>
          <input
            id="freeform-max-price"
            type="number"
            min={0}
            max={50000000}
            step={1000}
            value={priceDraft}
            onChange={(e) => handlePriceInputChange(e.target.value)}
            className="w-full px-3 py-2 text-sm font-mono tabular-nums font-semibold border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
          />
        </div>

        <div className="lg:col-span-2">
          <label
            htmlFor="freeform-max-orders"
            className="block text-xs font-medium text-slate-700 mb-1"
          >
            Tối đa đơn/phiên
          </label>
          <input
            id="freeform-max-orders"
            type="number"
            min={1}
            max={20}
            step={1}
            value={config.maxOrdersPerSession}
            onChange={(e) => {
              const n = Number(e.target.value);
              if (Number.isFinite(n) && n >= 1 && n <= 20) {
                onUpdateConfig({ maxOrdersPerSession: Math.round(n) });
              }
            }}
            className="w-full px-3 py-2 text-sm font-mono tabular-nums font-semibold border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
          />
        </div>

        <div className="lg:col-span-3">
          <button
            type="button"
            data-testid="toggle-freeform-snipe-btn"
            onClick={handleToggleEnabled}
            className={`w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              config.enabled
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                : 'bg-rose-600 hover:bg-rose-700 text-white'
            }`}
          >
            {config.enabled ? (
              <>
                <Pause className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Đang chốt ≤ {formatVnd(config.maxPriceVnd)} (Dừng)</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Bật chốt tự do ≤ {formatVnd(config.maxPriceVnd)}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Mode Selection + COD Preference */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div
          role="group"
          aria-label="Chế độ lọc quà và deal tri ân"
          className="inline-flex flex-wrap items-center gap-1.5"
        >
          <button
            type="button"
            onClick={() => handleModeChange('tri_an_only')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
              config.mode === 'tri_an_only'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            Quà &amp; Deal Tri Ân (nhận diện tự động)
          </button>
          <button
            type="button"
            onClick={() => handleModeChange('freeform_any')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
              config.mode === 'freeform_any'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            Deal Tri Ân Tự Do (mọi sản phẩm ≤ trần giá)
          </button>
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={config.preferCod}
            onChange={(e) => onUpdateConfig({ preferCod: e.target.checked })}
            className="w-4 h-4 accent-rose-600 rounded"
          />
          <span>Ưu tiên thanh toán khi nhận hàng (COD)</span>
        </label>
      </div>

      {validationError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 text-xs text-rose-600 font-medium"
        >
          <span>{validationError}</span>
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

      {config.enabled && (
        <div
          data-testid="freeform-snipe-active-bar"
          className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs"
        >
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-slate-700">
            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Đang sẵn sàng tự chốt theo trần giá</span>
            </span>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <span>
              Trần giá:{' '}
              <strong className="font-mono tabular-nums text-rose-600">
                ≤ {formatVnd(config.maxPriceVnd)}
              </strong>
            </span>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <span>
              Chế độ:{' '}
              <strong className="text-slate-900">
                {config.mode === 'freeform_any' ? 'Deal tự do (mọi SP)' : 'Quà & Deal tri ân'}
              </strong>
            </span>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              Đã chốt phiên này:{' '}
              <strong className="text-slate-900">
                {sessionSnipedCount}/{config.maxOrdersPerSession}
              </strong>
            </span>
          </div>

          {sessionSnipedCount > 0 && (
            <button
              type="button"
              onClick={onResetSessionCounter}
              className="text-xs font-medium text-slate-600 hover:text-slate-900 underline whitespace-nowrap"
            >
              Đặt lại bộ đếm phiên
            </button>
          )}
        </div>
      )}

      {/* Slide-over Universal TikTok Freeform Auto-Snipe Script Drawer */}
      {scriptDrawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Script săn quà tri ân và deal tự do trên mọi phòng TikTok Live"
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
                  <Gift className="w-4 h-4 text-rose-600 shrink-0" aria-hidden="true" />
                  <span>
                    Script Săn Quà &amp; Deal Tri Ân Tự Do (≤ {formatVnd(config.maxPriceVnd)})
                  </span>
                </h2>
                <p className="text-xs text-slate-500 font-mono truncate">
                  Cài 1 lần cho mọi tab TikTok · Tự đồng bộ trần giá khi bạn đổi trên app
                </p>
              </div>
              <button
                type="button"
                onClick={() => setScriptDrawerOpen(false)}
                aria-label="Đóng cửa sổ Script Săn Tự Do"
                className="p-2 text-slate-500 hover:text-slate-900 rounded-md"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed">
                Cài đặt <strong>1 lần duy nhất</strong> qua Tampermonkey. Từ đó, mỗi khi mở bất kỳ phòng TikTok Live hoặc TikTok Shop nào, bạn chỉ cần mở ứng dụng này, chọn mức trần giá (1k, 9k, 19k, 49k...) và bấm bật — script tự nhận cấu hình mới theo thời gian thực và tự động chốt COD ngay khi xuất hiện deal ≤{' '}
                <strong className="font-mono text-rose-600">
                  {formatVnd(config.maxPriceVnd)}
                </strong>
                .
              </p>

              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
                <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.autoSubmitOrder}
                    onChange={(e) => onUpdateConfig({ autoSubmitOrder: e.target.checked })}
                    className="w-4 h-4 accent-rose-600 rounded"
                  />
                  <span>
                    <strong className="font-semibold text-slate-900">
                      Tự động bấm Đặt hàng cuối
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
                    onClick={handleDownloadScript}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Tải .user.js</span>
                  </button>
                </div>
              </div>

              <pre
                data-testid="generated-freeform-script"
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
