import type { EncryptedVaultPayload, VaultAccountProfile } from '../types/sniper';

const PBKDF2_ITERATIONS = 100_000;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesKey(pin: string, salt: Uint8Array): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const keyMaterial = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(pin),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return globalThis.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt.buffer as ArrayBuffer,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptVaultProfile(
  profile: VaultAccountProfile,
  pin: string
): Promise<EncryptedVaultPayload> {
  const cleanPin = pin.trim();
  if (cleanPin.length < 4) {
    throw new Error('Mã PIN bảo mật phải có ít nhất 4 ký tự.');
  }

  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(cleanPin, salt);

  const plaintext = new TextEncoder().encode(JSON.stringify(profile));
  const encryptedBuffer = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
    key,
    plaintext
  );

  return {
    version: 1,
    algorithm: 'AES-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    saltBase64: bytesToBase64(salt),
    ivBase64: bytesToBase64(iv),
    ciphertextBase64: bytesToBase64(new Uint8Array(encryptedBuffer)),
    updatedAt: new Date().toISOString(),
  };
}

export async function decryptVaultProfile(
  payload: EncryptedVaultPayload,
  pin: string
): Promise<VaultAccountProfile> {
  const cleanPin = pin.trim();
  if (!cleanPin) {
    throw new Error('Vui lòng nhập mã PIN để mở khóa két.');
  }

  const salt = base64ToBytes(payload.saltBase64);
  const iv = base64ToBytes(payload.ivBase64);
  const ciphertext = base64ToBytes(payload.ciphertextBase64);
  const key = await deriveAesKey(cleanPin, salt);

  try {
    const decryptedBuffer = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
      key,
      ciphertext.buffer as ArrayBuffer
    );
    const decoded = new TextDecoder().decode(decryptedBuffer);
    return JSON.parse(decoded) as VaultAccountProfile;
  } catch {
    throw new Error('Mã PIN không chính xác hoặc dữ liệu két đã bị thay đổi.');
  }
}

export function maskSecretToken(token: string): string {
  const trimmed = token.trim();
  if (trimmed.length <= 8) {
    return '••••••••';
  }
  return `${trimmed.slice(0, 6)}••••••••${trimmed.slice(-4)}`;
}

export function maskPhoneNumber(phone: string): string {
  const digits = phone.replace(/\s+/g, '');
  if (digits.length < 7) {
    return '•••••••';
  }
  return `${digits.slice(0, 3)}••••${digits.slice(-3)}`;
}
