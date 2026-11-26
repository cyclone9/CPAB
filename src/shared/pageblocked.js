// SPDX-License-Identifier: GPL-3.0-or-later
// Blocked on this page: for each open tab, the host of each blocked request and how often. It lives in
// storage.session only, one key per tab, and the worker drops it on the tab's next top-frame commit and
// when the tab closes. Only the host is taken from an address; never its path or query, nor the tab's site.
export const PAGE_KEY_PREFIX = 'pageBlocked:';
export const PAGE_HOSTS_MAX = 50;
const HOST_MAX = 253;

export const pageKey = (tabId) => `${PAGE_KEY_PREFIX}${tabId}`;

const isCount = (value) => Number.isSafeInteger(value) && value > 0;

// Null when the address has no usable host, so the request counts under `more`.
export function hostOfRequest(url) {
  try {
    const host = new URL(url).hostname;
    return host && host.length <= HOST_MAX ? host : null;
  } catch {
    return null;
  }
}

// { hosts: { host: count }, more: count }, read field by field so a damaged value can't spread.
// A Map, not a plain object, so a host such as "__proto__" stays an ordinary entry.
function readHosts(stored) {
  const hosts = new Map();
  for (const [host, count] of Object.entries(stored?.hosts ?? {})) {
    if (hosts.size >= PAGE_HOSTS_MAX) break;
    if (host.length <= HOST_MAX && isCount(count)) hosts.set(host, count);
  }
  return hosts;
}

const pageOf = (hosts, more) => ({ hosts: Object.fromEntries(hosts), more });

export const normalizePage = (stored) => pageOf(readHosts(stored), isCount(stored?.more) ? stored.more : 0);

// Adds pending counts ({ hosts: Map, more }) to the stored record. A host past the 50th goes into `more`.
export function mergePage(stored, pending) {
  const hosts = readHosts(stored);
  let more = (isCount(stored?.more) ? stored.more : 0) + pending.more;
  for (const [host, count] of pending.hosts) {
    if (hosts.has(host) || hosts.size < PAGE_HOSTS_MAX) hosts.set(host, (hosts.get(host) ?? 0) + count);
    else more += count;
  }
  return pageOf(hosts, more);
}

// Every blocked request the record holds, listed hosts and `more` together.
export const pageTotal = (page) => Object.values(page.hosts).reduce((total, count) => total + count, page.more);

// Largest count first, then by name.
export const sortedHosts = (page) => Object.entries(page.hosts)
  .map(([host, count]) => ({ host, count }))
  .sort((a, b) => b.count - a.count || a.host.localeCompare(b.host));
