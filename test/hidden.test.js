// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_SELECTORS_PER_SITE, addHidden, hiddenSelectorProblem, normalizeHidden, removeHidden, removeHiddenSite } from '../src/shared/hidden.js';

test('picked selectors pass, whatever the picker builds', () => {
  for (const selector of ['#ad-box', 'div.banner.top', 'main > div:nth-of-type(3) > aside', '#\\31 23', '.md\\:flex > span']) {
    assert.equal(hiddenSelectorProblem(selector), null, selector);
  }
});

test('a selector that could escape its rule, or isn\'t one, is refused', () => {
  for (const selector of ['', '   ', null, 42, '.a{}', '.a}', '.a;b', '@import', '.a /* x */', '<b>', 'a[x="<"]', '[title=";"]',
    '.a\\', 'a[x="', 'body', 'html, .a', `.${'a'.repeat(500)}`, '.a:has-text(x)']) {
    assert.ok(hiddenSelectorProblem(selector), String(selector));
  }
});

test('stored data keeps only valid sites and selectors', () => {
  assert.deepEqual(normalizeHidden(undefined), {});
  assert.deepEqual(normalizeHidden([]), {});
  assert.deepEqual(normalizeHidden({
    'a.com': ['#x', '#x', '.a{}', 7], 'WWW.B.COM': ['#y'], 'c.com': '#z', 'd.com': ['body'], localhost: ['#l'],
  }), { 'a.com': ['#x'], localhost: ['#l'] });
});

test('adding stores once per site, up to the cap', () => {
  let { status, hidden } = addHidden(undefined, 'a.com', '#x');
  assert.equal(status, 'added');
  assert.deepEqual(hidden, { 'a.com': ['#x'] });
  assert.equal(addHidden(hidden, 'a.com', '#x').status, 'duplicate');
  assert.equal(addHidden(hidden, 'a.com', '.a{}').status, 'invalid');
  assert.equal(addHidden(hidden, 'not a site', '#x').status, 'invalid');
  assert.equal(addHidden(hidden, 'www.a.com', '#x').status, 'invalid');
  ({ hidden } = addHidden(hidden, 'b.com', '#x'));
  assert.deepEqual(hidden, { 'a.com': ['#x'], 'b.com': ['#x'] });

  const full = { 'a.com': Array.from({ length: MAX_SELECTORS_PER_SITE }, (_, index) => `#e${index}`) };
  assert.equal(addHidden(full, 'a.com', '#more').status, 'full');
  assert.equal(addHidden(full, 'b.com', '#more').status, 'added');
});

test('removing drops the selector, and the site with its last one', () => {
  const stored = { 'a.com': ['#x', '#y'], 'b.com': ['#z'] };
  assert.deepEqual(removeHidden(stored, 'a.com', '#x'), { 'a.com': ['#y'], 'b.com': ['#z'] });
  assert.deepEqual(removeHidden(stored, 'b.com', '#z'), { 'a.com': ['#x', '#y'] });
  assert.deepEqual(removeHidden(stored, 'c.com', '#z'), stored);
  assert.deepEqual(stored, { 'a.com': ['#x', '#y'], 'b.com': ['#z'] }, 'the stored map is never changed in place');
});

test('removing a site drops all its selectors and leaves the other sites', () => {
  const stored = { 'a.com': ['#x', '#y'], 'b.com': ['#z'] };
  assert.deepEqual(removeHiddenSite(stored, 'a.com'), { 'b.com': ['#z'] });
  assert.deepEqual(removeHiddenSite(stored, 'c.com'), stored);
  assert.deepEqual(removeHiddenSite({ 'a.com': ['#x'] }, 'a.com'), {});
  assert.deepEqual(stored, { 'a.com': ['#x', '#y'], 'b.com': ['#z'] }, 'the stored map is never changed in place');
});
