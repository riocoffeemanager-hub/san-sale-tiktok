import { X } from 'lucide-react';
import type { NotificationItem } from '../types/sniper';
import { formatTimeShort } from '../utils/dealAnalyzer';

interface ToastStackProps {
  toasts: NotificationItem[];
  onDismiss: (id: string) => void;
  onQuickSnipeFromToast?: (dealId: string) => void;
}

export function ToastStack({
  toasts,
  onDismiss,
  onQuickSnipeFromToast,
}: ToastStackProps) {
  if (toasts.length === 0) return null;

  const kindLabel: Record<NotificationItem['kind'], { text: string; tone: string }> = {
    deal: { text: 'Quà mới phát hiện', tone: 'text-rose-700' },
    order: { text: 'Đã chốt đơn COD', tone: 'text-emerald-700' },
    warning: { text: 'Cảnh báo giá ảo', tone: 'text-amber-700' },
    security: { text: 'Bảo mật tài khoản', tone: 'text-slate-700' },
  };

  return (
    <div
      aria-live="polite"
      aria-label="Thông báo thời gian thực"
      className="fixed top-20 right-4 z-40 w-[340px] max-w-[calc(100vw-2rem)] space-y-2.5 pointer-events-none"
    >
      {toasts.slice(0, 3).map((toast) => {
        const meta = kindLabel[toast.kind];
        return (
          <div
            key={toast.id}
            role="status"
            className="pointer-events-auto bg-white border border-slate-200 rounded-lg shadow-lg p-3.5 transition-all"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs">
                  <span className={`font-semibold ${meta.tone}`}>{meta.text}</span>
                  <span className="text-slate-300" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono tabular-nums text-slate-400">
                    {formatTimeShort(toast.createdAt)}
                  </span>
                </div>
                <p className="text-sm font-semibold text-slate-900 mt-0.5 leading-snug">
                  {toast.title}
                </p>
                <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                  {toast.message}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onDismiss(toast.id)}
                aria-label={`Đóng thông báo ${toast.title}`}
                className="p-1 text-slate-400 hover:text-slate-700 rounded focus-visible:outline-2 focus-visible:outline-rose-600 shrink-0"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {toast.kind === 'deal' && toast.dealId && onQuickSnipeFromToast && (
              <div className="mt-2.5 flex items-center justify-end">
                <button
                  type="button"
                  onClick={() => {
                    onQuickSnipeFromToast(toast.dealId!);
                    onDismiss(toast.id);
                  }}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-md transition-colors whitespace-nowrap"
                >
                  Chốt COD ngay
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
