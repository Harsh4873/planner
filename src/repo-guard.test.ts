import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readdir, readFile } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDate } from './dates.ts';

const root = resolve(fileURLToPath(new URL('../public/data/', import.meta.url)));

async function filesIn(dir: string): Promise<string[]> {
  const files: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...await filesIn(path));
    else files.push(relative(root, path).split(sep).join('/'));
  }
  return files;
}

test('published data contains only the index and encrypted day files', async () => {
  for (const file of await filesIn(root)) {
    assert.match(file, /^(?:index\.json|days\/\d{4}-\d{2}-\d{2}\.json\.enc)$/);
  }
});

test('index contains only version and valid dates', async () => {
  const index: unknown = JSON.parse(await readFile(join(root, 'index.json'), 'utf8'));
  assert.equal(typeof index, 'object');
  assert.deepEqual(Object.keys(index as object).sort(), ['dates', 'v']);
  const value = index as { v: unknown; dates: unknown };
  assert.equal(value.v, 1);
  assert.ok(Array.isArray(value.dates));
  assert.ok(value.dates.every(isDate));
  assert.equal(new Set(value.dates).size, value.dates.length);
});

test('every encrypted day has a valid indexed envelope', async () => {
  const index = JSON.parse(await readFile(join(root, 'index.json'), 'utf8')) as { dates: string[] };
  for (const file of (await filesIn(root)).filter((name) => name.startsWith('days/'))) {
    const date = file.slice('days/'.length, -'.json.enc'.length);
    assert.ok(index.dates.includes(date), `${date} is missing from the index`);
    const envelope: unknown = JSON.parse(await readFile(join(root, file), 'utf8'));
    assert.ok(envelope && typeof envelope === 'object');
    const e = envelope as Record<string, unknown>;
    assert.deepEqual(Object.keys(e).sort(), ['alg', 'ct', 'iter', 'iv', 'kdf', 'salt', 'v']);
    assert.equal(e.v, 1);
    assert.equal(e.alg, 'AES-256-GCM');
    assert.equal(e.kdf, 'PBKDF2-SHA256');
    assert.ok(Number.isSafeInteger(e.iter) && (e.iter as number) >= 310_000);
    for (const [field, length] of [['salt', 16], ['iv', 12], ['ct', 16]] as const) {
      assert.equal(typeof e[field], 'string');
      assert.match(e[field] as string, /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/);
      const bytes = Buffer.from(e[field] as string, 'base64');
      assert.ok(field === 'ct' ? bytes.length >= length : bytes.length === length);
    }
  }
});
