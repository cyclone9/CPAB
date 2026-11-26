// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MY_RULES_RULE_ID, countBlocked, myRulesRules } from '../src/shared/blocking.js';
import { MAX_SELECTORS_PER_SITE } from '../src/shared/hidden.js';
import {
  EXPORT_FORMAT,
  MAX_IMPORT_BYTES,
  MAX_MY_RULES,
  exportFileName,
  exportRules,
  formatMyRules,
  mergeImport,
  parseMyRules,
  parseRuleLine,
  readImport,
  saveMyRules,
} from '../src/shared/my-rules.js';
import { normalizeSettings } from '../src/shared/settings.js';

const settingsWith = (lists) => normalizeSettings(lists);

test('the subset: block, allow and hide lines, comments and blanks', () => {
  assert.deepEqual(parseRuleLine('||ads.example.com^'), { block: 'ads.example.com' });
  assert.deepEqual(parseRuleLine('  ||WWW.Example.com^ '), { block: 'example.com' });
  assert.deepEqual(parseRuleLine('@@||cdn.example.com^'), { allow: 'cdn.example.com' });
  assert.deepEqual(parseRuleLine('example.com##.banner'), { hide: [{ site: 'example.com', selector: '.banner' }] });
  assert.deepEqual(parseRuleLine('a.com,www.b.com##div.ad > img'), {
    hide: [{ site: 'a.com', selector: 'div.ad > img' }, { site: 'b.com', selector: 'div.ad > img' }],
  });
  for (const line of ['', '   ', '! a comment', '!']) assert.equal(parseRuleLine(line), null, line);
});

test('everything outside the subset is refused with its reason', () => {
  const cases = {
    '/ads[0-9]+/': 'regex',
    '@@/banner/': 'regex',
    '||ads.example.com^$third-party': 'options',
    '||ads.example.com^$script,domain=a.com': 'options',
    'example.com#@#.banner': 'exception',
    'example.com#@?#.banner': 'exception',
    'example.com#?#div:has-text(Ad)': 'procedural',
    'example.com#$#body { color: red }': 'procedural',
    'example.com##+js(nobab)': 'procedural',
    'example.com#%#window.x=1': 'procedural',
    'example.com##^script': 'procedural',
    '##.banner': 'generic',
    '~a.com##.banner': 'host',
    'http://a.com/x##.banner': 'host',
    'example.com##.a{}': 'selector',
    'example.com##body': 'selector',
    '||ads.example.com/path^': 'host',
    '||not a host^': 'host',
    '||*.example.com^': 'host',
    'ads.example.com': 'format',
    '||ads.example.com': 'format',
    '|https://ads.example.com/|': 'format',
    '[Adblock Plus 2.0]': 'format',
  };
  for (const [line, error] of Object.entries(cases)) assert.deepEqual(parseRuleLine(line), { error }, line);
});

test('errors carry their line numbers, from 1', () => {
  const { block, allow, hide, errors } = parseMyRules('! mine\n||a.com^\r\n\n/x/\n@@||b.com^\nc.com##.ad\n||d.com^$image');
  assert.deepEqual(block, ['a.com']);
  assert.deepEqual(allow, [{ line: 5, host: 'b.com', text: '@@||b.com^' }]);
  assert.deepEqual(hide, [{ line: 6, site: 'c.com', selector: '.ad', text: 'c.com##.ad' }]);
  assert.deepEqual(errors, [{ line: 4, code: 'regex', text: '/x/' }, { line: 7, code: 'options', text: '||d.com^$image' }]);
});

test('save replaces the block rules and adds allow and hide lines to their own lists', () => {
  const settings = settingsWith({ myRules: ['old.com'], allowedSites: ['x.com'] });
  const result = saveMyRules(settings, { 'c.com': ['#keep'] }, '||b.com^\n||a.com^\n||a.com^\n@@||y.com^\n@@||x.com^\nc.com##.ad');
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.patch, { myRules: ['a.com', 'b.com'], allowedSites: ['x.com', 'y.com'] });
  assert.deepEqual(result.hidden, { 'c.com': ['#keep', '.ad'] });
  assert.deepEqual(result.moved, { allowed: 1, hidden: 1 });
  assert.equal(formatMyRules(result.patch.myRules), '||a.com^\n||b.com^');
  assert.deepEqual(parseMyRules(formatMyRules(result.patch.myRules)).block, result.patch.myRules);
});

test('save applies nothing while any line is wrong', () => {
  const settings = settingsWith({ blockedSites: ['bad.com'] });
  const result = saveMyRules(settings, {}, '||a.com^\n@@||sub.bad.com^\nnonsense');
  assert.equal(result.patch, undefined);
  assert.deepEqual(result.errors.map(({ line, code }) => [line, code]), [[2, 'conflict'], [3, 'format']]);
  const full = { 'c.com': Array.from({ length: MAX_SELECTORS_PER_SITE }, (_, index) => `#e${index}`) };
  assert.deepEqual(saveMyRules(settings, full, 'c.com##.ad').errors.map(({ code }) => code), ['full']);
  const tooMany = Array.from({ length: MAX_MY_RULES + 1 }, (_, index) => `||h${index}.com^`).join('\n');
  assert.deepEqual(saveMyRules(settings, {}, tooMany), { errors: [], limit: true });
});

