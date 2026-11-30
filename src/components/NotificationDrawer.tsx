import { Trash2, X } from 'lucide-react';
import type { NotificationItem } from '../types/sniper';
import { formatTimeShort } from '../utils/dealAnalyzer';

interface NotificationDrawerProps {
  open: boolean;
  notifications: NotificationItem[];
  onClose: () => void;
  onClearAll: () => void;
}

export function NotificationDrawer({
  open,
  notifications,
  onClose,
  onClearAll,
}: NotificationDrawerProps) {
  if (!open) return null;

  const kindText: Record<NotificationItem['kind'], { label: string; color: string }> = {
    deal: { label: 'Phát hiện Deal', color: 'text-rose-700' },
    order: { label: 'Chốt đơn', color: 'text-emerald-700' },
    warning: { label: 'Cảnh báo', color: 'text-amber-700' },
    security: { label: 'Bảo mật', color: 'text-slate-700' },
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Nhật ký thông báo thời gian thực">
      <div className="fixed inset-0 bg-slate-900/35" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-md bg-white h-full border-l border-slate-200 flex flex-col">
        <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Thông báo thời gian thực</h2>
            <p className="text-xs text-slate-500 tabular-nums">
              {notifications.length} sự kiện gần nhất
            </p>
          </div>
          <div className="flex items-center gap-2">
            {notifications.length > 0 && (
              <button
                type="button"
                onClick={onClearAll}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Xóa hết</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng bảng thông báo"
              className="p-2 text-slate-500 hover:text-slate-900 rounded-md focus-visible:outline-2 focus-visible:outline-rose-600"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-200">
          {notifications.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-medium text-slate-900">Chưa có thông báo nào</p>
              <p className="text-xs text-slate-500 mt-1">
                Khi phiên livestream tung quà tặng hoặc deal hời mới, cảnh báo thời gian thực sẽ xuất hiện tại đây.
              </p>
            </div>
          ) : (
            notifications.map((item) => {
              const meta = kindText[item.kind];
              return (
                <div key={item.id} className="px-5 py-3.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className={`font-semibold ${meta.color}`}>{meta.label}</span>
                    <span className="font-mono tabular-nums text-slate-400">
                      {formatTimeShort(item.createdAt)}
                    </span>
                  </div>
                  <p className="text-sm font-medium text-slate-900 mt-1">{item.title}</p>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">{item.message}</p>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
