import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Gift,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import type { RealCheckoutTarget, SniperSettings } from '../types/sniper';
import { analyzeDeal, formatVnd } from '../utils/dealAnalyzer';
import {
  computeSecondsUntilDrop,
  generateTikTokCheckoutScript,
  parseTikTokShopUrl,
  validateWebhookUrl,
} from '../utils/tiktokShopLink';

interface RealCheckoutViewProps {
  targets: RealCheckoutTarget[];
  activeTikTokHandle: string;
  settings: SniperSettings;
  onAddTarget: (target: RealCheckoutTarget) => void;
  onDeleteTarget: (id: string) => void;
  onMarkLaunched: (id: string) => void;
  onMarkCompleted: (target: RealCheckoutTarget) => void;
  onNotify: (title: string, message: string, kind: 'deal' | 'order' | 'warning' | 'security') => void;
}

function formatHms(totalSec: number | null): string {
  if (totalSec === null) return 'Chưa đặt giờ';
  const clamped = Math.max(0, totalSec);
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function RealCheckoutView({
  targets,
  activeTikTokHandle,
  settings,
  onAddTarget,
  onDeleteTarget,
  onMarkLaunched,
  onMarkCompleted,
  onNotify,
}: RealCheckoutViewProps) {
  const [rawUrl, setRawUrl] = useState('');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Mỹ phẩm');
  const [skuKeyword, setSkuKeyword] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [maxPriceInput, setMaxPriceInput] = useState('1000');
  const [listedOriginalInput, setListedOriginalInput] = useState('420000');
  const [marketPriceInput, setMarketPriceInput] = useState('285000');
  const [dropTime, setDropTime] = useState('20:00:00');
  const [buyerNote, setBuyerNote] = useState('Giao giờ hành chính, gọi trước khi giao');

  const [checkingUrl, setCheckingUrl] = useState(false);
  const [parsedPreview, setParsedPreview] = useState<{
    kind: 'product' | 'live' | 'shortlink';
    productId?: string;
    shopHandle?: string;
    canonicalUrl: string;
  } | null>(null);
  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');

  // Script drawer state
  const [scriptTarget, setScriptTarget] = useState<RealCheckoutTarget | null>(null);
  const [autoSubmitOrder, setAutoSubmitOrder] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);

  // Webhook trigger state
  const [webhookUrl, setWebhookUrl] = useState('');
  const [webhookStatus, setWebhookStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [webhookBusy, setWebhookBusy] = useState(false);

  // Live 1s clock for countdown timers
  const [nowTs, setNowTs] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNowTs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const livePreviewAnalysis = useMemo(() => {
    const maxPrice = Number(maxPriceInput);
    const listed = Number(listedOriginalInput);
    const market = Number(marketPriceInput);
    if (!Number.isFinite(maxPrice) || !Number.isFinite(market) || market <= 0) {
      return null;
    }
    return analyzeDeal({
      title: title.trim() || 'Sản phẩm khai báo TikTok Shop',
      livePrice: Math.max(0, maxPrice),
      listedOriginalPrice: Math.max(maxPrice, listed || market),
      realMarketPrice: market,
      shippingFee: 0,
    });
  }, [title, maxPriceInput, listedOriginalInput, marketPriceInput]);

  const generatedScript = useMemo(() => {
    if (!scriptTarget) return '';
    return generateTikTokCheckoutScript(scriptTarget, {
      preferCod: settings.defaultPaymentMethod === 'COD' || settings.preferCodForGifts,
      autoSubmitOrder,
      tiktokAccountHandle: activeTikTokHandle,
    });
  }, [scriptTarget, settings.defaultPaymentMethod, settings.preferCodForGifts, autoSubmitOrder, activeTikTokHandle]);

  const handleCheckUrl = async () => {
    setFormError('');
    setFormSuccess('');
    const local = parseTikTokShopUrl(rawUrl);
    if (!local.valid || local.kind === 'unknown') {
      setParsedPreview(null);
      setFormError(local.error || 'Đường dẫn TikTok Shop không hợp lệ.');
      return;
    }

    setCheckingUrl(true);
    try {
      const resp = await fetch('/api/tiktok/parse-product', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: rawUrl }),
      });
      const data = (await resp.json()) as {
        valid: boolean;
        kind?: 'product' | 'live' | 'shortlink';
        productId?: string | null;
        shopHandle?: string | null;
        canonicalUrl?: string;
        error?: string;
      };
      if (!resp.ok || !data.valid || !data.canonicalUrl || !data.kind) {
        setParsedPreview(null);
        setFormError(data.error || 'Không thể kiểm tra đường dẫn TikTok Shop.');
        return;
      }
      setParsedPreview({
        kind: data.kind,
        productId: data.productId ?? undefined,
        shopHandle: data.shopHandle ?? undefined,
        canonicalUrl: data.canonicalUrl,
      });
    } catch {
      setParsedPreview({
        kind: local.kind,
        productId: local.productId,
        shopHandle: local.shopHandle,
        canonicalUrl: local.canonicalUrl,
      });
    } finally {
      setCheckingUrl(false);
    }
  };

  const handleCreateTarget = (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    setFormSuccess('');

    const parsed = parseTikTokShopUrl(rawUrl);
    if (!parsed.valid || parsed.kind === 'unknown') {
      setFormError(parsed.error || 'Vui lòng nhập link TikTok Shop hợp lệ.');
      return;
    }

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setFormError('Vui lòng nhập tên sản phẩm hoặc quà tặng cần chốt.');
      return;
    }

    const maxPrice = Number(maxPriceInput);
    const marketPrice = Number(marketPriceInput);
    const listedPrice = Number(listedOriginalInput || marketPriceInput);
    const qty = Math.max(1, Math.min(5, Number(quantity) || 1));

    if (!Number.isFinite(maxPrice) || maxPrice < 0) {
      setFormError('Giá trần chốt đơn không hợp lệ.');
      return;
    }
    if (!Number.isFinite(marketPrice) || marketPrice <= 0) {
      setFormError('Giá thị trường thực tế phải lớn hơn 0.');
      return;
    }

    const newTarget: RealCheckoutTarget = {
      id: `real-${Date.now()}`,
      title: cleanTitle,
      rawUrl: rawUrl.trim(),
      canonicalUrl: parsed.canonicalUrl,
      urlKind: parsed.kind,
      productId: parsed.productId,
      shopHandle: parsed.shopHandle,
      category,
      skuKeyword: skuKeyword.trim(),
      quantity: qty,
      maxPriceVnd: Math.round(maxPrice),
      listedOriginalPrice: Math.max(Math.round(maxPrice), Math.round(listedPrice)),
      realMarketPrice: Math.round(marketPrice),
      dropTime: dropTime.trim() || '20:00:00',
      buyerNote: buyerNote.trim(),
      status: 'armed',
      createdAt: new Date().toISOString(),
    };

    onAddTarget(newTarget);
    setRawUrl('');
    setTitle('');
    setSkuKeyword('');
    setParsedPreview(null);
    setFormSuccess(`Đã khai báo mục tiêu chốt thật "${cleanTitle}". Bạn có thể mở trực tiếp TikTok Shop hoặc lấy Script COD ngay bên dưới.`);
  };

  const handleCopyScript = async () => {
    if (!generatedScript) return;
    try {
      await navigator.clipboard.writeText(generatedScript);
      setCopiedScript(true);
      setTimeout(() => setCopiedScript(false), 2000);
    } catch {
      onNotify('Sao chép thủ công', 'Trình duyệt hạn chế clipboard, hãy chọn và sao chép trực tiếp đoạn mã.', 'warning');
    }
  };

  const handleDownloadUserScript = () => {
    if (!scriptTarget || !generatedScript) return;
    const blob = new Blob([generatedScript], { type: 'application/javascript;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chotnhanh-cod-${scriptTarget.productId || scriptTarget.id}.user.js`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDispatchWebhook = async (target: RealCheckoutTarget) => {
    setWebhookStatus(null);
    const check = validateWebhookUrl(webhookUrl);
    if (!check.valid) {
      setWebhookStatus({ ok: false, text: check.error || 'Webhook không hợp lệ.' });
      return;
    }

    setWebhookBusy(true);
    try {
      const resp = await fetch('/api/tiktok/dispatch-webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          webhookUrl: check.url,
          title: target.title,
          canonicalUrl: target.canonicalUrl,
          productId: target.productId ?? null,
          skuKeyword: target.skuKeyword,
          quantity: target.quantity,
          maxPriceVnd: target.maxPriceVnd,
          tiktokAccountHandle: activeTikTokHandle,
        }),
      });
      const data = (await resp.json()) as { ok?: boolean; message?: string; error?: string };
      setWebhookStatus({
        ok: Boolean(resp.ok && data.ok),
        text: data.message || data.error || 'Không gửi được Webhook.',
      });
    } catch {
      setWebhookStatus({ ok: false, text: 'Lỗi kết nối khi gửi tín hiệu Webhook.' });
    } finally {
      setWebhookBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Declaration Form + Live Deal Check */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleCreateTarget}
          className="xl:col-span-7 bg-white border border-slate-200 rounded-lg p-5 sm:p-6 space-y-4"
        >
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Khai báo deal &amp; quà tặng thật trên TikTok Shop
            </h2>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              Dán link sản phẩm hoặc link livestream TikTok Shop thật, thiết lập giá trần và phân loại muốn chốt. Hệ thống sẽ tạo liên kết mở chốt trực tiếp, đồng hồ đếm ngược đến giờ tung quà và Script trợ lý tự chọn COD chạy ngay trên tab TikTok đã đăng nhập của bạn.
            </p>
          </div>

          <div className="space-y-3.5">
            <div>
              <label htmlFor="real-shop-url" className="block text-xs font-medium text-slate-700 mb-1">
                Link sản phẩm / phòng Live TikTok Shop hoặc mã ID sản phẩm
              </label>
              <div className="flex gap-2">
                <input
                  id="real-shop-url"
                  type="text"
                  value={rawUrl}
                  onChange={(e) => {
                    setRawUrl(e.target.value);
                    setParsedPreview(null);
                  }}
                  placeholder="https://shop.tiktok.com/view/product/1729482910482910482"
                  className="flex-1 min-w-0 px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                />
                <button
                  type="button"
                  onClick={() => void handleCheckUrl()}
                  disabled={checkingUrl}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-md whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checkingUrl ? 'animate-spin' : ''}`} aria-hidden="true" />
                  <span>{checkingUrl ? 'Đang kiểm tra...' : 'Kiểm tra link'}</span>
                </button>
              </div>
              {parsedPreview && (
                <p className="text-xs text-emerald-700 font-medium mt-1.5 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    Link hợp lệ ({parsedPreview.kind === 'product' ? `ID sản phẩm ${parsedPreview.productId}` : parsedPreview.kind === 'live' ? `Phòng live ${parsedPreview.shopHandle}` : 'Link rút gọn TikTok'})
                  </span>
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className="sm:col-span-2">
                <label htmlFor="real-deal-title" className="block text-xs font-medium text-slate-700 mb-1">
                  Tên sản phẩm / Quà tặng
                </label>
                <input
                  id="real-deal-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="VD: Quà tặng Serum B5 30ml Chính Hãng Deal 1k"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                />
              </div>
              <div>
                <label htmlFor="real-deal-category" className="block text-xs font-medium text-slate-700 mb-1">
                  Ngành hàng
                </label>
                <select
                  id="real-deal-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:border-slate-900"
                >
                  <option value="Mỹ phẩm">Mỹ phẩm</option>
                  <option value="Công nghệ">Công nghệ</option>
                  <option value="Gia dụng">Gia dụng</option>
                  <option value="Đời sống">Đời sống</option>
                  <option value="Thời trang">Thời trang</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label htmlFor="real-deal-sku" className="block text-xs font-medium text-slate-700 mb-1">
                  Phân loại / SKU ưu tiên
                </label>
                <input
                  id="real-deal-sku"
                  type="text"
                  value={skuKeyword}
                  onChange={(e) => setSkuKeyword(e.target.value)}
                  placeholder="VD: Bản 30ml hoặc Màu Trắng"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                />
              </div>
              <div>
                <label htmlFor="real-deal-qty" className="block text-xs font-medium text-slate-700 mb-1">
                  Số lượng chốt
                </label>
                <input
                  id="real-deal-qty"
                  type="number"
                  min={1}
                  max={5}
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                />
              </div>
              <div>
                <label htmlFor="real-deal-droptime" className="block text-xs font-medium text-slate-700 mb-1">
                  Giờ tung quà (HH:MM:SS)
                </label>
                <input
                  id="real-deal-droptime"
                  type="text"
                  value={dropTime}
                  onChange={(e) => setDropTime(e.target.value)}
                  placeholder="20:00:00"
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label htmlFor="real-deal-maxprice" className="block text-xs font-medium text-slate-700 mb-1">
                  Giá trần muốn chốt (VNĐ)
                </label>
                <input
                  id="real-deal-maxprice"
                  type="number"
                  min={0}
                  value={maxPriceInput}
                  onChange={(e) => setMaxPriceInput(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                />
              </div>
              <div>
                <label htmlFor="real-deal-marketprice" className="block text-xs font-medium text-slate-700 mb-1">
                  Giá thị trường thực (VNĐ)
                </label>
                <input
                  id="real-deal-marketprice"
                  type="number"
                  min={0}
                  value={marketPriceInput}
                  onChange={(e) => setMarketPriceInput(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                />
              </div>
              <div>
                <label htmlFor="real-deal-listedprice" className="block text-xs font-medium text-slate-700 mb-1">
                  Giá gốc shop niêm yết (VNĐ)
                </label>
                <input
                  id="real-deal-listedprice"
                  type="number"
                  min={0}
                  value={listedOriginalInput}
                  onChange={(e) => setListedOriginalInput(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                />
              </div>
            </div>

            <div>
              <label htmlFor="real-deal-note" className="block text-xs font-medium text-slate-700 mb-1">
                Ghi chú giao hàng COD
              </label>
              <input
                id="real-deal-note"
                type="text"
                value={buyerNote}
                onChange={(e) => setBuyerNote(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
              />
            </div>
          </div>

          {livePreviewAnalysis && (
            <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-600">
                Đánh giá trước khi săn:{' '}
                <strong
                  className={
                    livePreviewAnalysis.verdict === 'real_deal'
                      ? 'text-emerald-700'
                      : livePreviewAnalysis.verdict === 'fair'
                      ? 'text-amber-700'
                      : 'text-rose-700'
                  }
                >
                  {livePreviewAnalysis.verdictLabel}
                </strong>
              </span>
              <span className="font-mono tabular-nums text-slate-700">
                Tiết kiệm dự kiến: {formatVnd(Math.max(0, livePreviewAnalysis.realSavingsVnd))} (-
                {Math.max(0, livePreviewAnalysis.realDiscountPct)}%)
              </span>
            </div>
          )}

          {formError && (
            <p role="alert" className="text-xs font-medium text-rose-600">
              {formError}
            </p>
          )}
          {formSuccess && (
            <p role="status" className="text-xs font-medium text-emerald-700">
              {formSuccess}
            </p>
          )}

          <div className="pt-1 flex flex-wrap items-center justify-between gap-3">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Lưu mục tiêu chốt thật</span>
            </button>

            <span className="text-xs text-slate-500">
              Nick áp dụng: <span className="font-mono font-semibold text-slate-800">{activeTikTokHandle}</span> · COD mặc định
            </span>
          </div>
        </form>

        {/* Right column: How real checkout works + Optional HTTPS Webhook */}
        <aside className="xl:col-span-5 space-y-5">
          <div className="bg-white border border-slate-200 rounded-lg p-5 sm:p-6 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Cách dùng để chốt đơn thật trên TikTok Shop
            </h3>
            <ol className="space-y-2.5 text-xs text-slate-600 leading-relaxed list-decimal pl-4">
              <li>
                <strong className="text-slate-900">Khai báo đúng link sản phẩm / phòng live</strong> và mức giá trần bạn chấp nhận chốt (ví dụ 1.000đ cho quà tri ân).
              </li>
              <li>
                Bấm <strong className="text-slate-900">Lấy Script COD</strong> để tải file <span className="font-mono">.user.js</span> (cài qua Tampermonkey) hoặc dán trực tiếp vào Console trên tab TikTok Shop bạn đã đăng nhập sẵn.
              </li>
              <li>
                Trước giờ tung quà 10 giây, bấm <strong className="text-slate-900">Mở TikTok Shop</strong>. Trợ lý chạy ngay trong tab thật của bạn sẽ đối chiếu giá trần, chọn phân loại và ưu tiên <strong className="text-slate-900">Thanh toán khi nhận hàng (COD)</strong> mà không gửi mật khẩu hay cookie ra máy chủ ngoài.
              </li>
            </ol>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-5 sm:p-6 space-y-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Webhook tự động cá nhân (Tùy chọn)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                Kết nối tới bot Telegram / Discord / n8n cá nhân qua HTTPS để nhận lệnh chốt ngay khi tới giờ tung quà. Không gửi mã phiên hay thông tin nhạy cảm qua Webhook.
              </p>
            </div>

            <div>
              <label htmlFor="real-webhook-url" className="block text-xs font-medium text-slate-700 mb-1">
                URL Webhook HTTPS
              </label>
              <input
                id="real-webhook-url"
                type="url"
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                placeholder="https://hooks.example.com/your-endpoint"
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
              />
            </div>

            {webhookStatus && (
              <p
                role="status"
                className={`text-xs font-medium ${
                  webhookStatus.ok ? 'text-emerald-700' : 'text-rose-600'
                }`}
              >
                {webhookStatus.text}
              </p>
            )}
          </div>
        </aside>
      </div>

      {/* Declared Real Targets Queue */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Danh sách deal &amp; quà tặng thật đã khai báo ({targets.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Bấm Mở TikTok Shop để đi thẳng tới trang sản phẩm thật, hoặc Lấy Script COD để tự chọn phân loại và thanh toán khi nhận hàng.
            </p>
          </div>
        </div>

        <div className="divide-y divide-slate-200" data-testid="real-targets-list">
          {targets.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-medium text-slate-900">
                Chưa có mục tiêu TikTok Shop nào được khai báo
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Dán link sản phẩm hoặc phòng livestream TikTok Shop ở biểu mẫu phía trên để bắt đầu.
              </p>
            </div>
          ) : (
            targets.map((target) => {
              const analysis = analyzeDeal({
                title: target.title,
                livePrice: target.maxPriceVnd,
                listedOriginalPrice: target.listedOriginalPrice,
                realMarketPrice: target.realMarketPrice,
                shippingFee: 0,
              });
              const secLeft = computeSecondsUntilDrop(target.dropTime, new Date(nowTs));
              const verdictColor =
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

              return (
                <article
                  key={target.id}
                  className="p-4 sm:p-5 hover:bg-slate-50/70 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                      <span className="font-mono text-slate-700">
                        {target.productId
                          ? `ID ${target.productId}`
                          : target.shopHandle || 'TikTok Shop'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{target.category}</span>
                      {target.skuKeyword && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>SKU: {target.skuKeyword}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">SL: {target.quantity}</span>
                      {analysis.isGift && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 font-semibold text-rose-700">
                            <Gift className="w-3.5 h-3.5" aria-hidden="true" />
                            Quà tặng
                          </span>
                        </>
                      )}
                    </div>

                    <h3 className="text-sm sm:text-base font-semibold text-slate-900 leading-snug">
                      {target.title}
                    </h3>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                      <span className={`inline-flex items-center gap-1 font-semibold ${verdictColor}`}>
                        <VerdictIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>{analysis.shortVerdictLabel}</span>
                      </span>
                      <span className="text-slate-300" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-mono tabular-nums text-slate-700">
                        Giá trần: <strong className="text-rose-600">{formatVnd(target.maxPriceVnd)}</strong> / Thực tế{' '}
                        {formatVnd(target.realMarketPrice)}
                      </span>
                      <span className="text-slate-300" aria-hidden="true">
                        ·
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums text-slate-700">
                        <Clock className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                        <span>
                          Giờ tung {target.dropTime} (còn {formatHms(secLeft)})
                        </span>
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setScriptTarget(target);
                        setCopiedScript(false);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                    >
                      <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Lấy Script COD</span>
                    </button>

                    {webhookUrl.trim() && (
                      <button
                        type="button"
                        disabled={webhookBusy}
                        onClick={() => void handleDispatchWebhook(target)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                      >
                        <Send className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Gửi Webhook</span>
                      </button>
                    )}

                    <a
                      href={target.canonicalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => onMarkLaunched(target.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg whitespace-nowrap"
                    >
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Mở TikTok Shop</span>
                    </a>

                    <button
                      type="button"
                      disabled={target.status === 'completed'}
                      onClick={() => onMarkCompleted(target)}
                      className={`inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold rounded-lg border whitespace-nowrap ${
                        target.status === 'completed'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{target.status === 'completed' ? 'Đã ghi đơn' : 'Đánh dấu đã chốt'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeleteTarget(target.id)}
                      aria-label={`Xóa mục tiêu ${target.title}`}
                      className="p-2 text-slate-400 hover:text-rose-700 rounded-lg border border-transparent hover:border-slate-200"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </section>

      {/* Slide-over Helper Script Drawer */}
      {scriptTarget && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={`Trợ lý Script COD cho ${scriptTarget.title}`}
        >
          <div
            className="fixed inset-0 bg-slate-900/35"
            onClick={() => setScriptTarget(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-2xl bg-white h-full border-l border-slate-200 flex flex-col">
            <div className="h-16 px-6 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-slate-900 truncate">
                  Script Trợ Lý Chốt COD — {scriptTarget.title}
                </h2>
                <p className="text-xs text-slate-500 font-mono truncate">
                  {scriptTarget.canonicalUrl}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setScriptTarget(null)}
                aria-label="Đóng cửa sổ Script COD"
                className="p-2 text-slate-500 hover:text-slate-900 rounded-md"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-4">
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
                    (tắt để dừng kiểm tra sau khi tự chọn COD)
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
                    <span>Tải .user.js (Tampermonkey)</span>
                  </button>
                </div>
              </div>

              <pre
                data-testid="generated-cod-script"
                className="bg-slate-950 text-slate-100 text-xs font-mono p-4 rounded-lg overflow-x-auto leading-relaxed"
              >
                <code>{generatedScript}</code>
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
