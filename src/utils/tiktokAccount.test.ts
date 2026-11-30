import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeHandleCompare, parseTikTokAccountInput } from './tiktokAccount';

test('parseTikTokAccountInput accepts @handle and bare username', () => {
  const a = parseTikTokAccountInput('@MinhAnh.Deals');
  assert.equal(a.valid, true);
  assert.equal(a.handle, '@minhanh.deals');
  assert.equal(a.profileUrl, 'https://www.tiktok.com/@minhanh.deals');

  const b = parseTikTokAccountInput('hoang_nam99');
  assert.equal(b.valid, true);
  assert.equal(b.handle, '@hoang_nam99');
});

test('parseTikTokAccountInput extracts @handle from official tiktok.com profile URLs', () => {
  const res = parseTikTokAccountInput('https://www.tiktok.com/@NgocMai.SanQua?lang=vi-VN');
  assert.equal(res.valid, true);
  assert.equal(res.username, 'ngocmai.sanqua');
  assert.equal(res.handle, '@ngocmai.sanqua');
});

test('parseTikTokAccountInput rejects non-TikTok domains, javascript URLs, and malformed handles', () => {
  const evilHost = parseTikTokAccountInput('https://evil.example.com/@ngocmai');
  assert.equal(evilHost.valid, false);
  assert.match(evilHost.error ?? '', /tiktok\.com/i);

  const jsScheme = parseTikTokAccountInput('javascript:alert(1)');
  assert.equal(jsScheme.valid, false);

  const trailingDot = parseTikTokAccountInput('@baduser.');
  assert.equal(trailingDot.valid, false);

  const empty = parseTikTokAccountInput('   ');
  assert.equal(empty.valid, false);
});

test('normalizeHandleCompare compares handles case-insensitively without @', () => {
  assert.equal(normalizeHandleCompare('@ShopMall.VN'), 'shopmall.vn');
  assert.equal(normalizeHandleCompare('shopmall.vn'), 'shopmall.vn');
});
