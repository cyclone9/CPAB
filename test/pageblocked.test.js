// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PAGE_HOSTS_MAX, hostOfRequest, mergePage, normalizePage, pageKey, pageTotal, sortedHosts } from '../src/shared/pageblocked.js';

const pending = (hosts, more = 0) => ({ hosts: new Map(Object.entries(hosts)), more });

test('only the host is taken from a request address', () => {
  assert.equal(hostOfRequest('https://ads.example.com/path/x.js?user=42#top'), 'ads.example.com');
  assert.equal(hostOfRequest('http://Ads.Example.COM:8080/'), 'ads.example.com');
  assert.equal(hostOfRequest('not a url'), null);
  assert.equal(hostOfRequest(`https://${'a'.repeat(250)}.com/`), null);
  assert.equal(pageKey(17), 'pageBlocked:17');
});

test('merging adds counts to the stored hosts', () => {
  const stored = { hosts: { 'a.com': 2 }, more: 1 };
  assert.deepEqual(mergePage(stored, pending({ 'a.com': 1, 'b.com': 3 }, 2)), { hosts: { 'a.com': 3, 'b.com': 3 }, more: 3 });
  assert.deepEqual(mergePage(undefined, pending({ 'a.com': 1 })), { hosts: { 'a.com': 1 }, more: 0 });
});

test('a host past the 50th counts under more, and a known host still adds', () => {
  const full = { hosts: Object.fromEntries(Array.from({ length: PAGE_HOSTS_MAX }, (_, index) => [`h${index}.com`, 1])), more: 0 };
  const merged = mergePage(full, pending({ 'h0.com': 4, 'new.com': 2, 'other.com': 1 }));
  assert.equal(Object.keys(merged.hosts).length, PAGE_HOSTS_MAX);
  assert.equal(merged.hosts['h0.com'], 5);
  assert.ok(!('new.com' in merged.hosts));
  assert.equal(merged.more, 3);
});

test('a damaged record is read field by field', () => {
  assert.deepEqual(normalizePage(null), { hosts: {}, more: 0 });
  assert.deepEqual(normalizePage({ hosts: 'x', more: -1 }), { hosts: {}, more: 0 });
  assert.deepEqual(normalizePage({ hosts: { 'a.com': 2, 'b.com': 0, 'c.com': 'x', 'd.com': 1.5 }, more: 4, site: 'e.com' }), { hosts: { 'a.com': 2 }, more: 4 });
  const merged = mergePage({}, pending({ ['__proto__']: 1 }));
  assert.equal(Object.getPrototypeOf(merged.hosts), Object.prototype);
  assert.equal(Object.getOwnPropertyDescriptor(merged.hosts, '__proto__').value, 1);
});

test('hosts sort by count, then by name', () => {
  assert.deepEqual(sortedHosts({ hosts: { 'b.com': 1, 'a.com': 1, 'c.com': 5 }, more: 0 }), [
    { host: 'c.com', count: 5 }, { host: 'a.com', count: 1 }, { host: 'b.com', count: 1 },
  ]);
});

test('a page\'s total counts its hosts and the ones past the 50th', () => {
  assert.equal(pageTotal(normalizePage({ hosts: { 'a.example': 3, 'b.example': 2 }, more: 4 })), 9);
  assert.equal(pageTotal(normalizePage(null)), 0);
});
