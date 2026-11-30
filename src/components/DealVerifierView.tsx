import { useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle, CheckCircle2, Gift, Plus, Search, ShieldAlert } from 'lucide-react';
import type { DealAnalysis, MarketBenchmark } from '../types/sniper';
import { analyzeDeal, formatVnd } from '../utils/dealAnalyzer';

interface DealVerifierViewProps {
  benchmarks: MarketBenchmark[];
  onAddVerifiedDealToRadar: (payload: {
    title: string;
    category: string;
    livePrice: number;
    listedOriginalPrice: number;
    realMarketPrice: number;
    shippingFee: number;
  }) => void;
}

export function DealVerifierView({
  benchmarks,
  onAddVerifiedDealToRadar,
}: DealVerifierViewProps) {
  const [title, setTitle] = useState('Quà tặng Tai nghe Bluetooth mini Deal 1k');
  const [category, setCategory] = useState('Công nghệ');
  const [livePriceInput, setLivePriceInput] = useState('1000');
  const [listedOriginalInput, setListedOriginalInput] = useState('590000');
  const [marketPriceInput, setMarketPriceInput] = useState('345000');
  const [shippingInput, setShippingInput] = useState('0');
  const [formError, setFormError] = useState('');
  const [submittedResult, setSubmittedResult] = useState<{
    title: string;
    category: string;
    livePrice: number;
    listedOriginalPrice: number;
    realMarketPrice: number;
    shippingFee: number;
    analysis: DealAnalysis;
  } | null>(() => {
    const initial = {
      title: 'Quà tặng Tai nghe Bluetooth mini Deal 1k',
      category: 'Công nghệ',
      livePrice: 1000,
      listedOriginalPrice: 590000,
      realMarketPrice: 345000,
      shippingFee: 0,
    };
    return {
      ...initial,
      analysis: analyzeDeal(initial),
    };
  });
  const [benchmarkQuery, setBenchmarkQuery] = useState('');
  const [addedToRadarMsg, setAddedToRadarMsg] = useState('');

  const filteredBenchmarks = useMemo(() => {
    const q = benchmarkQuery.trim().toLowerCase();
    if (!q) return benchmarks;
    return benchmarks.filter(
      (b) =>
        b.productName.toLowerCase().includes(q) ||
        b.category.toLowerCase().includes(q) ||
        b.sources.some((s) => s.toLowerCase().includes(q))
    );
  }, [benchmarks, benchmarkQuery]);

  const handleAnalyze = (e: FormEvent) => {
    e.preventDefault();
    setAddedToRadarMsg('');

    const cleanTitle = title.trim();
    const livePrice = Number(livePriceInput);
    const listedOriginalPrice = Number(listedOriginalInput);
    const realMarketPrice = Number(marketPriceInput);
    const shippingFee = Number(shippingInput || '0');

    if (!cleanTitle) {
      setFormError('Vui lòng nhập tên sản phẩm hoặc quà tặng trên livestream.');
      return;
    }
    if (!Number.isFinite(livePrice) || livePrice < 0) {
      setFormError('Giá sale trên Live không hợp lệ.');
      return;
    }
    if (!Number.isFinite(listedOriginalPrice) || listedOriginalPrice <= 0) {
      setFormError('Giá gốc shop niêm yết phải lớn hơn 0.');
      return;
    }
    if (!Number.isFinite(realMarketPrice) || realMarketPrice <= 0) {
      setFormError('Giá thị trường thực tế phải lớn hơn 0.');
      return;
    }
    if (!Number.isFinite(shippingFee) || shippingFee < 0) {
      setFormError('Phí vận chuyển không hợp lệ.');
      return;
    }

    setFormError('');
    const analysis = analyzeDeal({
      title: cleanTitle,
      livePrice,
      listedOriginalPrice,
      realMarketPrice,
      shippingFee,
    });

    setSubmittedResult({
      title: cleanTitle,
      category,
      livePrice,
      listedOriginalPrice,
      realMarketPrice,
      shippingFee,
      analysis,
    });
  };

  const applyBenchmarkToForm = (item: MarketBenchmark) => {
    setTitle(item.productName);
    setCategory(item.category);
    setMarketPriceInput(String(item.medianMarketPrice));
    setListedOriginalInput(String(Math.round(item.medianMarketPrice * 1.65)));
    setLivePriceInput(String(Math.round(item.medianMarketPrice * 0.45)));
    setShippingInput('0');
    setFormError('');
    setAddedToRadarMsg('');
  };

  const handleAddToRadar = () => {
    if (!submittedResult) return;
    onAddVerifiedDealToRadar({
      title: submittedResult.title,
      category: submittedResult.category,
      livePrice: submittedResult.livePrice,
      listedOriginalPrice: submittedResult.listedOriginalPrice,
      realMarketPrice: submittedResult.realMarketPrice,
      shippingFee: submittedResult.shippingFee,
    });
    setAddedToRadarMsg('Đã đưa sản phẩm này lên đầu danh sách Săn Live Trực Tiếp.');
  };

  const verdictMeta = submittedResult
    ? submittedResult.analysis.verdict === 'real_deal'
      ? { color: 'text-emerald-700', Icon: CheckCircle2 }
      : submittedResult.analysis.verdict === 'fair'
      ? { color: 'text-amber-700', Icon: AlertTriangle }
      : { color: 'text-rose-700', Icon: ShieldAlert }
    : null;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Form column */}
        <form
          onSubmit={handleAnalyze}
          className="xl:col-span-6 bg-white border border-slate-200 rounded-lg p-5 sm:p-6 space-y-4"
        >
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Kiểm tra quà tặng &amp; bóc tách giá ảo
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Nhập thông tin sản phẩm đang ghim trên livestream để xác định tự động có phải suất quà tặng hoặc deal hời thực sự hay không.
            </p>
          </div>

          <div className="space-y-3.5">
            <div>
              <label htmlFor="verifier-title" className="block text-xs font-medium text-slate-700 mb-1">
                Tên sản phẩm / Quà tặng trên Live
              </label>
              <input
                id="verifier-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="VD: Quà tặng Serum B5 30ml Deal 1k"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label htmlFor="verifier-category" className="block text-xs font-medium text-slate-700 mb-1">
                  Ngành hàng
                </label>
                <select
                  id="verifier-category"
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
              <div>
                <label htmlFor="verifier-live-price" className="block text-xs font-medium text-slate-700 mb-1">
                  Giá sale trên Live (VNĐ)
                </label>
                <input
                  id="verifier-live-price"
                  type="number"
                  min={0}
                  value={livePriceInput}
                  onChange={(e) => setLivePriceInput(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label htmlFor="verifier-listed-price" className="block text-xs font-medium text-slate-700 mb-1">
                  Giá gốc shop kê (VNĐ)
                </label>
                <input
                  id="verifier-listed-price"
                  type="number"
                  min={0}
                  value={listedOriginalInput}
                  onChange={(e) => setListedOriginalInput(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                />
              </div>
              <div>
                <label htmlFor="verifier-market-price" className="block text-xs font-medium text-slate-700 mb-1">
                  Giá thị trường thực (VNĐ)
                </label>
                <input
                  id="verifier-market-price"
                  type="number"
                  min={0}
                  value={marketPriceInput}
                  onChange={(e) => setMarketPriceInput(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                />
              </div>
              <div>
                <label htmlFor="verifier-shipping" className="block text-xs font-medium text-slate-700 mb-1">
                  Phí vận chuyển (VNĐ)
                </label>
                <input
                  id="verifier-shipping"
                  type="number"
                  min={0}
                  value={shippingInput}
                  onChange={(e) => setShippingInput(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                />
              </div>
            </div>
          </div>

          {formError && (
            <p role="alert" className="text-xs font-medium text-rose-600">
              {formError}
            </p>
          )}

          <div className="pt-1 flex items-center gap-3">
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
            >
              Phân tích ngay
            </button>
          </div>
        </form>

        {/* Analysis output column */}
        <section
          aria-label="Kết quả phân tích deal"
          className="xl:col-span-6 bg-white border border-slate-200 rounded-lg p-5 sm:p-6 space-y-5"
        >
          {submittedResult && verdictMeta ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span>{submittedResult.category}</span>
                    {submittedResult.analysis.isGift && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 font-semibold text-rose-700">
                          <Gift className="w-3.5 h-3.5" aria-hidden="true" />
                          Nhận diện sản phẩm quà tặng
                        </span>
                      </>
                    )}
                  </div>
                  <h3 className="text-base font-semibold text-slate-900 mt-1">
                    {submittedResult.title}
                  </h3>
                </div>

                <div className={`inline-flex items-center gap-1.5 text-sm font-semibold ${verdictMeta.color}`}>
                  <verdictMeta.Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{submittedResult.analysis.verdictLabel}</span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 border-y border-slate-200 py-4">
                <div>
                  <div className="text-xs text-slate-500">Tổng chi phí chốt</div>
                  <div className="text-lg font-bold font-mono tabular-nums text-rose-600 mt-0.5">
                    {formatVnd(submittedResult.analysis.effectiveTotalCost)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Mức giảm thực tế</div>
                  <div
                    className={`text-lg font-bold font-mono tabular-nums mt-0.5 ${
                      submittedResult.analysis.realDiscountPct >= 35
                        ? 'text-emerald-700'
                        : submittedResult.analysis.realDiscountPct >= 15
                        ? 'text-amber-700'
                        : 'text-rose-700'
                    }`}
                  >
                    {submittedResult.analysis.realDiscountPct > 0
                      ? `-${submittedResult.analysis.realDiscountPct}%`
                      : `+${Math.abs(submittedResult.analysis.realDiscountPct)}%`}
                  </div>
                  <div className="text-xs text-slate-400 font-mono tabular-nums">
                    Shop ghi -{submittedResult.analysis.claimedDiscountPct}%
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Tiết kiệm thực</div>
                  <div
                    className={`text-lg font-bold font-mono tabular-nums mt-0.5 ${
                      submittedResult.analysis.realSavingsVnd >= 0
                        ? 'text-emerald-700'
                        : 'text-rose-700'
                    }`}
                  >
                    {submittedResult.analysis.realSavingsVnd >= 0
                      ? `+${formatVnd(submittedResult.analysis.realSavingsVnd)}`
                      : formatVnd(submittedResult.analysis.realSavingsVnd)}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-slate-900">Chi tiết đánh giá</h4>
                <ul className="space-y-1.5 text-sm text-slate-700">
                  {submittedResult.analysis.reasons.map((r, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="text-slate-400" aria-hidden="true">
                        —
                      </span>
                      <span>{r}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={handleAddToRadar}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Đưa vào radar Săn Live</span>
                </button>
                {addedToRadarMsg && (
                  <span className="text-xs font-medium text-emerald-700">{addedToRadarMsg}</span>
                )}
              </div>
            </>
          ) : (
            <p className="text-sm text-slate-500">
              Nhập thông số sản phẩm bên trái để bắt đầu đối chiếu giá thực tế.
            </p>
          )}
        </section>
      </div>

      {/* Market Benchmark Reference Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Bảng giá chuẩn thị trường 30 ngày (Dữ liệu đối chiếu)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Bấm &quot;Nạp kiểm tra&quot; để tự động điền giá thực tế của sản phẩm vào bộ phân tích phía trên.
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={benchmarkQuery}
              onChange={(e) => setBenchmarkQuery(e.target.value)}
              aria-label="Tìm sản phẩm trong bảng giá chuẩn"
              placeholder="Tìm sản phẩm chuẩn..."
              className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-200 rounded-md focus:outline-none focus:border-slate-900"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Sản phẩm tham chiếu</th>
                <th className="py-3 px-4">Ngành hàng</th>
                <th className="py-3 px-4 text-right">Giá trung vị thực</th>
                <th className="py-3 px-4 text-right">Đáy 30 ngày</th>
                <th className="py-3 px-4">Nguồn đối chiếu</th>
                <th className="py-3 px-4 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {filteredBenchmarks.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4 font-medium text-slate-900">
                    <div>{item.productName}</div>
                    <div className="text-xs text-slate-400 font-normal">{item.updatedLabel}</div>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                    {item.category}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                    {formatVnd(item.medianMarketPrice)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                    {formatVnd(item.lowest30dPrice)}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600">
                    {item.sources.join(' · ')}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => applyBenchmarkToForm(item)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-800 border border-slate-200 hover:bg-slate-100 rounded-md whitespace-nowrap"
                    >
                      Nạp kiểm tra
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
