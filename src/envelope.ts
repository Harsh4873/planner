export interface Envelope {
  v: 1;
  alg: 'AES-256-GCM';
  kdf: 'PBKDF2-SHA256';
  iter: number;
  salt: string;
  iv: string;
  ct: string;
}

export class WrongPassphraseError extends Error {
  constructor() {
    super('That passphrase does not unlock this data.');
    this.name = 'WrongPassphraseError';
  }
}

const MIN_ITER = 310_000;
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const keys = new Map<string, Promise<CryptoKey>>();

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(value: unknown): Uint8Array {
  if (typeof value !== 'string' || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    throw new Error('Invalid envelope base64.');
  }
  try {
    return Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
  } catch {
    throw new Error('Invalid envelope base64.');
  }
}

function validated(input: unknown): { envelope: Envelope; salt: Uint8Array; iv: Uint8Array; ct: Uint8Array } {
  if (!input || typeof input !== 'object') throw new Error('Invalid encrypted envelope.');
  const e = input as Record<string, unknown>;
  if (e.v !== 1 || e.alg !== 'AES-256-GCM' || e.kdf !== 'PBKDF2-SHA256' || !Number.isSafeInteger(e.iter) || (e.iter as number) < MIN_ITER) {
    throw new Error('Unsupported encrypted envelope.');
  }
  const salt = fromBase64(e.salt);
  const iv = fromBase64(e.iv);
  const ct = fromBase64(e.ct);
  if (salt.length !== 16 || iv.length !== 12 || ct.length < 16) throw new Error('Invalid encrypted envelope lengths.');
  return { envelope: e as unknown as Envelope, salt, iv, ct };
}

async function keyFor(passphrase: string, salt: Uint8Array, iter: number): Promise<CryptoKey> {
  const cacheKey = JSON.stringify([passphrase, toBase64(salt), iter]);
  let key = keys.get(cacheKey);
  if (!key) {
    key = (async () => {
      const material = await globalThis.crypto.subtle.importKey('raw', encoder.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
      return globalThis.crypto.subtle.deriveKey(
        { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: iter },
        material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
      );
    })();
    keys.set(cacheKey, key);
    key.catch(() => keys.delete(cacheKey));
  }
  return key;
}

export function clearDerivedKeys(): void { keys.clear(); }

export async function encryptJson(value: unknown, passphrase: string, opts: { iter?: number } = {}): Promise<Envelope> {
  const iter = opts.iter ?? MIN_ITER;
  if (!Number.isSafeInteger(iter) || iter < MIN_ITER) throw new Error('PBKDF2 iteration count is too low.');
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await keyFor(passphrase, salt, iter);
  const plaintext = encoder.encode(JSON.stringify(value));
  const ct = new Uint8Array(await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, plaintext));
  return { v: 1, alg: 'AES-256-GCM', kdf: 'PBKDF2-SHA256', iter, salt: toBase64(salt), iv: toBase64(iv), ct: toBase64(ct) };
}

export async function decryptJson(envelope: unknown, passphrase: string): Promise<unknown> {
  const { envelope: e, salt, iv, ct } = validated(envelope);
  const key = await keyFor(passphrase, salt, e.iter);
  let plaintext: ArrayBuffer;
  try {
    plaintext = await globalThis.crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, ct as BufferSource);
  } catch {
    throw new WrongPassphraseError();
  }
  return JSON.parse(decoder.decode(plaintext));
}
