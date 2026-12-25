import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getGeminiErrorMessage,
  isSafePublicUrl,
  isValidSector,
  readJsonBody,
  safeParseJsonObject,
} from './apiUtils.ts';

test('isSafePublicUrl allows public http/https URLs and blocks private/loopback/encoded targets', () => {
  assert.equal(isSafePublicUrl('https://www.bbc.co.uk/news/world'), true);
  assert.equal(isSafePublicUrl('http://news.un.org/en/'), true);

  assert.equal(isSafePublicUrl('file:///etc/passwd'), false);
  assert.equal(isSafePublicUrl('http://user:pass@example.com'), false);
  assert.equal(isSafePublicUrl('http://localhost:3000/api'), false);
  assert.equal(isSafePublicUrl('http://127.0.0.1/admin'), false);
  assert.equal(isSafePublicUrl('http://169.254.169.254/latest/meta-data/'), false);
  assert.equal(isSafePublicUrl('http://10.0.0.5/internal'), false);
  assert.equal(isSafePublicUrl('http://172.16.0.1/internal'), false);
  assert.equal(isSafePublicUrl('http://192.168.1.1/router'), false);
  assert.equal(isSafePublicUrl('http://100.64.0.1/cgnat'), false);
  assert.equal(isSafePublicUrl('http://[::1]/'), false);
  assert.equal(isSafePublicUrl('http://[::ffff:127.0.0.1]/'), false);
  assert.equal(isSafePublicUrl('http://[::ffff:7f00:1]/'), false);
  assert.equal(isSafePublicUrl('http://2130706433/'), false);
  assert.equal(isSafePublicUrl('http://0x7f000001/'), false);
});

test('safeParseJsonObject strips markdown fences', () => {
  assert.deepEqual(safeParseJsonObject<{ ok: boolean }>('```json\n{"ok":true}\n```'), { ok: true });
  assert.deepEqual(safeParseJsonObject<{ count: number }>('{"count":3}'), { count: 3 });
});

test('isValidSector validates all six sectors only', () => {
  assert.equal(isValidSector('economy'), true);
  assert.equal(isValidSector('livelihood'), true);
  assert.equal(isValidSector('society'), true);
  assert.equal(isValidSector('tech'), true);
  assert.equal(isValidSector('agriculture'), true);
  assert.equal(isValidSector('energy'), true);
  assert.equal(isValidSector('sports'), false);
  assert.equal(isValidSector(null), false);
});

test('readJsonBody parses valid JSON objects and rejects invalid payloads', async () => {
  const validReq = new Request('https://example.com/api/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: 'inflation' }),
  });
  const okRes = await readJsonBody<{ text: string }>(validReq);
  assert.equal(okRes.ok, true);
  if (okRes.ok) {
    assert.equal(okRes.data.text, 'inflation');
  }

  const badReq = new Request('https://example.com/api/test', {
    method: 'POST',
    body: '{broken-json',
  });
  const badRes = await readJsonBody(badReq);
  assert.equal(badRes.ok, false);
  if (!badRes.ok) {
    assert.equal(badRes.response.status, 400);
  }
});

test('getGeminiErrorMessage maps API errors to Cloudflare Worker guidance', () => {
  const invalid = getGeminiErrorMessage(new Error('API_KEY_INVALID'));
  assert.equal(invalid.status, 400);
  assert.match(invalid.message, /Cloudflare Worker/);

  const quota = getGeminiErrorMessage(new Error('429 RESOURCE_EXHAUSTED'));
  assert.equal(quota.status, 429);
});