test('My rules are one block rule, under the master switch, never on main_frame', () => {
  assert.deepEqual(myRulesRules(settingsWith({})), []);
  assert.deepEqual(myRulesRules(settingsWith({ master: false, myRules: ['a.com'] })), []);
  const [rule, ...rest] = myRulesRules(settingsWith({ myRules: ['b.com', 'a.com'] }));
  assert.deepEqual(rest, []);
  assert.equal(rule.id, MY_RULES_RULE_ID);
  assert.equal(rule.priority, 1);
  assert.deepEqual(rule.action, { type: 'block' });
  assert.deepEqual(rule.condition.requestDomains, ['a.com', 'b.com']);
  assert.ok(!rule.condition.resourceTypes.includes('main_frame'));
  assert.equal(countBlocked([{ rule: { rulesetId: '_dynamic', ruleId: MY_RULES_RULE_ID } }]), 1);
});

test('stored My rules are checked and capped', () => {
  assert.deepEqual(normalizeSettings({ myRules: ['www.b.com', 'b.com', 'not a host', 7, 'a.com'] }).myRules, ['a.com', 'b.com']);
  const many = Array.from({ length: MAX_MY_RULES + 5 }, (_, index) => `h${index}.com`);
  assert.equal(normalizeSettings({ myRules: many }).myRules.length, MAX_MY_RULES);
});

const SAMPLE = {
  myRules: ['a.com'], pausedSites: ['p.com'], blockedSites: ['b.com'], allowedSites: ['x.com'],
};

test('export holds the own lists and nothing else, and reads back as it was', () => {
  const settings = settingsWith({ ...SAMPLE, master: false, statsTopSites: true });
  const exported = exportRules(settings, { 'h.com': ['.ad'], 'BAD KEY': ['.x'] });
  assert.deepEqual(exported, { format: EXPORT_FORMAT, version: 1, ...SAMPLE, hiddenElements: { 'h.com': ['.ad'] } });
  const text = JSON.stringify(exported);
  const { data } = readImport(text, text.length);
  const fresh = settingsWith({});
  const { patch, hidden, added, skipped } = mergeImport(fresh, {}, data);
  assert.deepEqual(patch, SAMPLE);
  assert.deepEqual(hidden, { 'h.com': ['.ad'] });
  assert.deepEqual(added, { myRules: 1, pausedSites: 1, blockedSites: 1, allowedSites: 1, hiddenElements: 1 });
  assert.equal(skipped, 0);
  assert.equal(exportFileName(new Date(2026, 0, 5)), 'cpab-rules-2026-01-05.json');
});

test('an import file is untrusted: anything off refuses the whole file', () => {
  const read = (value) => {
    const text = typeof value === 'string' ? value : JSON.stringify(value);
    return readImport(text, text.length);
  };
  const base = { format: EXPORT_FORMAT, version: 1 };
  assert.deepEqual(readImport('{}', MAX_IMPORT_BYTES + 1), { error: 'tooBig' });
  assert.deepEqual(read('not json'), { error: 'notCpab' });
  assert.deepEqual(read([]), { error: 'notCpab' });
  assert.deepEqual(read({ format: 'other', version: 1 }), { error: 'notCpab' });
  assert.deepEqual(read({ ...base, version: 2 }), { error: 'version' });
  assert.deepEqual(read({ ...base, version: '1' }), { error: 'version' });
  for (const bad of [
    { blockedSites: 'a.com' }, { blockedSites: ['www.a.com'] }, { allowedSites: ['a.com/x'] }, { myRules: [7] },
    { pausedSites: ['javascript:alert(1)'] }, { hiddenElements: [] }, { hiddenElements: { 'a.com': '.x' } },
    { hiddenElements: { 'a.com': ['.x{}'] } }, { hiddenElements: { 'WWW.A.COM': ['.x'] } },
  ]) {
    assert.deepEqual(read({ ...base, ...bad }), { error: 'invalid' }, JSON.stringify(bad));
  }
  assert.deepEqual(read(base).data, { myRules: [], pausedSites: [], blockedSites: [], allowedSites: [], hiddenElements: {} });
});

test('an import merges, skipping what conflicts or goes over a cap, and never removes', () => {
  const settings = settingsWith({ pausedSites: ['p.com'], allowedSites: ['x.com'], myRules: ['keep.com'] });
  const data = {
    myRules: ['keep.com', 'new.com'], pausedSites: ['q.com'], blockedSites: ['p.com', 'sub.x.com', 'b.com'],
    allowedSites: ['b.com', 'y.com'], hiddenElements: {},
  };
  const { patch, added, skipped } = mergeImport(settings, {}, data);
  assert.deepEqual(patch.myRules, ['keep.com', 'new.com']);
  assert.deepEqual(patch.pausedSites, ['p.com', 'q.com']);
  assert.deepEqual(patch.blockedSites, ['b.com']);
  assert.deepEqual(patch.allowedSites, ['x.com', 'y.com']);
  assert.deepEqual(added, { myRules: 1, pausedSites: 1, blockedSites: 1, allowedSites: 1, hiddenElements: 0 });
  assert.equal(skipped, 3);

  const full = settingsWith({ myRules: Array.from({ length: MAX_MY_RULES }, (_, index) => `h${index}.com`) });
  const over = mergeImport(full, {}, { ...data, myRules: ['one.com', 'two.com'], blockedSites: [], allowedSites: [], pausedSites: [] });
  assert.equal(over.patch.myRules.length, MAX_MY_RULES);
  assert.equal(over.skipped, 2);
});
