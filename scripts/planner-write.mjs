import { readFile, writeFile, mkdir, rename, unlink, readdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stdin, stdout, stderr, env } from 'node:process';
import { encryptJson, decryptJson, WrongPassphraseError } from '../src/envelope.ts';
import { normalizeDay, SECTIONS } from '../src/data.ts';
import { isDate } from '../src/dates.ts';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const defaultDataDir = join(repoRoot, 'public', 'data');
const dataDir = () => env.PLANNER_DATA_DIR || defaultDataDir;

const usage = `Usage: npm run planner -- <command> [flags]

Commands:
  write --date YYYY-MM-DD --section SECTION [--json JSON | --file PATH] [--merge]
  read  --date YYYY-MM-DD [--section SECTION]
  list

Sections: ${SECTIONS.join(', ')}
Flags: --date, --section, --json, --file, --merge, --help
Write reads JSON from stdin when --json and --file are omitted.

Environment:
  PLANNER_PASSPHRASE       Passphrase supplied directly
  PLANNER_PASSPHRASE_FILE  Passphrase file path
  PLANNER_DATA_DIR         Data directory (default: ${defaultDataDir})
Default passphrase file: /home/box/.config/planner/passphrase
`;

function argsOf(values) {
  const args = { command: values[0] };
  for (let i = 1; i < values.length; i++) {
    const arg = values[i];
    if (arg === '--merge') args.merge = true;
    else if (['--date', '--section', '--json', '--file'].includes(arg) && values[i + 1] !== undefined) {
      args[arg.slice(2)] = values[++i];
    } else {
      throw new Error(`Unknown or incomplete argument: ${arg}`);
    }
  }
  return args;
}

async function passphrase() {
  if (env.PLANNER_PASSPHRASE !== undefined) return env.PLANNER_PASSPHRASE.replace(/\r?\n$/, '');
  const path = env.PLANNER_PASSPHRASE_FILE || '/home/box/.config/planner/passphrase';
  try {
    return (await readFile(path, 'utf8')).replace(/\r?\n$/, '');
  } catch {
    throw new Error('No planner passphrase available. Set PLANNER_PASSPHRASE or PLANNER_PASSPHRASE_FILE.');
  }
}

async function readStdin() {
  let input = '';
  for await (const chunk of stdin) input += chunk.toString();
  return input;
}

async function existing(date, secret) {
  const path = join(dataDir(), 'days', `${date}.json.enc`);
  let raw;
  try {
    raw = await readFile(path, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  const day = normalizeDay(await decryptJson(JSON.parse(raw), secret));
  if (!day || day.date !== date) throw new Error('Existing day file has invalid data.');
  return day;
}

async function verifyOtherDay(date, secret) {
  let files;
  try {
    files = await readdir(join(dataDir(), 'days'));
  } catch (error) {
    if (error.code === 'ENOENT') return;
    throw error;
  }
  const others = files.filter((file) => /^\d{4}-\d{2}-\d{2}\.json\.enc$/.test(file) && file !== `${date}.json.enc`);
  if (others.length === 0) return;
  for (const file of others) {
    try {
      await decryptJson(JSON.parse(await readFile(join(dataDir(), 'days', file), 'utf8')), secret);
      return;
    } catch {
      // One valid existing day is enough to confirm the passphrase.
    }
  }
  throw new Error('Wrong passphrase for existing day files.');
}

function mergeSection(oldValue, newValue) {
  if (!oldValue || typeof oldValue !== 'object' || Array.isArray(oldValue) ||
      !newValue || typeof newValue !== 'object' || Array.isArray(newValue)) return newValue;
  const result = { ...oldValue };
  for (const [key, value] of Object.entries(newValue)) {
    const old = result[key];
    if (Array.isArray(old) && Array.isArray(value)) result[key] = [...old, ...value];
    else if (old && value && typeof old === 'object' && typeof value === 'object' &&
             !Array.isArray(old) && !Array.isArray(value)) result[key] = { ...old, ...value };
    else result[key] = value;
  }
  return result;
}

async function updateIndex(date) {
  const path = join(dataDir(), 'index.json');
  let dates = [];
  try {
    const index = JSON.parse(await readFile(path, 'utf8'));
    if (Array.isArray(index.dates)) dates = index.dates.filter(isDate);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  dates = [...new Set([...dates, date])].sort();
  await writeFile(path, JSON.stringify({ v: 1, dates }) + '\n');
}

export async function runPlanner(values = process.argv.slice(2), output = stdout) {
  if (values.length === 0 || values.length === 1 && values[0] === '--help') {
    output.write(usage);
    return;
  }
  const args = argsOf(values);
  if (args.command === 'list') {
    try {
      const index = JSON.parse(await readFile(join(dataDir(), 'index.json'), 'utf8'));
      output.write((Array.isArray(index.dates) ? index.dates.filter(isDate).sort() : []).join('\n') + '\n');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    return;
  }
  if (!['write', 'read'].includes(args.command) || !isDate(args.date)) throw new Error(usage);
  if (args.section && !SECTIONS.includes(args.section)) throw new Error('Invalid section.');
  const secret = await passphrase();
  if (!secret) throw new Error('No planner passphrase available.');

  if (args.command === 'read') {
    const day = await existing(args.date, secret);
    if (!day) throw new Error('Day file not found.');
    output.write(JSON.stringify(args.section ? day[args.section] ?? null : day, null, 2) + '\n');
    return;
  }

  if (!args.section) throw new Error('Write requires --section.');
  if (args.json !== undefined && args.file) throw new Error('Use only one of --json or --file.');
  const input = args.json ?? (args.file ? await readFile(args.file, 'utf8') : await readStdin());
  let section;
  try {
    section = JSON.parse(input);
  } catch {
    throw new Error('Invalid JSON input.');
  }
  const current = await existing(args.date, secret);
  if (!current) await verifyOtherDay(args.date, secret);
  const combined = args.merge ? mergeSection(current?.[args.section], section) : section;
  const candidate = normalizeDay({ ...current, date: args.date, [args.section]: combined });
  if (!candidate || !candidate[args.section]) throw new Error('Invalid section data.');
  candidate.updatedAt = new Date().toISOString();
  const envelope = await encryptJson(candidate, secret);

  const daysDir = join(dataDir(), 'days');
  await mkdir(daysDir, { recursive: true });
  const target = join(daysDir, `${args.date}.json.enc`);
  const temporary = `${target}.${process.pid}.tmp`;
  try {
    await writeFile(temporary, JSON.stringify(envelope) + '\n', { mode: 0o600 });
    await rename(temporary, target);
  } catch (error) {
    await unlink(temporary).catch(() => {});
    throw error;
  }
  await updateIndex(args.date);
  output.write(`Wrote ${args.date} ${args.section}.\n`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await runPlanner().catch((error) => {
    stderr.write((error instanceof WrongPassphraseError
      ? 'Wrong passphrase for existing day file.'
      : error instanceof Error ? error.message : 'Planner command failed.') + '\n');
    process.exitCode = 1;
  });
}
