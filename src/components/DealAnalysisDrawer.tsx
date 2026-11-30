import { AlertTriangle, CheckCircle2, Gift, ShieldAlert, X, Zap } from 'lucide-react';
import type { DealAnalysis, LiveDeal, PaymentMethod } from '../types/sniper';
import { formatVnd } from '../utils/dealAnalyzer';
import { ProductThumb } from './ProductThumb';

interface DealAnalysisDrawerProps {
  deal: LiveDeal | null;
  analysis: DealAnalysis | null;
  defaultPaymentMethod: PaymentMethod;
  vaultUnlocked: boolean;
  onClose: () => void;
  onSnipeDeal: (dealId: string) => void;
}

export function DealAnalysisDrawer({
  deal,
  analysis,
  defaultPaymentMethod,
  vaultUnlocked,
  onClose,
  onSnipeDeal,
}: DealAnalysisDrawerProps) {
  if (!deal || !analysis) return null;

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
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={`Phân tích giá thực tế: ${deal.title}`}
    >
      <div className="fixed inset-0 bg-slate-900/35" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-lg bg-white h-full border-l border-slate-200 flex flex-col">
        <div className="h-16 px-6 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <h2 className="text-sm font-semibold text-slate-900">Phân tích giá thực tế &amp; quà tặng</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng bảng phân tích giá"
            className="p-2 text-slate-500 hover:text-slate-900 rounded-md focus-visible:outline-2 focus-visible:outline-rose-600"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          <div className="flex items-start gap-4">
            <ProductThumb src={deal.imageUrl} alt={deal.title} size="lg" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                <span className="font-medium text-slate-700">{deal.shopName}</span>
                <span aria-hidden="true">·</span>
                <span>{deal.category}</span>
                {analysis.isGift && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 font-semibold text-rose-700">
                      <Gift className="w-3.5 h-3.5" aria-hidden="true" />
                      Nhận diện quà tặng
                    </span>
                  </>
                )}
              </div>
              <h3 className="text-base font-semibold text-slate-900 mt-1 leading-snug">
                {deal.title}
              </h3>
              <div className={`mt-2 inline-flex items-center gap-1.5 text-sm font-semibold ${verdictColor}`}>
                <VerdictIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{analysis.verdictLabel}</span>
              </div>
            </div>
          </div>

          <div className="border-t border-b border-slate-200 py-4 grid grid-cols-2 gap-y-4 gap-x-6">
            <div>
              <div className="text-xs text-slate-500">Giá chốt trên Live</div>
              <div className="text-xl font-bold font-mono tabular-nums text-rose-600 mt-0.5">
                {formatVnd(deal.livePrice)}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Giá thị trường thực (30 ngày)</div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                {formatVnd(deal.realMarketPrice)}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Giá gốc shop niêm yết trên Live</div>
              <div className="text-sm font-mono tabular-nums text-slate-600 mt-0.5 flex items-center gap-2">
                <span className="line-through">{formatVnd(deal.listedOriginalPrice)}</span>
                {analysis.isInflatedListPrice && (
                  <span className="text-xs font-semibold text-amber-700">
                    Kê cao +{analysis.priceInflationPct}%
                  </span>
                )}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Phí vận chuyển ước tính</div>
              <div className="text-sm font-mono tabular-nums text-slate-900 mt-0.5">
                {deal.shippingFee === 0 ? '0đ (Freeship)' : formatVnd(deal.shippingFee)}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Mức giảm thực tế</div>
              <div
                className={`text-base font-bold font-mono tabular-nums mt-0.5 ${
                  analysis.realDiscountPct >= 35
                    ? 'text-emerald-700'
                    : analysis.realDiscountPct >= 15
                    ? 'text-amber-700'
                    : 'text-rose-700'
                }`}
              >
                {analysis.realDiscountPct > 0
                  ? `-${analysis.realDiscountPct}%`
                  : `+${Math.abs(analysis.realDiscountPct)}% (Đắt hơn)`}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Chênh lệch tiết kiệm thực</div>
              <div
                className={`text-base font-bold font-mono tabular-nums mt-0.5 ${
                  analysis.realSavingsVnd > 0 ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {analysis.realSavingsVnd >= 0
                  ? `+${formatVnd(analysis.realSavingsVnd)}`
                  : formatVnd(analysis.realSavingsVnd)}
              </div>
            </div>
          </div>

          <div className="space-y-2.5">
            <h4 className="text-xs font-semibold text-slate-900">Kết luận đối chiếu tự động</h4>
            <ul className="space-y-2 text-sm text-slate-700 leading-relaxed">
              {analysis.reasons.map((reason, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="text-slate-400 select-none" aria-hidden="true">
                    —
                  </span>
                  <span>{reason}</span>
                </li>
              ))}
            </ul>
          </div>

          {analysis.giftSignals.length > 0 && (
            <div className="space-y-2 border-t border-slate-200 pt-4">
              <h4 className="text-xs font-semibold text-slate-900">Dấu hiệu nhận biết quà tặng</h4>
              <ul className="space-y-1.5 text-xs text-slate-600">
                {analysis.giftSignals.map((sig, idx) => (
                  <li key={idx}>• {sig}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="space-y-2 border-t border-slate-200 pt-4">
            <h4 className="text-xs font-semibold text-slate-900">Nguồn dữ liệu đối chiếu giá</h4>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
              {deal.marketSources.map((src, idx) => (
                <span key={src} className="inline-flex items-center gap-2">
                  {idx > 0 && (
                    <span className="text-slate-300" aria-hidden="true">
                      ·
                    </span>
                  )}
                  <span className="font-mono tabular-nums">{src}</span>
                </span>
              ))}
            </div>
          </div>
        </div>

        <div className="p-5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-slate-600">
            <div>
              Thanh toán:{' '}
              <span className="font-semibold text-slate-900">
                {defaultPaymentMethod === 'COD' ? 'COD khi nhận hàng' : defaultPaymentMethod}
              </span>
            </div>
            <div className="font-mono tabular-nums text-slate-500">
              Còn {deal.stockRemaining}/{deal.stockTotal} suất
            </div>
          </div>

          <button
            type="button"
            disabled={deal.sniped || deal.stockRemaining <= 0 || !vaultUnlocked}
            onClick={() => {
              onSnipeDeal(deal.id);
              onClose();
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 disabled:bg-slate-300 disabled:text-slate-500 rounded-lg transition-colors whitespace-nowrap"
          >
            <Zap className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {deal.sniped
                ? 'Đã chốt đơn'
                : !vaultUnlocked
                ? 'Mở khóa két để chốt'
                : deal.stockRemaining <= 0
                ? 'Đã hết suất'
                : defaultPaymentMethod === 'COD'
                ? 'Chốt COD ngay'
                : 'Đặt nhanh ngay'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
