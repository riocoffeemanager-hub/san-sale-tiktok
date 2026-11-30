import { Bell, Download, Lock, Menu, Radar, RefreshCw } from 'lucide-react';
import type { NavSection } from '../types/sniper';

interface TopBarProps {
  activeSection: NavSection;
  unreadNotifications: number;
  scanningRealDeals: boolean;
  queuedScansCount?: number;
  onOpenMobileMenu: () => void;
  onOpenNotifications: () => void;
  onScanRealDealsQuick: () => void;
  onExportCsv: () => void;
  vaultUnlocked: boolean;
  onLockVault: () => void;
  onGoToVault: () => void;
}

const SECTION_TITLES: Record<NavSection, string> = {
  live: 'Quét & Săn Deal Thật TikTok Live',
  real_checkout: 'Khai Báo & Chốt Deal Thật TikTok Shop',
  accounts: 'Liên Kết Tài Khoản TikTok',
  speed: 'Cấu Hình Tốc Độ & COD',
  verifier: 'So Sánh Giá Thực Tế',
  orders: 'Lịch Sử Chốt Đơn',
  vault: 'Bảo Mật Tài Khoản & Két Dữ Liệu',
};

export function TopBar({
  activeSection,
  unreadNotifications,
  scanningRealDeals,
  queuedScansCount = 0,
  onOpenMobileMenu,
  onOpenNotifications,
  onScanRealDealsQuick,
  onExportCsv,
  vaultUnlocked,
  onLockVault,
  onGoToVault,
}: TopBarProps) {
  return (
    <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Mở thanh điều hướng"
          className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-md focus-visible:outline-2 focus-visible:outline-rose-600"
        >
          <Menu className="w-5 h-5" aria-hidden="true" />
        </button>

        <div className="flex items-center gap-2 text-sm min-w-0">
          <span className="hidden sm:inline text-slate-400 whitespace-nowrap shrink-0">
            ChốtNhanh Live
          </span>
          <span className="hidden sm:inline text-slate-300" aria-hidden="true">
            /
          </span>
          <h1 className="font-semibold text-slate-900 truncate">
            {SECTION_TITLES[activeSection]}
          </h1>
        </div>
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        <button
          type="button"
          onClick={onOpenNotifications}
          aria-label={`Mở thông báo thời gian thực (${unreadNotifications} thông báo mới)`}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-rose-600"
        >
          <Bell className="w-4 h-4 text-slate-600" aria-hidden="true" />
          <span className="hidden sm:inline">Thông báo</span>
          <span className="font-mono tabular-nums text-slate-900">
            {unreadNotifications}
          </span>
        </button>

        {activeSection === 'live' && (
          <button
            type="button"
            onClick={onScanRealDealsQuick}
            className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 text-xs font-semibold text-white bg-rose-600 rounded-lg hover:bg-rose-700 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600"
          >
            {scanningRealDeals ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Radar className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>
              {scanningRealDeals
                ? queuedScansCount > 0
                  ? `Đang quét (+${queuedScansCount} chờ)`
                  : 'Đang quét thật...'
                : 'Quét deal thật'}
            </span>
          </button>
        )}

        {activeSection === 'orders' && (
          <button
            type="button"
            onClick={onExportCsv}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Tải file CSV</span>
          </button>
        )}

        {activeSection === 'vault' && vaultUnlocked && (
          <button
            type="button"
            onClick={onLockVault}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Khóa két ngay</span>
          </button>
        )}

        {(activeSection === 'speed' || activeSection === 'verifier') && !vaultUnlocked && (
          <button
            type="button"
            onClick={onGoToVault}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Mở khóa két</span>
          </button>
        )}
      </div>
    </header>
  );
}
