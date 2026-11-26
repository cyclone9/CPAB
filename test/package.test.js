// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sourcesText } from '../scripts/notices.js';

const commit = '0123456789abcdef0123456789abcdef01234567';
const lists = [
  { title: 'EasyList', files: ['rules/ads-easylist.json', 'rules/ads-easylist.sites.json'], licence: 'CC BY-SA 4.0', snapshot: '2026-11-06, commit 6eab4df', upstream: 'https://easylist.to/easylist/easylist.txt' },
  { title: 'A | B list', files: ['rules/ab.json'], licence: 'GPL-3.0-only', snapshot: '2026-11-07', upstream: 'https://example.test/ab.txt' },
  { title: 'CPAB\'s own rules', files: ['rules/ads-cpab-own.json'], licence: 'GPL-3.0-or-later', snapshot: 'this commit', upstream: '`lists/cpab-own.txt` in this repository' },
];
const text = (dirty) => sourcesText({ version: '0.5.1', commit, date: '2026-11-26T20:56:32Z', dirty, lists });

test('SOURCES.md names the version, the commit, its date and the source archive', () => {
  const out = text(false);
  assert.match(out, /^# CPAB 0\.5\.1: sources\n/);
  assert.ok(out.includes(`\`${commit}\``));
  assert.ok(out.includes('2026-11-26T20:56:32Z'));
  assert.ok(out.includes(`https://github.com/cyclone9/CPAB/archive/${commit}.zip`));
});

test('SOURCES.md has one table row per list, with its files and licence', () => {
  const rows = text(false).split('\n').filter((line) => line.startsWith('| ') && !line.startsWith('| List '));
  assert.equal(rows.length, lists.length);
  for (const [index, list] of lists.entries()) {
    assert.ok(rows[index].includes(list.licence), list.title);
    for (const file of list.files) assert.ok(rows[index].includes(`\`${file}\``), file);
  }
  assert.ok(rows[1].startsWith('| A \\| B list |'), 'a pipe in a title would split the cell');
  assert.equal(rows[1].split(/(?<!\\)\|/).length, 7);
});

test('a dirty or unpushed build says it is not for handing out, a clean one does not', () => {
  assert.match(text(true), /not for handing to anyone/);
  assert.doesNotMatch(text(false), /not for handing/);
});
