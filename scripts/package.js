// SPDX-License-Identifier: GPL-3.0-or-later
// Builds dist/ clean and zips it for Load unpacked. Usage: npm run package [-- [--firefox] <output folder>]
// Writes cpab-X.Y.Z.zip (default folder .build/) with SOURCES.md, the files at the top level and no
// wrapping folder. Same commit, Node and zip versions give the same bytes. --firefox builds
// dist-firefox/ and writes cpab-firefox-X.Y.Z.zip, for signing on addons.mozilla.org.
// A dirty tree or an unpushed commit still gives a zip, marked in SOURCES.md as not for handing out.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATALEAK_LISTS, LISTS } from './lists.config.js';
import { snapshotParts, sourcesText } from './notices.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const firefox = args.includes('--firefox');
const outArg = args.find((arg) => arg !== '--firefox');
const dist = join(root, firefox ? 'dist-firefox' : 'dist');
const INDEX_FILES = ['rules/css-index.json', 'rules/popup-index.json', 'rules/summary.json'];

const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const tree = (dir) => readdirSync(join(dist, dir)).flatMap((name) => {
  const path = dir ? `${dir}/${name}` : name;
  return statSync(join(dist, path)).isDirectory() ? tree(path) : [path];
});

execFileSync(process.execPath, [join(root, 'scripts/build.js'), ...(firefox ? ['--firefox'] : [])], { stdio: 'inherit' });

const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const commit = git('rev-parse', 'HEAD');
const time = Number(git('log', '-1', '--format=%ct'));
const changed = git('status', '--porcelain') !== '';
const pushed = git('branch', '-r', '--contains', 'HEAD') !== '';
if (changed) console.warn('warning: the working tree has changes that are not committed; this zip is not for handing out');
if (!pushed) console.warn('warning: this commit is not on any remote branch; this zip is not for handing out');

const files = tree('');
const fail = (message) => { throw new Error(`package: ${message}`); };
const { lists: summary } = JSON.parse(readFileSync(join(dist, 'rules/summary.json'), 'utf8'));
const config = [...LISTS, ...DATALEAK_LISTS];
if (summary.length !== config.length) fail('rules/summary.json and scripts/lists.config.js disagree');

const assigned = new Set(INDEX_FILES);
const lists = config.flatMap((list, index) => {
  const built = summary[index];
  if (!built.available) return [];
  const stem = list.rulesFile.replace(/\.json$/, '');
  const own = files.filter((path) => /^(rules|scriptlets)\//.test(path) && path.split('/')[1].startsWith(`${stem}.`));
  if (built.licence.copy) own.push(`rules/${built.licence.copy}`);
  for (const path of own) assigned.add(path);
  const meta = JSON.parse(readFileSync(join(root, 'lists', list.metaFile), 'utf8'));
  return [{
    title: built.title,
    files: own,
    licence: built.licence.name,
    snapshot: built.own ? 'this commit' : snapshotParts(meta.snapshot).filter(Boolean).join(', '),
    upstream: built.own ? `\`lists/${list.listFile}\` in this repository` : meta.sourceUrl,
  }];
});
lists.push({ title: 'CPAB\'s recommended exceptions', files: ['rules/cpab-exceptions.json'], licence: 'GPL-3.0-or-later',
  snapshot: 'this commit', upstream: '`lists/cpab-exceptions.txt` in this repository' });
assigned.add('rules/cpab-exceptions.json');

const stray = files.filter((path) => path.startsWith('rules/') && !assigned.has(path));
if (stray.length) fail(`no list claims ${stray.join(', ')}`);
if (files.some((path) => path.startsWith('_metadata'))) fail('dist/ holds _metadata/, which Chrome writes');

writeFileSync(join(dist, 'SOURCES.md'), sourcesText({
  version, commit, date: new Date(time * 1000).toISOString().replace(/\.000Z$/, 'Z'), dirty: changed || !pushed, lists,
}));
files.push('SOURCES.md');
for (const path of ['LICENSE', 'NOTICE', 'THIRD-PARTY-NOTICES.md', 'SOURCES.md', 'assets/fonts/OFL.txt',
  ...summary.filter((list) => list.available && list.licence.copy).map((list) => `rules/${list.licence.copy}`)]) {
  if (!existsSync(join(dist, path))) fail(`${path} is missing`);
}

for (const path of files) utimesSync(join(dist, path), time, time);
const names = ['SOURCES.md', ...files.filter((path) => path !== 'SOURCES.md').sort()];
const outDir = resolve(outArg ?? join(root, '.build'));
mkdirSync(outDir, { recursive: true });
const zipFile = join(outDir, `cpab-${firefox ? 'firefox-' : ''}${version}.zip`);
// zip adds to an archive that exists, so start from nothing.
rmSync(zipFile, { force: true });
execFileSync('zip', ['-X', '-9', '-q', '-@', zipFile], { cwd: dist, input: `${names.join('\n')}\n`, env: { ...process.env, TZ: 'UTC' } });

const bytes = readFileSync(zipFile);
console.log(`${zipFile}: ${names.length} files, ${bytes.length} bytes, SHA-256 ${createHash('sha256').update(bytes).digest('hex')}`);
