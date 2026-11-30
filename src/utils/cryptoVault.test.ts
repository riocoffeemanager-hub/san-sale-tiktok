import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decryptVaultProfile,
  encryptVaultProfile,
  maskPhoneNumber,
  maskSecretToken,
} from './cryptoVault';
import type { VaultAccountProfile } from '../types/sniper';

const sampleProfile: VaultAccountProfile = {
  tiktokUsername: '@minhanh.sanlive',
  sessionToken: 'ttk_live_session_9a8f7c6b5d4e3f2a1b',
  recipientName: 'Nguyễn Minh Anh',
  phoneNumber: '0912345678',
  shippingAddress: '48 Nguyễn Thị Minh Khai, Phường Bến Nghé',
  districtCity: 'Quận 1, TP. Hồ Chí Minh',
  preferredCarrier: 'J&T Express (Ưu tiên giao nhanh)',
  updatedAt: '2026-11-29T19:00:00.000Z',
};

test('encryptVaultProfile and decryptVaultProfile perform AES-256-GCM round-trip', async () => {
  const encrypted = await encryptVaultProfile(sampleProfile, '246810');
  assert.equal(encrypted.algorithm, 'AES-GCM');
  assert.equal(encrypted.kdf, 'PBKDF2-SHA256');
  assert.ok(!encrypted.ciphertextBase64.includes('0912345678'));
  assert.ok(!encrypted.ciphertextBase64.includes('ttk_live_session'));

  const decrypted = await decryptVaultProfile(encrypted, '246810');
  assert.deepEqual(decrypted, sampleProfile);
});

test('decryptVaultProfile rejects incorrect PIN', async () => {
  const encrypted = await encryptVaultProfile(sampleProfile, '246810');
  await assert.rejects(() => decryptVaultProfile(encrypted, '999999'), /không chính xác/i);
});

test('encryptVaultProfile uses unique random salt and IV for every encryption', async () => {
  const first = await encryptVaultProfile(sampleProfile, '246810');
  const second = await encryptVaultProfile(sampleProfile, '246810');
  assert.notEqual(first.saltBase64, second.saltBase64);
  assert.notEqual(first.ivBase64, second.ivBase64);
  assert.notEqual(first.ciphertextBase64, second.ciphertextBase64);
});

test('masking helpers hide sensitive digits and session tokens', () => {
  assert.equal(maskSecretToken('ttk_live_session_9a8f7c6b5d4e3f2a1b'), 'ttk_li••••••••2a1b');
  assert.equal(maskPhoneNumber('0912345678'), '091••••678');
});
