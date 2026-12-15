import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WrongPassphraseError } from './envelope.ts';

const secret = 'throwaway-writer-passphrase';
const wrong = 'different-throwaway-passphrase';
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const script = join(repoRoot, 'scripts', 'planner-write.mjs');
// @ts-expect-error The command is a JavaScript module.
const { runPlanner, defaultDataDir } = await import('../scripts/planner-write.mjs');
const args = (date = '2099-01-01', json = '{"meals":[{"name":"Fake meal","kcal":400}]}') =>
  ['write', '--date', date, '--section', 'food', '--json', json];

async function withTemp(action: (dir: string, output: { value: string; write: (text: string) => boolean }) => Promise<void>) {
  const dir = await mkdtemp(join(tmpdir(), 'planner-writer-'));
  process.env.PLANNER_DATA_DIR = dir;
  process.env.PLANNER_PASSPHRASE = secret;
  const output = { value: '', write(text: string) { this.value += text; return true; } };
  try {
    await action(dir, output);
    assert.ok(!output.value.includes(secret));
    assert.ok(!output.value.includes(wrong));
  } finally {
    delete process.env.PLANNER_DATA_DIR;
    delete process.env.PLANNER_PASSPHRASE;
    await rm(dir, { recursive: true, force: true });
  }
}

test('write and read a day', async () => withTemp(async (dir, output) => {
  await runPlanner(args(), output);
  output.value = '';
  await runPlanner(['read', '--date', '2099-01-01'], output);
  assert.equal(JSON.parse(output.value).food.meals[0].name, 'Fake meal');
  assert.deepEqual((await readdir(join(dir, 'days'))), ['2099-01-01.json.enc']);
}));

test('--merge appends meal arrays', async () => withTemp(async (_dir, output) => {
  await runPlanner(args(), output);
  await runPlanner([...args('2099-01-01', '{"meals":[{"name":"Another fake meal"}]}'), '--merge'], output);
  output.value = '';
  await runPlanner(['read', '--date', '2099-01-01'], output);
  assert.deepEqual(JSON.parse(output.value).food.meals.map((meal: { name: string }) => meal.name),
    ['Fake meal', 'Another fake meal']);
}));

test('list shows indexed dates', async () => withTemp(async (_dir, output) => {
  await runPlanner(args(), output);
  output.value = '';
  await runPlanner(['list'], output);
  assert.equal(output.value.trim(), '2099-01-01');
}));

test('wrong passphrase on an existing date leaves the file unchanged', async () => withTemp(async (dir, output) => {
  await runPlanner(args(), output);
  const path = join(dir, 'days', '2099-01-01.json.enc');
  const before = await readFile(path, 'utf8');
  process.env.PLANNER_PASSPHRASE = wrong;
  await assert.rejects(runPlanner(args(), output), WrongPassphraseError);
  assert.equal(await readFile(path, 'utf8'), before);
}));

test('wrong passphrase on a new date writes nothing', async () => withTemp(async (dir, output) => {
  await runPlanner(args(), output);
  const indexBefore = await readFile(join(dir, 'index.json'), 'utf8');
  const oldBefore = await readFile(join(dir, 'days', '2099-01-01.json.enc'), 'utf8');
  process.env.PLANNER_PASSPHRASE = wrong;
  await assert.rejects(runPlanner(args('2099-01-02'), output),
    { message: 'Wrong passphrase for existing day files.' });
  assert.deepEqual(await readdir(join(dir, 'days')), ['2099-01-01.json.enc']);
  assert.equal(await readFile(join(dir, 'index.json'), 'utf8'), indexBefore);
  assert.equal(await readFile(join(dir, 'days', '2099-01-01.json.enc'), 'utf8'), oldBefore);
}));

test('CLI reports exit code 1 for a new date with a wrong passphrase', async () => withTemp(async (dir, output) => {
  await runPlanner(args(), output);
  const oldArgv = process.argv;
  const oldExitCode = process.exitCode;
  const oldWrite = process.stderr.write;
  let errorOutput = '';
  process.env.PLANNER_PASSPHRASE = wrong;
  process.argv = [process.execPath, script, ...args('2099-01-02')];
  process.stderr.write = ((chunk: string | Uint8Array) => {
    errorOutput += String(chunk);
    return true;
  }) as typeof process.stderr.write;
  try {
    // Import a fresh copy to exercise the direct command entry point.
    // @ts-expect-error The command is a JavaScript module.
    await import('../scripts/planner-write.mjs?cli-wrong-new-day');
    assert.equal(process.exitCode, 1);
    assert.match(errorOutput, /Wrong passphrase for existing day files\./);
    assert.ok(!errorOutput.includes(secret) && !errorOutput.includes(wrong));
    assert.deepEqual(await readdir(join(dir, 'days')), ['2099-01-01.json.enc']);
  } finally {
    process.argv = oldArgv;
    process.exitCode = oldExitCode;
    process.stderr.write = oldWrite;
  }
}));

test('writer leaves no plaintext day file on disk', async () => withTemp(async (dir, output) => {
  await runPlanner(args(), output);
  assert.deepEqual((await readdir(dir)).sort(), ['days', 'index.json']);
  assert.deepEqual(await readdir(join(dir, 'days')), ['2099-01-01.json.enc']);
  assert.ok(!(await readFile(join(dir, 'days', '2099-01-01.json.enc'), 'utf8')).includes('Fake meal'));
}));

test('help lists commands and passphrase sources without exposing a value', async () => withTemp(async (_dir, output) => {
  await runPlanner([], output);
  assert.match(output.value, /write.*--date/);
  assert.match(output.value, /PLANNER_PASSPHRASE_FILE/);
  assert.match(output.value, /\/home\/box\/\.config\/planner\/passphrase/);
  output.value = '';
  await runPlanner(['--help'], output);
  assert.match(output.value, /Commands:/);
}));

test('default data directory resolves from the repository', async () => withTemp(async (_dir, output) => {
  assert.equal(defaultDataDir, join(repoRoot, 'public', 'data'));
  await runPlanner(['--help'], output);
  assert.match(output.value, /public\/data/);
}));
