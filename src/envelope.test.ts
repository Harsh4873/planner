import assert from 'node:assert/strict';
import { test } from 'node:test';
import { webcrypto } from 'node:crypto';
import { decryptJson, encryptJson, WrongPassphraseError } from './envelope.ts';

const secret = 'throwaway-test-passphrase';

test('round trip preserves nested JSON and unicode', async () => {
  const value = { date: '2099-01-01', food: { meals: [{ name: 'Crème 🍋', items: ['茶', '🌟'] }] } };
  assert.deepEqual(await decryptJson(await encryptJson(value, secret), secret), value);
});

test('wrong passphrase raises WrongPassphraseError', async () => {
  const envelope = await encryptJson({ ok: true }, secret);
  await assert.rejects(decryptJson(envelope, 'different-test-value'), WrongPassphraseError);
});

test('tampered ciphertext fails authentication', async () => {
  const envelope = await encryptJson({ ok: true }, secret);
  const bytes = Buffer.from(envelope.ct, 'base64');
  bytes[0] ^= 1;
  await assert.rejects(decryptJson({ ...envelope, ct: bytes.toString('base64') }, secret), WrongPassphraseError);
});

test('iterations below 310000 are rejected for encryption and decryption', async () => {
  await assert.rejects(encryptJson({}, secret, { iter: 309_999 }));
  const envelope = await encryptJson({}, secret);
  await assert.rejects(decryptJson({ ...envelope, iter: 309_999 }, secret));
});

test('each write uses a fresh salt and IV', async () => {
  const a = await encryptJson({ a: 1 }, secret);
  const b = await encryptJson({ a: 1 }, secret);
  assert.notEqual(a.salt, b.salt);
  assert.notEqual(a.iv, b.iv);
  assert.notEqual(a.ct, b.ct);
});

test('envelope is plain JSON with the required fields', async () => {
  const envelope = JSON.parse(JSON.stringify(await encryptJson({ ok: true }, secret)));
  assert.deepEqual(Object.keys(envelope), ['v', 'alg', 'kdf', 'iter', 'salt', 'iv', 'ct']);
  assert.equal(envelope.v, 1);
  assert.equal(envelope.alg, 'AES-256-GCM');
  assert.equal(envelope.kdf, 'PBKDF2-SHA256');
  assert.equal(envelope.iter, 310_000);
  assert.equal(Buffer.from(envelope.salt, 'base64').length, 16);
  assert.equal(Buffer.from(envelope.iv, 'base64').length, 12);
  assert.ok(Buffer.from(envelope.ct, 'base64').length >= 16);
});

test('decrypts an independently built Web Crypto envelope', async () => {
  const salt = Uint8Array.from({ length: 16 }, (_, i) => i);
  const iv = Uint8Array.from({ length: 12 }, (_, i) => i + 16);
  const material = await webcrypto.subtle.importKey('raw', new TextEncoder().encode(secret), 'PBKDF2', false, ['deriveKey']);
  const key = await webcrypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', iterations: 310_000, salt },
    material, { name: 'AES-GCM', length: 256 }, false, ['encrypt'],
  );
  const value = { message: 'Browser-compatible 🌍' };
  const ct = await webcrypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(value)));
  const envelope = {
    v: 1, alg: 'AES-256-GCM', kdf: 'PBKDF2-SHA256', iter: 310_000,
    salt: Buffer.from(salt).toString('base64'), iv: Buffer.from(iv).toString('base64'),
    ct: Buffer.from(ct).toString('base64'),
  };
  assert.deepEqual(await decryptJson(envelope, secret), value);
});
