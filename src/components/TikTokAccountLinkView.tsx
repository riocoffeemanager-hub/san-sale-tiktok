import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Link2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import type { LinkedTikTokAccount, VaultAccountProfile } from '../types/sniper';
import { maskPhoneNumber, maskSecretToken } from '../utils/cryptoVault';
import { normalizeHandleCompare, parseTikTokAccountInput } from '../utils/tiktokAccount';

interface OAuthStatusResponse {
  oauthConfigured: boolean;
  redirectUri: string;
  connectedAccount: {
    openId: string;
    username: string;
    displayName: string;
    avatarUrl?: string;
    linkedAt: string;
    expectedHandleMatched: boolean;
  } | null;
}

interface VerifyHandleResponse {
  valid: boolean;
  handle?: string;
  username?: string;
  profileUrl?: string;
  publicDisplayName?: string | null;
  publicProfileChecked?: boolean;
  error?: string;
}

interface TikTokAccountLinkViewProps {
  vaultUnlocked: boolean;
  decryptedProfile: VaultAccountProfile | null;
  linkedAccounts: LinkedTikTokAccount[];
  activeAccountId: string;
  oauthBearerToken: string | null;
  onSetOAuthBearerToken: (token: string | null) => void;
  onAddLinkedAccount: (account: LinkedTikTokAccount, makeActive: boolean) => Promise<void>;
  onSelectActiveAccount: (accountId: string) => Promise<void>;
  onRemoveLinkedAccount: (accountId: string) => Promise<void>;
  onGoToVault: () => void;
  onNotify: (title: string, message: string, kind: 'deal' | 'order' | 'warning' | 'security') => void;
}

