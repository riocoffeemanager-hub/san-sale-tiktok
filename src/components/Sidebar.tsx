import {
  Activity,
  Calculator,
  ClipboardList,
  Link2,
  Lock,
  ShieldCheck,
  SlidersHorizontal,
  Target,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { NavSection } from '../types/sniper';

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  liveRealDealsCount: number;
  realTargetsCount: number;
  linkedAccountsCount: number;
  activeTikTokHandle: string;
  ordersCount: number;
  vaultUnlocked: boolean;
  codDefaultActive: boolean;
  soundAlertEnabled: boolean;
  onToggleSound: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

interface NavItemDef {
  id: NavSection;
  label: string;
  icon: typeof Activity;
  count?: number;
}

export function Sidebar({
  activeSection,
  onSelectSection,
  liveRealDealsCount,
  realTargetsCount,
  linkedAccountsCount,
  activeTikTokHandle,
  ordersCount,
  vaultUnlocked,
  codDefaultActive,
  soundAlertEnabled,
  onToggleSound,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const items: NavItemDef[] = [
    { id: 'live', label: 'Săn Live', icon: Activity, count: liveRealDealsCount },
    { id: 'real_checkout', label: 'Chốt Deal Thật', icon: Target, count: realTargetsCount },
    { id: 'accounts', label: 'Liên Kết TikTok', icon: Link2, count: linkedAccountsCount },
    { id: 'speed', label: 'Cấu Hình COD', icon: SlidersHorizontal },
    { id: 'verifier', label: 'Kiểm Tra Deal', icon: Calculator },
    { id: 'orders', label: 'Đơn Đã Chốt', icon: ClipboardList, count: ordersCount },
    { id: 'vault', label: 'Bảo Mật Két', icon: vaultUnlocked ? ShieldCheck : Lock },
  ];

  const handleNav = (id: NavSection) => {
    onSelectSection(id);
    onCloseMobile();
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 shrink-0">
        <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
          ChốtNhanh Live
        </span>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Đóng thanh điều hướng"
          className="lg:hidden p-2 -mr-2 text-slate-500 hover:text-slate-900 rounded-md focus-visible:outline-2 focus-visible:outline-rose-600"
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>

      <nav aria-label="Điều hướng chính" className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {items.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNav(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-rose-600 ${
                active
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </span>
              {typeof item.count === 'number' && (
                <span
                  className={`font-mono text-xs tabular-nums ${
                    active ? 'text-slate-300' : 'text-slate-500'
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-200 space-y-3 text-xs">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-slate-600">
            <span className="shrink-0">Nick chốt đơn</span>
            <span className="font-mono font-semibold text-slate-900 truncate">
              {activeTikTokHandle || 'Chưa liên kết'}
            </span>
          </div>
          <div className="flex items-center justify-between text-slate-600">
            <span>Thanh toán mặc định</span>
            <span className="font-semibold text-slate-900">
              {codDefaultActive ? 'COD ưu tiên' : 'Ví điện tử'}
            </span>
          </div>
          <div className="flex items-center justify-between text-slate-600">
            <span>Két tài khoản AES-256</span>
            <span className={vaultUnlocked ? 'font-semibold text-emerald-700' : 'font-semibold text-amber-700'}>
              {vaultUnlocked ? 'Đã mở khóa' : 'Đang khóa'}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleSound}
          className="w-full flex items-center justify-between px-3 py-2 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors focus-visible:outline-2 focus-visible:outline-rose-600"
        >
          <span className="flex items-center gap-2 whitespace-nowrap">
            {soundAlertEnabled ? (
              <Volume2 className="w-3.5 h-3.5 text-slate-700" aria-hidden="true" />
            ) : (
              <VolumeX className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
            )}
            <span>Âm báo săn quà</span>
          </span>
          <span className="font-medium text-slate-900">
            {soundAlertEnabled ? 'Bật' : 'Tắt'}
          </span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-62 shrink-0 h-screen sticky top-0">
        {sidebarContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-64 max-w-[82vw] h-full">{sidebarContent}</aside>
        </div>
      )}
    </>
  );
}
