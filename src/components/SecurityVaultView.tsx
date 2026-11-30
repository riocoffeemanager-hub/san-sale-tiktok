import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldCheck,
  Trash2,
  Unlock,
} from 'lucide-react';
import type {
  EncryptedVaultPayload,
  SniperSettings,
  VaultAccountProfile,
} from '../types/sniper';
import { DEMO_VAULT_PIN } from '../data/seedData';
import { maskPhoneNumber, maskSecretToken } from '../utils/cryptoVault';

interface SecurityVaultViewProps {
  vaultUnlocked: boolean;
  decryptedProfile: VaultAccountProfile | null;
  encryptedPayload: EncryptedVaultPayload | null;
  settings: SniperSettings;
  onUnlockVault: (pin: string) => Promise<void>;
  onLockVault: () => void;
  onSaveProfile: (profile: VaultAccountProfile, newPin?: string) => Promise<void>;
  onResetVault: () => Promise<void>;
  onUpdateSettings: (patch: Partial<SniperSettings>) => void;
}

export function SecurityVaultView({
  vaultUnlocked,
  decryptedProfile,
  encryptedPayload,
  settings,
  onUnlockVault,
  onLockVault,
  onSaveProfile,
  onResetVault,
  onUpdateSettings,
}: SecurityVaultViewProps) {
  const [pinInput, setPinInput] = useState('');
  const [unlockError, setUnlockError] = useState('');
  const [unlocking, setUnlocking] = useState(false);

  const [tiktokUsername, setTiktokUsername] = useState('');
  const [sessionToken, setSessionToken] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [districtCity, setDistrictCity] = useState('');
  const [preferredCarrier, setPreferredCarrier] = useState('');
  const [newPin, setNewPin] = useState('');
  const [revealToken, setRevealToken] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (decryptedProfile) {
      setTiktokUsername(decryptedProfile.tiktokUsername);
      setSessionToken(decryptedProfile.sessionToken);
      setRecipientName(decryptedProfile.recipientName);
      setPhoneNumber(decryptedProfile.phoneNumber);
      setShippingAddress(decryptedProfile.shippingAddress);
      setDistrictCity(decryptedProfile.districtCity);
      setPreferredCarrier(decryptedProfile.preferredCarrier);
    }
  }, [decryptedProfile]);

  const handleUnlockSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setUnlockError('');
    if (!pinInput.trim()) {
      setUnlockError('Vui lòng nhập mã PIN bảo mật để giải mã két.');
      return;
    }
    setUnlocking(true);
    try {
      await onUnlockVault(pinInput);
      setPinInput('');
    } catch (err) {
      setUnlockError(err instanceof Error ? err.message : 'Mở khóa thất bại.');
    } finally {
      setUnlocking(false);
    }
  };

  const handleSaveSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaveError('');
    setSaveMessage('');

    if (!tiktokUsername.trim() || !sessionToken.trim()) {
      setSaveError('Vui lòng nhập tài khoản TikTok và mã phiên đăng nhập.');
      return;
    }
    if (!recipientName.trim() || !phoneNumber.trim() || !shippingAddress.trim()) {
      setSaveError('Vui lòng điền đầy đủ thông tin người nhận COD và địa chỉ giao hàng.');
      return;
    }
    if (newPin.trim() && newPin.trim().length < 4) {
      setSaveError('Mã PIN mới phải có ít nhất 4 ký tự.');
      return;
    }

    setSaving(true);
    try {
      await onSaveProfile(
        {
          tiktokUsername: tiktokUsername.trim(),
          sessionToken: sessionToken.trim(),
          recipientName: recipientName.trim(),
          phoneNumber: phoneNumber.trim(),
          shippingAddress: shippingAddress.trim(),
          districtCity: districtCity.trim(),
          preferredCarrier: preferredCarrier.trim() || 'Giao Hàng Nhanh (GHN Express)',
          updatedAt: new Date().toISOString(),
        },
        newPin.trim() || undefined
      );
      setNewPin('');
      setSaveMessage('Đã mã hóa AES-256-GCM và lưu an toàn vào bộ nhớ cục bộ.');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Không thể lưu hồ sơ bảo mật.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Security Audit Summary Strip */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Bảo mật thông tin tài khoản &amp; hồ sơ nhận hàng COD
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Phiên đăng nhập TikTok, số điện thoại và địa chỉ nhận hàng được mã hóa trực tiếp trên trình duyệt bằng chuẩn PBKDF2-SHA256 + AES-256-GCM, không bao giờ gửi ra máy chủ bên ngoài.
            </p>
          </div>
          <div
            className={`inline-flex items-center gap-1.5 text-sm font-semibold ${
              vaultUnlocked ? 'text-emerald-700' : 'text-amber-700'
            }`}
          >
            {vaultUnlocked ? (
              <>
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                <span>Két đang mở khóa</span>
              </>
            ) : (
              <>
                <Lock className="w-4 h-4" aria-hidden="true" />
                <span>Két đang khóa bảo vệ</span>
              </>
            )}
          </div>
        </div>

        <div className="mt-5 pt-4 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div className="space-y-1">
            <div className="text-slate-500">Chuẩn mã hóa cục bộ</div>
            <div className="font-mono font-semibold text-slate-900 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
              <span>AES-256-GCM</span>
            </div>
          </div>
          <div className="space-y-1">
            <div className="text-slate-500">Dẫn xuất khóa PIN</div>
            <div className="font-mono font-semibold text-slate-900">
              PBKDF2 · 100.000 vòng
            </div>
          </div>
          <div className="space-y-1">
            <div className="text-slate-500">Lưu trữ không lộ văn bản thuần</div>
            <div className="font-mono text-slate-700 truncate">
              {encryptedPayload
                ? `${encryptedPayload.ciphertextBase64.slice(0, 18)}…`
                : 'Đang khởi tạo...'}
            </div>
          </div>
          <div className="space-y-1">
            <div className="text-slate-500">Tự động khóa khi không dùng</div>
            <select
              aria-label="Thời gian tự động khóa két"
              value={settings.autoLockMinutes}
              onChange={(e) =>
                onUpdateSettings({ autoLockMinutes: Number(e.target.value) })
              }
              className="font-medium text-slate-900 border border-slate-200 rounded px-2 py-1 bg-white"
            >
              <option value={5}>Sau 5 phút</option>
              <option value={15}>Sau 15 phút</option>
              <option value={30}>Sau 30 phút</option>
            </select>
          </div>
        </div>
      </section>

      {!vaultUnlocked ? (
        <section className="bg-white border border-slate-200 rounded-lg p-6 max-w-lg space-y-4">
          <div className="flex items-center gap-2 text-slate-900">
            <KeyRound className="w-5 h-5 text-slate-700" aria-hidden="true" />
            <h3 className="text-base font-semibold">Mở khóa két tài khoản</h3>
          </div>
          <p className="text-sm text-slate-600">
            Nhập mã PIN để giải mã phiên TikTok và sổ địa chỉ COD. Khi két khóa, chế độ tự động chốt đơn sẽ tạm dừng để tránh thao tác ngoài ý muốn.
          </p>

          <form onSubmit={handleUnlockSubmit} className="space-y-3.5">
            <div>
              <label htmlFor="vault-pin-input" className="block text-xs font-medium text-slate-700 mb-1">
                Mã PIN bảo mật
              </label>
              <input
                id="vault-pin-input"
                type="password"
                inputMode="numeric"
                autoComplete="off"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="Nhập mã PIN (mặc định demo: 246810)"
                className="w-full px-3 py-2 text-sm font-mono tracking-widest border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
              />
              <p className="text-xs text-slate-500 mt-1">
                Mã PIN mặc định cho dữ liệu mẫu: <span className="font-mono font-semibold text-slate-800">{DEMO_VAULT_PIN}</span>
              </p>
            </div>

            {unlockError && (
              <p role="alert" className="text-xs font-medium text-rose-600">
                {unlockError}
              </p>
            )}

            <button
              type="submit"
              disabled={unlocking}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg whitespace-nowrap"
            >
              <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{unlocking ? 'Đang giải mã...' : 'Mở khóa két'}</span>
            </button>
          </form>
        </section>
      ) : (
        <form
          onSubmit={handleSaveSubmit}
          className="bg-white border border-slate-200 rounded-lg p-5 sm:p-6 space-y-5"
        >
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Hồ sơ tài khoản TikTok &amp; địa chỉ chốt COD nhanh
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Phiên hiện tại: {tiktokUsername} · SĐT ẩn: {maskPhoneNumber(phoneNumber)} · Token:{' '}
              <span className="font-mono">{maskSecretToken(sessionToken)}</span>
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="vault-tiktok-user" className="block text-xs font-medium text-slate-700 mb-1">
                Tài khoản TikTok Shop
              </label>
              <input
                id="vault-tiktok-user"
                type="text"
                value={tiktokUsername}
                onChange={(e) => setTiktokUsername(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
              />
            </div>

            <div>
              <label htmlFor="vault-session-token" className="block text-xs font-medium text-slate-700 mb-1">
                Mã phiên đăng nhập (Session Token — lưu mã hóa AES-256)
              </label>
              <div className="relative">
                <input
                  id="vault-session-token"
                  type={revealToken ? 'text' : 'password'}
                  value={sessionToken}
                  onChange={(e) => setSessionToken(e.target.value)}
                  className="w-full pl-3 pr-10 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                />
                <button
                  type="button"
                  onClick={() => setRevealToken((v) => !v)}
                  aria-label={revealToken ? 'Ẩn mã phiên đăng nhập' : 'Hiện mã phiên đăng nhập'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-900"
                >
                  {revealToken ? (
                    <EyeOff className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Eye className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="vault-recipient" className="block text-xs font-medium text-slate-700 mb-1">
                Họ tên người nhận COD
              </label>
              <input
                id="vault-recipient"
                type="text"
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
              />
            </div>

            <div>
              <label htmlFor="vault-phone" className="block text-xs font-medium text-slate-700 mb-1">
                Số điện thoại nhận hàng
              </label>
              <input
                id="vault-phone"
                type="tel"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
              />
            </div>

            <div>
              <label htmlFor="vault-address" className="block text-xs font-medium text-slate-700 mb-1">
                Địa chỉ giao hàng mặc định (Pre-warm)
              </label>
              <input
                id="vault-address"
                type="text"
                value={shippingAddress}
                onChange={(e) => setShippingAddress(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
              />
            </div>

            <div>
              <label htmlFor="vault-district" className="block text-xs font-medium text-slate-700 mb-1">
                Quận / Huyện, Tỉnh / Thành phố
              </label>
              <input
                id="vault-district"
                type="text"
                value={districtCity}
                onChange={(e) => setDistrictCity(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
              />
            </div>

            <div>
              <label htmlFor="vault-carrier" className="block text-xs font-medium text-slate-700 mb-1">
                Đơn vị vận chuyển ưu tiên
              </label>
              <select
                id="vault-carrier"
                value={preferredCarrier}
                onChange={(e) => setPreferredCarrier(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:border-slate-900"
              >
                <option value="Giao Hàng Nhanh (GHN Express)">Giao Hàng Nhanh (GHN Express)</option>
                <option value="J&T Express (Ưu tiên giao nhanh)">J&amp;T Express (Ưu tiên giao nhanh)</option>
                <option value="Viettel Post Tiêu Chuẩn">Viettel Post Tiêu Chuẩn</option>
                <option value="SPX Express">SPX Express</option>
              </select>
            </div>

            <div>
              <label htmlFor="vault-new-pin" className="block text-xs font-medium text-slate-700 mb-1">
                Đổi mã PIN két (để trống nếu giữ nguyên)
              </label>
              <input
                id="vault-new-pin"
                type="password"
                inputMode="numeric"
                value={newPin}
                onChange={(e) => setNewPin(e.target.value)}
                placeholder="Ít nhất 4 ký tự"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
              />
            </div>
          </div>

          {saveError && (
            <p role="alert" className="text-xs font-medium text-rose-600">
              {saveError}
            </p>
          )}
          {saveMessage && (
            <p role="status" className="text-xs font-medium text-emerald-700">
              {saveMessage}
            </p>
          )}

          <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg whitespace-nowrap"
            >
              {saving ? 'Đang mã hóa & lưu...' : 'Mã hóa & lưu thông tin'}
            </button>

            <button
              type="button"
              onClick={() => void onResetVault()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50 border border-rose-200 rounded-lg whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Khôi phục két mẫu</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
