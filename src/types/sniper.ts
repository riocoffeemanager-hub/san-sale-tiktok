export type DealVerdict = 'real_deal' | 'fair' | 'fake_sale';

export type PaymentMethod = 'COD' | 'TIKTOK_PAY' | 'MOMO';

export type NavSection =
  | 'live'
  | 'real_checkout'
  | 'accounts'
  | 'speed'
  | 'verifier'
  | 'orders'
  | 'vault';

export type TikTokLinkMethod = 'oauth' | 'encrypted_session';

export interface RealCheckoutTarget {
  id: string;
  title: string;
  rawUrl: string;
  canonicalUrl: string;
  urlKind: 'product' | 'live' | 'shortlink';
  productId?: string;
  shopHandle?: string;
  category: string;
  skuKeyword: string;
  quantity: number;
  maxPriceVnd: number;
  listedOriginalPrice: number;
  realMarketPrice: number;
  dropTime: string;
  buyerNote: string;
  status: 'armed' | 'launched' | 'completed';
  createdAt: string;
}

export interface LinkedTikTokAccount {
  id: string;
  handle: string;
  profileUrl: string;
  displayLabel: string;
  contactInfo: string;
  sessionToken: string;
  codRecipientName: string;
  codPhone: string;
  codAddress: string;
  linkMethod: TikTokLinkMethod;
  verified: boolean;
  linkedAt: string;
}

export interface LiveChannel {
  id: string;
  shopName: string;
  handle: string;
  category: string;
  viewers: number;
  isWatching: boolean;
  trustScore: number;
}

export interface DealSourceLink {
  title: string;
  uri: string;
}

export interface LiveDeal {
  id: string;
  channelId: string;
  shopName: string;
  shopHandle: string;
  title: string;
  category: string;
  imageUrl?: string;
  productUrl?: string;
  sourceLinks?: DealSourceLink[];
  dataOrigin?: 'live_bridge' | 'web_scan' | 'manual_check';
  livePrice: number;
  listedOriginalPrice: number;
  realMarketPrice: number;
  shippingFee: number;
  marketSources: string[];
  stockRemaining: number;
  stockTotal: number;
  expiresInSec: number;
  droppedAt: string;
  sniped: boolean;
}

export interface DealAnalysis {
  isGift: boolean;
  giftSignals: string[];
  claimedDiscountPct: number;
  realDiscountPct: number;
  priceInflationPct: number;
  isInflatedListPrice: boolean;
  effectiveTotalCost: number;
  realSavingsVnd: number;
  verdict: DealVerdict;
  verdictLabel: string;
  shortVerdictLabel: string;
  reasons: string[];
}

export interface SniperSettings {
  autoCheckoutEnabled: boolean;
  defaultPaymentMethod: PaymentMethod;
  preferCodForGifts: boolean;
  autoSnipeGiftOnly: boolean;
  minRealDiscountPct: number;
  maxAutoOrderBudget: number;
  blockFakeSales: boolean;
  prewarmAddressAndCarrier: boolean;
  skipUpsellDialogs: boolean;
  autoApplyFreeship: boolean;
  keepAliveSession: boolean;
  soundAlertEnabled: boolean;
  autoLockMinutes: number;
}

export type FreeformSnipeMode = 'tri_an_only' | 'freeform_any';

export interface FreeformSnipeConfig {
  enabled: boolean;
  mode: FreeformSnipeMode;
  maxPriceVnd: number;
  maxOrdersPerSession: number;
  preferCod: boolean;
  autoSubmitOrder: boolean;
  updatedAt: string;
}

export interface OrderRecord {
  id: string;
  dealId: string;
  title: string;
  shopName: string;
  tiktokAccountHandle?: string;
  isGift: boolean;
  livePrice: number;
  realMarketPrice: number;
  realSavingsVnd: number;
  paymentMethod: PaymentMethod;
  checkoutLatencyMs: number;
  mode: 'auto' | 'manual';
  status: 'confirmed' | 'blocked_fake' | 'out_of_stock';
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  kind: 'deal' | 'order' | 'warning' | 'security';
  dealId?: string;
  createdAt: string;
}

export interface VaultAccountProfile {
  tiktokUsername: string;
  sessionToken: string;
  recipientName: string;
  phoneNumber: string;
  shippingAddress: string;
  districtCity: string;
  preferredCarrier: string;
  updatedAt: string;
  linkedAccounts?: LinkedTikTokAccount[];
  activeAccountId?: string;
}

export interface EncryptedVaultPayload {
  version: 1;
  algorithm: 'AES-GCM';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  saltBase64: string;
  ivBase64: string;
  ciphertextBase64: string;
  updatedAt: string;
}

export interface MarketBenchmark {
  id: string;
  productName: string;
  category: string;
  medianMarketPrice: number;
  lowest30dPrice: number;
  highest30dPrice: number;
  sources: string[];
  updatedLabel: string;
}
