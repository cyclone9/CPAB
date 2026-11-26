// SPDX-License-Identifier: GPL-3.0-or-later
// Statistics (PRD D16): counts what is blocked in this browser, per day, from webRequest.onErrorOccurred,
// which only observes. For Statistics a request counts for the site of the tab it came from, and its own
// address is dropped. Blocked on this page (shared/pageblocked.js) keeps the request's host, in
// storage.session only, until the tab loads another page or closes. Both wait in memory for a moment and
// are written together; Chrome can stop the worker at any time, so at worst the last two seconds are lost.
import { WARNING_PAGE } from '../shared/harmful.js';
import { findSiteEntry, siteFromUrl } from '../shared/domains.js';
import { hostOfRequest, mergePage, normalizePage, pageKey, pageTotal } from '../shared/pageblocked.js';
import { BLOCKED_ERROR, IS_FIREFOX } from '../shared/platform.js';
import { loadSettings, onSettingsChange } from '../shared/settings.js';
import { STATS_KEY, dayKey, mergeStats, pruneStats } from '../shared/stats.js';

const FLUSH_MS = 2000;
const FLUSH_EVENTS = 50;

let settings = null;
const currentSettings = async () => (settings ??= await loadSettings());

// The site of each tab's top page, while this worker lives. tabs.get fills in what it missed.
const tabSites = new Map();

async function siteOfTab(tabId) {
  if (tabSites.has(tabId)) return tabSites.get(tabId);
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  const site = siteFromUrl(tab?.url ?? '');
  if (tab) tabSites.set(tabId, site);
  return site;
}

// { 'YYYY-MM-DD': { blocked, sites? } }, waiting to be written.
let pending = {};
// tabId -> { hosts: Map<host, count>, more }, waiting to be written to storage.session.
let pendingPages = new Map();
let pendingEvents = 0;
let timer = null;
let writes = Promise.resolve();

function count(site) {
  const day = (pending[dayKey(new Date())] ??= { blocked: 0 });
  day.blocked += 1;
  if (site) {
    day.sites ??= {};
    day.sites[site] = (day.sites[site] ?? 0) + 1;
  }
}

function countPage(tabId, host) {
  const page = pendingPages.get(tabId) ?? { hosts: new Map(), more: 0 };
  if (host) page.hosts.set(host, (page.hosts.get(host) ?? 0) + 1);
  else page.more += 1;
  pendingPages.set(tabId, page);
}

function schedule() {
  pendingEvents += 1;
  if (pendingEvents >= FLUSH_EVENTS) flush();
  else timer ??= setTimeout(flush, FLUSH_MS);
}

const onSaveError = (error) => console.error('CPAB could not save its statistics:', error.message);

// Writes run one at a time, so a clear can't land between another write's read and its set.
function queued(write) {
  const done = writes.then(write);
  writes = done.catch(() => {});
  return done;
}

function flush() {
  clearTimeout(timer);
  timer = null;
  const counts = pending;
  const pages = pendingPages;
  pending = {};
  pendingPages = new Map();
  pendingEvents = 0;
  return queued(async () => {
    if (pages.size) {
      const stored = await chrome.storage.session.get([...pages.keys()].map(pageKey));
      const merged = [...pages].map(([tabId, page]) => [tabId, mergePage(stored[pageKey(tabId)], page)]);
      await chrome.storage.session.set(Object.fromEntries(merged.map(([tabId, page]) => [pageKey(tabId), page])));
      if (IS_FIREFOX && (await currentSettings()).badge) await Promise.all(merged.map(([tabId, page]) => setBadge(tabId, pageTotal(page))));
    }
    // With nothing to count, nothing touches the disk: Statistics may be off.
    if (!Object.keys(counts).length) return;
    const keepSites = (await currentSettings()).statsTopSites;
    const { [STATS_KEY]: stored } = await chrome.storage.local.get(STATS_KEY);
    await chrome.storage.local.set({ [STATS_KEY]: pruneStats(mergeStats(stored, counts), new Date(), keepSites) });
  }).catch(onSaveError);
}

// Firefox has no declarativeNetRequest badge count, so there the badge shows this tab's count from the
// list below, which only CPAB's own blocks reach. Empty clears it.
const setBadge = (tabId, total) => chrome.action.setBadgeText({ tabId, text: total ? String(total) : '' }).catch(() => {});

// A tab's list starts again with each page it loads, and goes when the tab closes.
function dropPage(tabId) {
  pendingPages.delete(tabId);
  if (IS_FIREFOX) setBadge(tabId, 0);
  return queued(() => chrome.storage.session.remove(pageKey(tabId))).catch(onSaveError);
}