export function TikTokAccountLinkView({
  vaultUnlocked,
  decryptedProfile,
  linkedAccounts,
  activeAccountId,
  oauthBearerToken,
  onSetOAuthBearerToken,
  onAddLinkedAccount,
  onSelectActiveAccount,
  onRemoveLinkedAccount,
  onGoToVault,
  onNotify,
}: TikTokAccountLinkViewProps) {
  const [accountInput, setAccountInput] = useState('');
  const [displayLabel, setDisplayLabel] = useState('');
  const [contactInfo, setContactInfo] = useState('');
  const [sessionToken, setSessionToken] = useState('');
  const [useVaultAddress, setUseVaultAddress] = useState(true);
  const [codRecipientName, setCodRecipientName] = useState('');
  const [codPhone, setCodPhone] = useState('');
  const [codAddress, setCodAddress] = useState('');
  const [makePrimaryOnLink, setMakePrimaryOnLink] = useState(true);

  const [verifyingHandle, setVerifyingHandle] = useState(false);
  const [verifiedInfo, setVerifiedInfo] = useState<{
    handle: string;
    profileUrl: string;
    publicDisplayName: string | null;
    publicProfileChecked: boolean;
  } | null>(null);

  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [oauthStatus, setOAuthStatus] = useState<OAuthStatusResponse | null>(null);
  const [oauthBusy, setOAuthBusy] = useState(false);
  const [oauthFeedback, setOAuthFeedback] = useState('');

  // Load server OAuth readiness & current OAuth session
  useEffect(() => {
    let cancelled = false;
    async function fetchStatus() {
      try {
        const headers: Record<string, string> = {};
        if (oauthBearerToken) {
          headers.Authorization = `Bearer ${oauthBearerToken}`;
        }
        const resp = await fetch('/api/tiktok/status', { headers });
        if (!resp.ok) return;
        const data = (await resp.json()) as OAuthStatusResponse;
        if (!cancelled) {
          setOAuthStatus(data);
        }
      } catch {
        // Ignore transient dev startup errors
      }
    }
    void fetchStatus();
    return () => {
      cancelled = true;
    };
  }, [oauthBearerToken]);

  // Listen for OAuth 2.0 popup postMessage callback
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const origin = event.origin;
      const isTrustedOrigin =
        origin === window.location.origin ||
        origin.endsWith('.run.app') ||
        origin.includes('localhost');
      if (!isTrustedOrigin) return;

      const payload = event.data as
        | {
            type?: string;
            sessionToken?: string;
            error?: string;
            account?: {
              openId: string;
              username: string;
              displayName: string;
              linkedAt: string;
              expectedHandleMatched: boolean;
            };
          }
        | undefined;

      if (!payload?.type) return;

      if (payload.type === 'TIKTOK_OAUTH_ERROR') {
        setOAuthBusy(false);
        setOAuthFeedback(payload.error || 'Liên kết TikTok OAuth không thành công.');
        return;
      }

      if (payload.type === 'TIKTOK_OAUTH_SUCCESS' && payload.account && payload.sessionToken) {
        setOAuthBusy(false);
        onSetOAuthBearerToken(payload.sessionToken);

        const acct = payload.account;
        const defaultCodName = decryptedProfile?.recipientName || acct.displayName;
        const defaultCodPhone = decryptedProfile?.phoneNumber || '';
        const defaultCodAddr = decryptedProfile
          ? `${decryptedProfile.shippingAddress}, ${decryptedProfile.districtCity}`
          : '';

        const newLinked: LinkedTikTokAccount = {
          id: `acc-oauth-${Date.now()}`,
          handle: acct.username,
          profileUrl: `https://www.tiktok.com/${acct.username}`,
          displayLabel: displayLabel.trim() || `${acct.displayName} (OAuth 2.0)`,
          contactInfo: contactInfo.trim() || acct.username,
          sessionToken: `oauth_server_session_${acct.openId.slice(0, 8)}`,
          codRecipientName: useVaultAddress ? defaultCodName : codRecipientName.trim() || defaultCodName,
          codPhone: useVaultAddress ? defaultCodPhone : codPhone.trim() || defaultCodPhone,
          codAddress: useVaultAddress ? defaultCodAddr : codAddress.trim() || defaultCodAddr,
          linkMethod: 'oauth',
          verified: true,
          linkedAt: acct.linkedAt,
        };

        void onAddLinkedAccount(newLinked, true).then(() => {
          setOAuthFeedback(
            acct.expectedHandleMatched
              ? `Đã liên kết chính thức với tài khoản ${acct.username} qua TikTok OAuth 2.0.`
              : `Đã liên kết ${acct.username} qua OAuth (lưu ý: khác với ID dự kiến nhập trước đó).`
          );
          onNotify(
            `Liên kết OAuth thành công: ${acct.username}`,
            'Tài khoản TikTok chỉ định đã sẵn sàng chốt đơn COD.',
            'security'
          );
        });
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [
    codAddress,
    codPhone,
    codRecipientName,
    contactInfo,
    decryptedProfile,
    displayLabel,
    onAddLinkedAccount,
    onNotify,
    onSetOAuthBearerToken,
    useVaultAddress,
  ]);

  const handleVerifyAccount = async () => {
    setFormError('');
    setFormSuccess('');
    const localParse = parseTikTokAccountInput(accountInput);
    if (!localParse.valid) {
      setVerifiedInfo(null);
      setFormError(localParse.error || 'ID TikTok không hợp lệ.');
      return;
    }

    setVerifyingHandle(true);
    try {
      const resp = await fetch('/api/tiktok/verify-handle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input: accountInput }),
      });
      const data = (await resp.json()) as VerifyHandleResponse;
      if (!resp.ok || !data.valid || !data.handle || !data.profileUrl) {
        setVerifiedInfo(null);
        setFormError(data.error || 'Không thể xác minh ID tài khoản TikTok.');
        return;
      }

      setAccountInput(data.handle);
      setVerifiedInfo({
        handle: data.handle,
        profileUrl: data.profileUrl,
        publicDisplayName: data.publicDisplayName ?? null,
        publicProfileChecked: Boolean(data.publicProfileChecked),
      });
      if (!displayLabel.trim() && data.publicDisplayName) {
        setDisplayLabel(data.publicDisplayName);
      }
    } catch {
      // Fallback to verified local parse if API momentarily unreachable
      setAccountInput(localParse.handle);
      setVerifiedInfo({
        handle: localParse.handle,
        profileUrl: localParse.profileUrl,
        publicDisplayName: null,
        publicProfileChecked: false,
      });
    } finally {
      setVerifyingHandle(false);
    }
  };

  const handleLaunchTikTokOAuth = async () => {
    setOAuthFeedback('');
    setFormError('');

    let expectedHandleParam = '';
    if (accountInput.trim()) {
      const parsed = parseTikTokAccountInput(accountInput);
      if (!parsed.valid) {
        setFormError(parsed.error || 'ID TikTok chỉ định không hợp lệ.');
        return;
      }
      expectedHandleParam = `?expectedHandle=${encodeURIComponent(parsed.handle)}`;
    }

    setOAuthBusy(true);
    try {
      const resp = await fetch(`/api/tiktok/auth-url${expectedHandleParam}`);
      const data = (await resp.json()) as { url?: string; error?: string };
      if (!resp.ok || !data.url) {
        setOAuthBusy(false);
        setOAuthFeedback(
          data.error ||
            'Chưa cấu hình khóa ứng dụng TikTok OAuth trên máy chủ. Bạn vẫn có thể liên kết trực tiếp bằng phiên mã hóa AES-256.'
        );
        return;
      }

      const popup = window.open(
        data.url,
        'tiktok_oauth_popup',
        'width=580,height=720,noopener=false'
      );
      if (!popup) {
        setOAuthBusy(false);
        setOAuthFeedback('Trình duyệt đã chặn cửa sổ bật lên (popup). Hãy cho phép popup rồi thử lại.');
      }
    } catch {
      setOAuthBusy(false);
      setOAuthFeedback('Không thể khởi tạo liên kết TikTok OAuth vào lúc này.');
    }
  };

  const handleEncryptedBindSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    setFormSuccess('');

    if (!vaultUnlocked) {
      setFormError('Vui lòng mở khóa Két Bảo Mật trước khi liên kết và mã hóa tài khoản TikTok mới.');
      return;
    }

    const parsed = parseTikTokAccountInput(accountInput);
    if (!parsed.valid) {
      setFormError(parsed.error || 'ID TikTok chỉ định không hợp lệ.');
      return;
    }

    const cleanLabel = displayLabel.trim() || `Tài khoản ${parsed.handle}`;
    const cleanContact = contactInfo.trim();
    if (!cleanContact) {
      setFormError('Vui lòng nhập số điện thoại hoặc email gắn với tài khoản TikTok chỉ định.');
      return;
    }

    const finalCodName = useVaultAddress
      ? decryptedProfile?.recipientName || ''
      : codRecipientName.trim();
    const finalCodPhone = useVaultAddress
      ? decryptedProfile?.phoneNumber || ''
      : codPhone.trim();
    const finalCodAddr = useVaultAddress
      ? decryptedProfile
        ? `${decryptedProfile.shippingAddress}, ${decryptedProfile.districtCity}`
        : ''
      : codAddress.trim();

    if (!finalCodName || !finalCodPhone || !finalCodAddr) {
      setFormError('Vui lòng điền đầy đủ họ tên, SĐT và địa chỉ nhận hàng COD cho tài khoản này.');
      return;
    }

    const existingSameHandle = linkedAccounts.find(
      (a) => normalizeHandleCompare(a.handle) === normalizeHandleCompare(parsed.handle)
    );

    const tokenValue =
      sessionToken.trim() ||
      `ttk_bound_${parsed.username}_${Math.random().toString(36).slice(2, 10)}`;

    const newRecord: LinkedTikTokAccount = {
      id: existingSameHandle?.id ?? `acc-${Date.now()}`,
      handle: parsed.handle,
      profileUrl: parsed.profileUrl,
      displayLabel: cleanLabel,
      contactInfo: cleanContact,
      sessionToken: tokenValue,
      codRecipientName: finalCodName,
      codPhone: finalCodPhone,
      codAddress: finalCodAddr,
      linkMethod: 'encrypted_session',
      verified: true,
      linkedAt: new Date().toISOString(),
    };

    setSubmitting(true);
    try {
      await onAddLinkedAccount(newRecord, makePrimaryOnLink);
      setAccountInput('');
      setDisplayLabel('');
      setContactInfo('');
      setSessionToken('');
      setCodRecipientName('');
      setCodPhone('');
      setCodAddress('');
      setVerifiedInfo(null);
      setFormSuccess(
        `Đã liên kết tài khoản ${parsed.handle} và mã hóa toàn bộ thông tin bằng AES-256-GCM.`
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Không thể lưu liên kết tài khoản.');
    } finally {
      setSubmitting(false);
    }
  };

  const activeAccount =
    linkedAccounts.find((a) => a.id === activeAccountId) ?? linkedAccounts[0] ?? null;

  return (
    <div className="space-y-6 max-w-5xl">
      {!vaultUnlocked && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm text-amber-900">
            <Lock className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
            <span>
              Két bảo mật đang khóa. Mở khóa két bằng mã PIN để thêm, sửa hoặc chuyển đổi tài khoản TikTok đã liên kết.
            </span>
          </div>
          <button
            type="button"
            onClick={onGoToVault}
            className="px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md whitespace-nowrap"
          >
            Mở khóa két
          </button>
        </div>
      )}

      {/* Active Designated Account Summary */}
      <section
        aria-label="Tài khoản TikTok đang kích hoạt"
        className="bg-white border border-slate-200 rounded-lg p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
      >
        <div className="space-y-1">
          <div className="text-xs text-slate-500">Tài khoản TikTok chỉ định đang chốt đơn</div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-lg font-bold text-slate-900 font-mono">
              {activeAccount ? activeAccount.handle : 'Chưa chọn tài khoản'}
            </span>
            {activeAccount && (
              <>
                <span className="text-slate-300" aria-hidden="true">
                  ·
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  {activeAccount.linkMethod === 'oauth'
                    ? 'Liên kết TikTok OAuth 2.0'
                    : 'Liên kết phiên mã hóa AES-256'}
                </span>
              </>
            )}
          </div>
          {activeAccount && (
            <p className="text-xs text-slate-600">
              {activeAccount.displayLabel} · Người nhận COD: {activeAccount.codRecipientName} (
              {maskPhoneNumber(activeAccount.codPhone)})
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleLaunchTikTokOAuth()}
            disabled={oauthBusy}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg whitespace-nowrap"
          >
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {oauthBusy ? 'Đang mở TikTok OAuth...' : 'Đăng nhập TikTok OAuth 2.0'}
            </span>
          </button>
        </div>
      </section>

      {oauthFeedback && (
        <div
          role="status"
          className="bg-slate-100 border border-slate-200 rounded-lg px-4 py-3 text-xs text-slate-700 leading-relaxed"
        >
          {oauthFeedback}
        </div>
      )}

      {/* Main Form: Enter Info & Link Designated TikTok Account */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={(e) => void handleEncryptedBindSubmit(e)}
          className="xl:col-span-7 bg-white border border-slate-200 rounded-lg p-5 sm:p-6 space-y-5"
        >
          <div>
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-rose-600" aria-hidden="true" />
              <span>Nhập thông tin &amp; liên kết tài khoản TikTok chỉ định</span>
            </h2>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              Chỉ định chính xác ID hoặc đường dẫn trang cá nhân TikTok bạn muốn dùng để săn quà. Mọi thông tin liên hệ và mã phiên đều được mã hóa cục bộ bằng AES-256-GCM.
            </p>
          </div>

          <div className="space-y-4">
            <div>
              <label
                htmlFor="tiktok-designated-id"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                ID TikTok hoặc link trang cá nhân chỉ định
              </label>
              <div className="flex gap-2">
                <input
                  id="tiktok-designated-id"
                  type="text"
                  value={accountInput}
                  onChange={(e) => {
                    setAccountInput(e.target.value);
                    setVerifiedInfo(null);
                  }}
                  placeholder="VD: @ngocmai.sanqua hoặc https://www.tiktok.com/@ngocmai.sanqua"
                  className="flex-1 min-w-0 px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                />
                <button
                  type="button"
                  onClick={() => void handleVerifyAccount()}
                  disabled={verifyingHandle}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-md whitespace-nowrap shrink-0"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${verifyingHandle ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>{verifyingHandle ? 'Đang kiểm tra...' : 'Kiểm tra ID'}</span>
                </button>
              </div>
              {verifiedInfo && (
                <p className="text-xs text-emerald-700 font-medium mt-1.5 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    Đã chuẩn hóa: <span className="font-mono">{verifiedInfo.handle}</span>
                    {verifiedInfo.publicDisplayName
                      ? ` · Tên công khai: ${verifiedInfo.publicDisplayName}`
                      : ' · Định dạng hợp lệ trên tiktok.com'}
                  </span>
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label
                  htmlFor="tiktok-display-label"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Tên gợi nhớ tài khoản
                </label>
                <input
                  id="tiktok-display-label"
                  type="text"
                  value={displayLabel}
                  onChange={(e) => setDisplayLabel(e.target.value)}
                  placeholder="VD: Nick săn mỹ phẩm giờ vàng"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                />
              </div>

              <div>
                <label
                  htmlFor="tiktok-contact-info"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  SĐT hoặc Email đăng ký TikTok
                </label>
                <input
                  id="tiktok-contact-info"
                  type="text"
                  value={contactInfo}
                  onChange={(e) => setContactInfo(e.target.value)}
                  placeholder="VD: 0987654321 hoặc email@domain.com"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="tiktok-session-token"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Mã phiên đăng nhập TikTok (tùy chọn — lưu mã hóa AES-256)
              </label>
              <input
                id="tiktok-session-token"
                type="password"
                autoComplete="off"
                value={sessionToken}
                onChange={(e) => setSessionToken(e.target.value)}
                placeholder="Dán session_id / cookie phiên hoặc để trống để khởi tạo phiên cục bộ"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
              />
            </div>

            <div className="border-t border-slate-200 pt-4 space-y-3">
              <label className="flex items-start gap-2.5 cursor-pointer text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={useVaultAddress}
                  onChange={(e) => setUseVaultAddress(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-slate-900 rounded"
                />
                <span>
                  <strong className="font-semibold text-slate-900">
                    Dùng chung địa chỉ nhận hàng COD mặc định trong Két Bảo Mật
                  </strong>
                  {decryptedProfile && (
                    <span className="block text-slate-500 mt-0.5">
                      {decryptedProfile.recipientName} · {maskPhoneNumber(decryptedProfile.phoneNumber)} ·{' '}
                      {decryptedProfile.shippingAddress}
                    </span>
                  )}
                </span>
              </label>

              {!useVaultAddress && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label
                      htmlFor="tiktok-cod-name"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Họ tên người nhận COD riêng
                    </label>
                    <input
                      id="tiktok-cod-name"
                      type="text"
                      value={codRecipientName}
                      onChange={(e) => setCodRecipientName(e.target.value)}
                      placeholder="VD: Lê Ngọc Mai"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="tiktok-cod-phone"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      SĐT nhận hàng COD
                    </label>
                    <input
                      id="tiktok-cod-phone"
                      type="tel"
                      value={codPhone}
                      onChange={(e) => setCodPhone(e.target.value)}
                      placeholder="VD: 0987654321"
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="tiktok-cod-address"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Địa chỉ giao hàng COD
                    </label>
                    <input
                      id="tiktok-cod-address"
                      type="text"
                      value={codAddress}
                      onChange={(e) => setCodAddress(e.target.value)}
                      placeholder="VD: 25 Lê Lợi, Phường Bến Nghé, Quận 1, TP. HCM"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                    />
                  </div>
                </div>
              )}

              <label className="flex items-center gap-2.5 cursor-pointer text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={makePrimaryOnLink}
                  onChange={(e) => setMakePrimaryOnLink(e.target.checked)}
                  className="w-4 h-4 accent-rose-600 rounded"
                />
                <span>Chọn ngay làm tài khoản chốt đơn chính sau khi liên kết</span>
              </label>
            </div>
          </div>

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

          <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={submitting || !vaultUnlocked}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 disabled:bg-slate-300 disabled:text-slate-500 rounded-lg whitespace-nowrap"
            >
              <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{submitting ? 'Đang mã hóa & liên kết...' : 'Liên kết & lưu mã hóa'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleLaunchTikTokOAuth()}
              disabled={oauthBusy}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Xác thực qua TikTok OAuth</span>
            </button>
          </div>
        </form>

        {/* Right column: OAuth Configuration Info + Security Guarantee */}
        <aside className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <ShieldCheck className="w-4 h-4 text-emerald-700" aria-hidden="true" />
            <span>Trạng thái cổng TikTok OAuth 2.0</span>
          </div>

          <div className="text-xs text-slate-600 space-y-2.5 leading-relaxed">
            <div className="flex items-center justify-between py-2 border-b border-slate-100">
              <span>Trạng thái máy chủ OAuth</span>
              <span
                className={`font-semibold ${
                  oauthStatus?.oauthConfigured ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {oauthStatus?.oauthConfigured ? 'Đã cấu hình sẵn sàng' : 'Chưa gắn khóa ứng dụng'}
              </span>
            </div>

            <div>
              <div className="text-slate-500 mb-1">Callback Redirect URI (TikTok Developers):</div>
              <div className="font-mono text-[11px] bg-slate-50 border border-slate-200 rounded px-2.5 py-2 break-all text-slate-800">
                {oauthStatus?.redirectUri || `${window.location.origin}/auth/tiktok/callback`}
              </div>
            </div>

            <p className="text-slate-500">
              Cổng đăng nhập sử dụng chuẩn <strong>PKCE S256</strong> và đối chiếu chính xác{' '}
              <strong>ID TikTok chỉ định</strong> sau khi ủy quyền. Khóa ứng dụng nằm hoàn toàn trên biến môi trường máy chủ, không lưu trên trình duyệt.
            </p>
          </div>
        </aside>
      </div>

      {/* Linked Designated Accounts List */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Danh sách tài khoản TikTok đã liên kết ({linkedAccounts.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Chọn tài khoản bạn muốn chỉ định nhận suất quà khi bấm Chốt COD ngay hoặc bật Tự động chốt đơn.
            </p>
          </div>
        </div>

        <div className="divide-y divide-slate-200" data-testid="linked-accounts-list">
          {linkedAccounts.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-medium text-slate-900">Chưa có tài khoản TikTok nào được liên kết</p>
              <p className="text-xs text-slate-500 mt-1">
                Nhập ID TikTok chỉ định ở biểu mẫu phía trên để bắt đầu liên kết.
              </p>
            </div>
          ) : (
            linkedAccounts.map((acc) => {
              const isActive = acc.id === activeAccount?.id;
              return (
                <div
                  key={acc.id}
                  className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/70"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="text-sm font-bold font-mono text-slate-900">
                        {acc.handle}
                      </span>
                      <span className="text-slate-300" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-slate-700 font-medium">{acc.displayLabel}</span>
                      {isActive && (
                        <>
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                            <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                            Đang chọn chốt đơn
                          </span>
                        </>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                      <span>
                        {acc.linkMethod === 'oauth' ? 'TikTok OAuth 2.0' : 'Phiên mã hóa AES-256'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        COD: {acc.codRecipientName} ({maskPhoneNumber(acc.codPhone)})
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">Token: {maskSecretToken(acc.sessionToken)}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {!isActive && (
                      <button
                        type="button"
                        disabled={!vaultUnlocked}
                        onClick={() => void onSelectActiveAccount(acc.id)}
                        aria-label={`Chọn tài khoản ${acc.handle} làm tài khoản chính`}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 rounded-md whitespace-nowrap"
                      >
                        Đặt làm chính
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={!vaultUnlocked || linkedAccounts.length <= 1}
                      onClick={() => void onRemoveLinkedAccount(acc.id)}
                      aria-label={`Hủy liên kết tài khoản ${acc.handle}`}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-rose-700 disabled:opacity-40 border border-slate-200 rounded-md whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Hủy liên kết</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
