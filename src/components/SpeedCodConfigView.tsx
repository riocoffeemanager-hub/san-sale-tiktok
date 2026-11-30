import { useState } from 'react';
import { CheckCircle2, Gauge, Play, ShieldCheck, Truck } from 'lucide-react';
import type { PaymentMethod, SniperSettings } from '../types/sniper';
import { estimateCheckoutLatencyMs, formatVnd } from '../utils/dealAnalyzer';

interface SpeedCodConfigViewProps {
  settings: SniperSettings;
  onUpdateSettings: (patch: Partial<SniperSettings>) => void;
}

export function SpeedCodConfigView({
  settings,
  onUpdateSettings,
}: SpeedCodConfigViewProps) {
  const [benchmarkSeed, setBenchmarkSeed] = useState(0);
  const [benchmarkRunning, setBenchmarkRunning] = useState(false);
  const [lastBenchmarkedAt, setLastBenchmarkedAt] = useState<string | null>(null);

  const latency = estimateCheckoutLatencyMs(settings, benchmarkSeed);

  const runBenchmark = () => {
    setBenchmarkRunning(true);
    setTimeout(() => {
      setBenchmarkSeed((s) => s + 7);
      setLastBenchmarkedAt(
        new Date().toLocaleTimeString('vi-VN', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      );
      setBenchmarkRunning(false);
    }, 260);
  };

  const paymentOptions: { id: PaymentMethod; title: string; subtitle: string; estMs: string }[] = [
    {
      id: 'COD',
      title: 'Thanh toán khi nhận hàng (COD) — Khuyên dùng',
      subtitle: 'Bỏ qua bước chuyển hướng ví và nhập mã OTP, tối đa hóa tỷ lệ nhận suất quà 1k/0đ.',
      estMs: '~68 ms',
    },
    {
      id: 'TIKTOK_PAY',
      title: 'TikTok Pay (Số dư sẵn)',
      subtitle: 'Nhanh thứ hai nhưng yêu cầu xác nhận sinh trắc học hoặc mã PIN thanh toán.',
      estMs: '~620 ms',
    },
    {
      id: 'MOMO',
      title: 'Ví MoMo / Chuyển khoản liên kết',
      subtitle: 'Độ trễ cao do chuyển ứng dụng xác nhận, dễ hụt suất quà giới hạn dưới 30 suất.',
      estMs: '~1.480 ms',
    },
  ];

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Default Payment Method (COD First) */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Phương thức thanh toán mặc định
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Mặc định chọn COD giúp gửi lệnh đặt hàng ngay lập tức mà không chờ cổng thanh toán xác thực OTP.
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
            <Truck className="w-4 h-4" aria-hidden="true" />
            <span>
              {settings.defaultPaymentMethod === 'COD'
                ? 'Đang tối ưu tối đa cho săn quà'
                : 'Khuyến nghị chuyển về COD'}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {paymentOptions.map((option) => {
            const selected = settings.defaultPaymentMethod === option.id;
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => onUpdateSettings({ defaultPaymentMethod: option.id })}
                aria-pressed={selected}
                className={`text-left p-4 rounded-lg border transition-colors focus-visible:outline-2 focus-visible:outline-rose-600 ${
                  selected
                    ? 'border-slate-900 bg-slate-50'
                    : 'border-slate-200 bg-white hover:bg-slate-50/70'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono tabular-nums font-semibold text-slate-700">
                    {option.estMs}
                  </span>
                  {selected && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      Đang chọn
                    </span>
                  )}
                </div>
                <div className="text-sm font-semibold text-slate-900 mt-2 leading-snug">
                  {option.title}
                </div>
                <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                  {option.subtitle}
                </p>
              </button>
            );
          })}
        </div>

        <label className="flex items-start gap-3 pt-2 cursor-pointer">
          <input
            type="checkbox"
            checked={settings.preferCodForGifts}
            onChange={(e) => onUpdateSettings({ preferCodForGifts: e.target.checked })}
            className="mt-0.5 w-4 h-4 accent-slate-900 rounded"
          />
          <span className="text-sm text-slate-700">
            <strong className="font-semibold text-slate-900">
              Luôn ép buộc COD cho suất Quà Tặng (0đ – 15.000đ)
            </strong>
            <span className="block text-xs text-slate-500 mt-0.5">
              Ngay cả khi bạn chọn ví điện tử cho đơn thường, hệ thống vẫn ưu tiên chốt COD cho suất quà giới hạn.
            </span>
          </span>
        </label>
      </section>

      {/* Auto-Snipe Rules & Thresholds */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 sm:p-6 space-y-5">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Quy tắc tự động đặt hàng nhanh
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Chỉ tự động chốt đơn khi sản phẩm vượt qua bộ lọc đối chiếu giá thị trường thực tế.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="space-y-3.5">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.autoCheckoutEnabled}
                onChange={(e) => onUpdateSettings({ autoCheckoutEnabled: e.target.checked })}
                className="mt-0.5 w-4 h-4 accent-rose-600 rounded"
              />
              <span className="text-sm text-slate-700">
                <strong className="font-semibold text-slate-900">
                  Bật tự động chốt đơn khi phát hiện Deal Hời Thật
                </strong>
                <span className="block text-xs text-slate-500 mt-0.5">
                  Tự động đặt hàng ngay khi phiên livestream tung sản phẩm đạt chuẩn.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.autoSnipeGiftOnly}
                onChange={(e) => onUpdateSettings({ autoSnipeGiftOnly: e.target.checked })}
                className="mt-0.5 w-4 h-4 accent-slate-900 rounded"
              />
              <span className="text-sm text-slate-700">
                <strong className="font-semibold text-slate-900">
                  Chỉ tự động chốt sản phẩm Quà Tặng
                </strong>
                <span className="block text-xs text-slate-500 mt-0.5">
                  Bỏ qua các mã giảm giá thông thường, tập trung 100% tốc độ vào quà 0đ / 1k / tri ân.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.blockFakeSales}
                onChange={(e) => onUpdateSettings({ blockFakeSales: e.target.checked })}
                className="mt-0.5 w-4 h-4 accent-slate-900 rounded"
              />
              <span className="text-sm text-slate-700">
                <strong className="font-semibold text-slate-900">
                  Tự động chặn deal giá ảo / kê giá gốc
                </strong>
                <span className="block text-xs text-slate-500 mt-0.5">
                  Ngăn đặt nhầm sản phẩm giảm ảo hoặc cộng phí ship cao hơn giá bán thực ngoài thị trường.
                </span>
              </span>
            </label>
          </div>

          <div className="space-y-4">
            <div>
              <div className="flex items-center justify-between text-xs font-medium text-slate-700 mb-1.5">
                <label htmlFor="min-discount-slider">Mức giảm thực tối thiểu so với thị trường</label>
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {settings.minRealDiscountPct}%
                </span>
              </div>
              <input
                id="min-discount-slider"
                type="range"
                min={15}
                max={90}
                step={5}
                value={settings.minRealDiscountPct}
                onChange={(e) =>
                  onUpdateSettings({ minRealDiscountPct: Number(e.target.value) })
                }
                className="w-full accent-slate-900"
              />
              <div className="flex justify-between text-[11px] font-mono text-slate-400 mt-1">
                <span>15%</span>
                <span>50%</span>
                <span>90%</span>
              </div>
            </div>

            <div>
              <label
                htmlFor="max-budget-input"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Ngân sách tối đa mỗi đơn tự động (VNĐ)
              </label>
              <input
                id="max-budget-input"
                type="number"
                min={1000}
                max={10000000}
                step={10000}
                value={settings.maxAutoOrderBudget}
                onChange={(e) =>
                  onUpdateSettings({
                    maxAutoOrderBudget: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
              />
              <p className="text-xs text-slate-500 mt-1">
                Hiện tại: <span className="font-mono font-medium text-slate-800">{formatVnd(settings.maxAutoOrderBudget)}</span> / đơn.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Speed Optimizations + Live Latency Benchmark */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Tối ưu tốc độ chốt đơn (Pipeline mili-giây)
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Rút gọn tối đa thao tác trung gian từ lúc giỏ hàng sáng nút mua đến khi xác nhận đơn thành công.
            </p>
          </div>
          <button
            type="button"
            onClick={runBenchmark}
            disabled={benchmarkRunning}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{benchmarkRunning ? 'Đang đo tốc độ...' : 'Đo tốc độ chốt thử'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {(
            [
              {
                key: 'prewarmAddressAndCarrier',
                title: 'Nạp sẵn địa chỉ & đơn vị vận chuyển',
                desc: 'Giảm ~295 ms chờ tải sổ địa chỉ mỗi lần mở trang thanh toán.',
              },
              {
                key: 'skipUpsellDialogs',
                title: 'Bỏ qua popup mua kèm & xác nhận phụ',
                desc: 'Tự động từ chối gói bảo hiểm vận chuyển và gợi ý mua thêm.',
              },
              {
                key: 'autoApplyFreeship',
                title: 'Tự động áp mã Freeship tối ưu',
                desc: 'Áp sẵn voucher miễn phí ship tốt nhất mà không cần mở danh sách mã.',
              },
              {
                key: 'keepAliveSession',
                title: 'Giữ phiên kết nối liên tục (Keep-Alive)',
                desc: 'Duy trì kết nối ổn định để nhận tín hiệu tung quà trong ~32 ms.',
              },
            ] as const
          ).map((item) => (
            <label
              key={item.key}
              className="flex items-start gap-3 p-3.5 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer"
            >
              <input
                type="checkbox"
                checked={settings[item.key]}
                onChange={(e) => onUpdateSettings({ [item.key]: e.target.checked })}
                className="mt-0.5 w-4 h-4 accent-slate-900 rounded"
              />
              <span className="text-sm">
                <strong className="font-semibold text-slate-900 block">{item.title}</strong>
                <span className="text-xs text-slate-500 mt-0.5 block">{item.desc}</span>
              </span>
            </label>
          ))}
        </div>

        {/* Benchmark breakdown */}
        <div className="border-t border-slate-200 pt-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Gauge className="w-4 h-4 text-rose-600" aria-hidden="true" />
              <span>Ước tính tổng độ trễ chốt đơn hiện tại</span>
            </div>
            <div className="text-xs text-slate-500 tabular-nums">
              {lastBenchmarkedAt ? `Lần đo gần nhất: ${lastBenchmarkedAt}` : 'Cập nhật tự động theo cấu hình'}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
            <div className="space-y-2.5">
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="font-semibold text-slate-900">
                    Cấu hình hiện tại ({settings.defaultPaymentMethod})
                  </span>
                  <span className="font-mono tabular-nums font-bold text-emerald-700">
                    {latency.totalMs} ms
                  </span>
                </div>
                <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-600 rounded-full transition-all duration-200"
                    style={{
                      width: `${Math.min(100, Math.max(8, Math.round((latency.totalMs / latency.standardWalletCompareMs) * 100)))}%`,
                    }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-600">Đặt thủ công qua Ví điện tử + OTP</span>
                  <span className="font-mono tabular-nums text-slate-500">
                    {latency.standardWalletCompareMs.toLocaleString('vi-VN')} ms
                  </span>
                </div>
                <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                  <div className="h-full bg-slate-400 rounded-full w-full" />
                </div>
              </div>

              <div className="flex items-center gap-1.5 text-xs text-emerald-700 font-medium pt-1">
                <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  Nhanh hơn {latency.savedMsVsStandard.toLocaleString('vi-VN')} ms mỗi đơn — tăng mạnh cơ hội giật quà giới hạn.
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs border-t md:border-t-0 md:border-l border-slate-200 pt-4 md:pt-0 md:pl-6">
              <div>
                <div className="text-slate-500">1. Bắt tín hiệu quà</div>
                <div className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                  {latency.detectMs} ms
                </div>
              </div>
              <div>
                <div className="text-slate-500">2. Đối chiếu giá thực</div>
                <div className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                  {latency.verifyPriceMs} ms
                </div>
              </div>
              <div>
                <div className="text-slate-500">3. Địa chỉ &amp; Freeship</div>
                <div className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                  {latency.addressAndVoucherMs} ms
                </div>
              </div>
              <div>
                <div className="text-slate-500">4. Xác nhận {settings.defaultPaymentMethod}</div>
                <div className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                  {latency.paymentSubmitMs} ms
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