// Drops the sites from every stored day when Top 5 goes off.
function dropSites() {
  for (const day of Object.values(pending)) delete day.sites;
  return queued(async () => {
    const { [STATS_KEY]: stored } = await chrome.storage.local.get(STATS_KEY);
    if (stored) await chrome.storage.local.set({ [STATS_KEY]: pruneStats(mergeStats(stored, {}), new Date(), false) });
  }).catch(onSaveError);
}

// The timer stays for the page lists still waiting; with no counts left, its flush leaves the disk alone.
function clear() {
  pending = {};
  return queued(() => chrome.storage.local.remove(STATS_KEY));
}

// Only what CPAB itself would block on this page: not with blocking off or the site paused. Another
// extension's block reads the same, so the page says "blocked in this browser".
// The page's list has no switch of its own; Statistics follows its own switches.
// Firefox has one background for private windows too, so a private tab is skipped by its own mark.
async function onBlocked({ error, tabId, initiator, originUrl, incognito, url }) {
  if (error !== BLOCKED_ERROR || tabId < 0 || incognito || initiator?.startsWith('chrome-extension://') || originUrl?.startsWith('moz-extension://')) return;
  const current = await currentSettings();
  if (!current.master) return;
  const site = await siteOfTab(tabId);
  if (!site || findSiteEntry(site, current.pausedSites)) return;
  countPage(tabId, hostOfRequest(url));
  if (current.statsDaily) count(current.statsTopSites ? site : null);
  schedule();
}

// A harmful-site warning counts once, with no site. Only a commit that a rule redirected counts: Chrome
// marks it server_redirect, and a reload, a script's reload or going back opens the page directly.
// Adult sites and the person's own Blocked sites open the blocked page instead, which isn't counted.
async function onWarning({ tabId, frameId, transitionType, transitionQualifiers }) {
  if (frameId !== 0 || transitionType === 'reload' || !transitionQualifiers.includes('server_redirect')) return;
  if (!(await currentSettings()).statsDaily) return;
  if (IS_FIREFOX && (await chrome.tabs.get(tabId).catch(() => null))?.incognito !== false) return;
  count(null);
  schedule();
}

const onError = (error) => console.error('CPAB could not count a blocked item:', error.message);

// The badge switch in Firefox: every open tab's count from storage.session, or none.
async function showBadges(on) {
  const stored = on ? await chrome.storage.session.get(null) : {};
  for (const { id } of await chrome.tabs.query({})) await setBadge(id, on ? pageTotal(normalizePage(stored[pageKey(id)])) : 0);
}

// An incognito window runs its own copy of this worker ("incognito": "split"). Registering nothing
// there is what keeps incognito tabs out of the statistics.
if (!chrome.extension.inIncognitoContext) {
  const types = Object.values(chrome.webRequest.ResourceType).filter((type) => type !== 'main_frame');
  chrome.webRequest.onErrorOccurred.addListener((details) => {
    onBlocked(details).catch(onError);
  }, { urls: ['http://*/*', 'https://*/*'], types });

  // A page prerendered in the background isn't what the tab shows.
  chrome.webNavigation.onCommitted.addListener(({ tabId, frameId, url, documentLifecycle }) => {
    if (frameId !== 0 || documentLifecycle === 'prerender') return;
    tabSites.set(tabId, siteFromUrl(url));
    dropPage(tabId);
  }, { url: [{ schemes: ['http', 'https'] }] });

  chrome.webNavigation.onCommitted.addListener((details) => {
    onWarning(details).catch(onError);
  }, { url: [{ urlPrefix: chrome.runtime.getURL(WARNING_PAGE) }] });

  chrome.webNavigation.onTabReplaced.addListener(({ replacedTabId, tabId }) => {
    tabSites.delete(replacedTabId);
    tabSites.delete(tabId);
    dropPage(replacedTabId);
    dropPage(tabId);
  });
  chrome.tabs.onRemoved.addListener((tabId) => {
    tabSites.delete(tabId);
    dropPage(tabId);
  });

  onSettingsChange((next, previous) => {
    settings = next;
    if (previous.statsTopSites && !next.statsTopSites) dropSites();
    if (IS_FIREFOX && previous.badge !== next.badge) showBadges(next.badge).catch(onError);
  });

  // Only the settings page may ask.
  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (message?.type !== 'statsClear') return false;
    if (sender.id !== chrome.runtime.id || !sender.url?.startsWith(chrome.runtime.getURL('settings/'))) return false;
    clear().then(() => reply({ ok: true }), (error) => {
      onSaveError(error);
      reply({ ok: false });
    });
    return true;
  });
}
