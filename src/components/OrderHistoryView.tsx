import { useMemo, useState } from 'react';
import { CheckCircle2, Search, ShieldAlert, Trash2, XCircle } from 'lucide-react';
import type { OrderRecord } from '../types/sniper';
import { formatTimeShort, formatVnd } from '../utils/dealAnalyzer';

type OrderFilter = 'all' | 'confirmed' | 'blocked_fake';

interface OrderHistoryViewProps {
  orders: OrderRecord[];
  onClearHistory: () => void;
  onGoToLive: () => void;
}

export function OrderHistoryView({
  orders,
  onClearHistory,
  onGoToLive,
}: OrderHistoryViewProps) {
  const [filter, setFilter] = useState<OrderFilter>('all');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return orders.filter((o) => {
      if (filter !== 'all' && o.status !== filter) return false;
      if (q) {
        const hay = `${o.title} ${o.shopName} ${o.id}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [orders, filter, query]);

  const confirmedCount = orders.filter((o) => o.status === 'confirmed').length;
  const blockedCount = orders.filter((o) => o.status === 'blocked_fake').length;
  const totalSaved = orders
    .filter((o) => o.status === 'confirmed')
    .reduce((sum, o) => sum + Math.max(0, o.realSavingsVnd), 0);

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-lg grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-4 sm:p-5">
          <div className="text-xs text-slate-500">Đơn chốt thành công</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
            {confirmedCount}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-slate-500">Deal giá ảo đã chặn tự động</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-amber-700 mt-1">
            {blockedCount}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-slate-500">Tổng tiền tiết kiệm thực tế</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {formatVnd(totalSaved)}
          </div>
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'all', label: 'Tất cả' },
                  { id: 'confirmed', label: 'Chốt thành công' },
                  { id: 'blocked_fake', label: 'Chặn giá ảo' },
                ] as { id: OrderFilter; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    filter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-60">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Tìm mã đơn hoặc tên sản phẩm"
                placeholder="Tìm mã đơn, tên quà..."
                className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-200 rounded-md focus:outline-none focus:border-slate-900"
              />
            </div>
          </div>

          {orders.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-rose-700 border border-slate-200 rounded-md whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Xóa lịch sử</span>
            </button>
          )}
        </div>

        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm font-semibold text-slate-900">
              Chưa có đơn hàng nào trong danh sách này
            </p>
            <p className="text-xs text-slate-500">
              Quay lại màn hình Săn Live Trực Tiếp để chốt đơn COD 1 chạm hoặc bật tự động săn quà.
            </p>
            <div>
              <button
                type="button"
                onClick={onGoToLive}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap"
              >
                Đến màn hình Săn Live
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse" data-testid="orders-table">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Thời gian / Mã</th>
                  <th className="py-3 px-4">Sản phẩm &amp; Kênh Live</th>
                  <th className="py-3 px-4">Thanh toán</th>
                  <th className="py-3 px-4 text-right">Giá chốt</th>
                  <th className="py-3 px-4 text-right">Giá thực</th>
                  <th className="py-3 px-4 text-right">Tiết kiệm</th>
                  <th className="py-3 px-4 text-right">Tốc độ</th>
                  <th className="py-3 px-4">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filtered.map((order) => (
                  <tr key={order.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-mono tabular-nums text-xs font-semibold text-slate-900">
                        {order.id}
                      </div>
                      <div className="font-mono tabular-nums text-xs text-slate-500">
                        {formatTimeShort(order.createdAt)}
                      </div>
                    </td>
                    <td className="py-3 px-4 min-w-[240px]">
                      <div className="font-medium text-slate-900 leading-snug">{order.title}</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {order.shopName}
                        {order.tiktokAccountHandle ? ` · Nick ${order.tiktokAccountHandle}` : ''} ·{' '}
                        {order.isGift ? 'Quà tặng' : 'Deal giảm giá'} ·{' '}
                        {order.mode === 'auto' ? 'Tự động' : 'Chốt 1 chạm'}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold text-slate-900 whitespace-nowrap">
                      {order.paymentMethod === 'COD' ? 'COD' : order.paymentMethod}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-rose-600 whitespace-nowrap">
                      {formatVnd(order.livePrice)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {formatVnd(order.realMarketPrice)}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                        order.realSavingsVnd >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {order.realSavingsVnd >= 0
                        ? `+${formatVnd(order.realSavingsVnd)}`
                        : formatVnd(order.realSavingsVnd)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                      {order.checkoutLatencyMs} ms
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {order.status === 'confirmed' ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          Đã chốt thành công
                        </span>
                      ) : order.status === 'blocked_fake' ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700">
                          <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                          Chặn giá ảo
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500">
                          <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          Hết suất
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
