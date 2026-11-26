// SPDX-License-Identifier: GPL-3.0-or-later
import { format, formatNumber, formatYears, t } from '../i18n/i18n.js';
import { adultRunning, countBlocked, harmfulRunning, splitBlocked, splitBlockedByList } from '../shared/blocking.js';
import { BREACH_SOURCE, CPAB_LEAKS_FILE, DATALEAK_FILE, LEAKFA_FILE, breachNotice, cpabLeakNotice, findBreaches, leakfaNotice } from '../shared/dataleak.js';
import { fillWithDomains, fillWithLatin, applyPage } from '../shared/page.js';
import { addSite, findSiteEntry, siteFromUrl } from '../shared/domains.js';
import { BLOCKED_PAGE, OWN_BLOCKED_LIST, readBlocked as readBlockedPage } from '../shared/harmful.js';
import { MAX_SELECTORS_PER_SITE } from '../shared/hidden.js';
import { normalizePage, pageKey, pageTotal, sortedHosts } from '../shared/pageblocked.js';
import { IS_FIREFOX } from '../shared/platform.js';
import { REPORT_KINDS, browserLabel, buildReport } from '../shared/report.js';
import { loadSettings, normalizeSettings, onSettingsChange, updateSettings } from '../shared/settings.js';
import { UPDATE_KEY, newerVersion } from '../shared/updates.js';

const byId = (id) => document.getElementById(id);

const [tab] = await chrome.tabs.query({ active: true, currentWindow: true }).catch(() => []);
// CPAB's blocked page stands in for a site the person blocked, so the popup speaks for that site.
function siteOf(url) {
  if (!url.startsWith(`${chrome.runtime.getURL(BLOCKED_PAGE)}?`)) return siteFromUrl(url);
  const { list, host } = readBlockedPage(new URL(url).search);
  return list === OWN_BLOCKED_LIST && host ? siteFromUrl(`http://${host}/`) : null;
}

// activeTab shows the URL only where the extension may run; elsewhere tab.url is missing.
const site = tab?.url ? siteOf(tab.url) : null;

let settings = await loadSettings().catch(() => normalizeSettings());
const opened = { master: settings.master, paused: site ? findSiteEntry(site, settings.pausedSites) : null };

// getBadgeText can't give this number: without declarativeNetRequestFeedback it returns a placeholder.
// getMatchedRules can, through activeTab, and fails on pages where the popup holds no grant.
async function readBlocked() {
  if (!site || IS_FIREFOX) return null;
  try {
    const { rulesMatchedInfo } = await chrome.declarativeNetRequest.getMatchedRules({ tabId: tab.id });
    return { total: countBlocked(rulesMatchedInfo), groups: splitBlocked(rulesMatchedInfo), lists: splitBlockedByList(rulesMatchedInfo) };
  } catch {
    return null;
  }
}

let blocked = await readBlocked();

// The list titles in the credits, from the package.
let summaryLists = null;
const readLists = () => (summaryLists ??= fetch('../rules/summary.json').then((response) => response.json()).then((summary) => summary.lists, () => []));

// Blocked on this page: the per-list split, and the hosts the worker keeps in storage.session for this tab.
// Only for a web page; an incognito window gets no host list, since nothing is recorded there.
const webPage = Boolean(site) && /^https?:/.test(tab.url);
const listTitles = webPage && blocked?.lists.length ? await readLists() : [];
const hostsKey = webPage && !chrome.extension.inIncognitoContext && !tab.incognito ? pageKey(tab.id) : null;
let pageHosts = hostsKey
  ? await chrome.storage.session.get(hostsKey).then((stored) => normalizePage(stored[hostsKey]), () => normalizePage(null))
  : null;

// Firefox has no getMatchedRules, so there the count is the sum of the host list, and no list is named.
if (IS_FIREFOX && pageHosts) blocked = { total: pageTotal(pageHosts), groups: [], lists: [] };

// The files are in the package and read only while the switch is on. Nothing loads from a source's
// site unless its link is pressed.
async function readDomains(file) {
  if (!site || !settings.dataLeak) return null;
  try {
    return (await fetch(`../${file}`).then((response) => response.json())).domains;
  } catch {
    return null;
  }
}

const [breachDomains, leakfaDomains, ownDomains] = await Promise.all([readDomains(DATALEAK_FILE), readDomains(LEAKFA_FILE), readDomains(CPAB_LEAKS_FILE)]);
const notice = breachNotice(findBreaches(site, breachDomains));

// The new-version notice (F21), from the last daily check. It follows the updates switch.
const update = await chrome.storage.local.get(UPDATE_KEY).then((stored) => stored[UPDATE_KEY] ?? null, () => null);

function renderNewVersion(language) {
  const version = settings.updates ? newerVersion(update, chrome.runtime.getManifest().version) : null;
  byId('new-version').hidden = !version;
  if (version) fillWithDomains(byId('new-version-link'), t(language, 'popupNewVersion'), { version });
}

// HIBP's line first, then Leakfa's, then CPAB's own, never merged: each keeps its own source link.
function renderNotice(language) {
  const leakfa = leakfaNotice(language, site, leakfaDomains);
  const own = cpabLeakNotice(language, site, ownDomains);
  const box = byId('dataleak');
  box.hidden = !settings.dataLeak || (!notice && !leakfa && !own);
  if (box.hidden) return;
  byId('dataleak-hibp').hidden = !notice;
  if (notice) {
    // The years go in first as plain text, so only the breach's name is set apart left to right.
    const line = t(language, 'dataLeakLine').replace('{years}', () => formatYears(language, notice.years));
    fillWithDomains(byId('dataleak-line'), line, { breach: notice.label });
    const source = byId('dataleak-source');
    source.href = notice.link;
    fillWithDomains(source, t(language, 'dataLeakSource'), { source: BREACH_SOURCE });
  }
  byId('dataleak-leakfa').hidden = !leakfa;
  if (leakfa) {
    const line = byId('dataleak-leakfa-line');
    fillWithDomains(line, t(language, 'leakfaLine'), { breach: leakfa.label });
    // Leakfa's Persian names are Persian, so the name takes the direction of its own text.
    line.querySelector('bdi').dir = 'auto';
    byId('dataleak-leakfa-source').href = leakfa.link;
  }
  byId('dataleak-cpab').hidden = !own;
  if (own) {
    // The month goes in as plain text, so only the name is set apart.
    const line = byId('dataleak-cpab-line');
    fillWithDomains(line, t(language, 'cpabLeakLine').replace('{date}', () => own.date), { breach: own.label });
    line.querySelector('bdi').dir = 'auto';
    const source = byId('dataleak-cpab-source');
    source.href = own.link;
    fillWithDomains(source, t(language, 'dataLeakSource'), { source: new URL(own.link).hostname });
  }
}

function renderBlocked(language) {
  const total = byId('blocked');
  total.textContent = blocked ? formatNumber(language, blocked.total) : t(language, 'blockedEmpty');
  total.classList.toggle('muted', !blocked);

  const groups = blocked?.groups ?? [];
  byId('blocked-groups').hidden = !groups.length;
  byId('blocked-groups').replaceChildren(...groups.map(({ label, count }) => {
    const line = document.createElement('li');
    const name = Object.assign(document.createElement('span'), { textContent: t(language, label) });
    const number = Object.assign(document.createElement('span'), { textContent: formatNumber(language, count) });
    line.append(name, number);
    return line;
  }));
}

function listName(language, { ruleset, own }) {
  if (own) return { text: t(language, own === 'blocked' ? 'sectionBlockedSites' : 'sectionMyRules') };
  if (ruleset === 'cpab-own') return { text: t(language, 'creditsOwnTitle') };
  return { text: listTitles.find((list) => list.ruleset === ruleset)?.title ?? ruleset, latin: true };
}

function countRow(name, language, count) {
  const line = document.createElement('li');
  const number = Object.assign(document.createElement('span'), { textContent: formatNumber(language, count) });
  line.append(name, number);
  return line;
}

const ltr = (text) => Object.assign(document.createElement('bdi'), { dir: 'ltr', textContent: text });

function renderPageBlocked(language) {
  const lists = blocked?.lists ?? [];
  const hosts = pageHosts ? sortedHosts(pageHosts) : [];
  const box = byId('page-blocked');
  box.hidden = !webPage || (!lists.length && !hosts.length && !pageHosts?.more);
  if (box.hidden) return;

  byId('page-lists-part').hidden = !lists.length && !IS_FIREFOX;
  byId('page-lists-firefox').hidden = !IS_FIREFOX;
  byId('page-lists').replaceChildren(...lists.map((list) => {
    const { text, latin } = listName(language, list);
    return countRow(latin ? ltr(text) : Object.assign(document.createElement('span'), { textContent: text }), language, list.count);
  }));

  byId('page-hosts-part').hidden = !pageHosts;
  if (!pageHosts) return;
  // A tag says the host is on one of the person's own lists, not which rule blocked it.
  byId('page-hosts').replaceChildren(...hosts.map(({ host, count }) => {
    const name = document.createElement('span');
    name.append(ltr(host));
    const own = findSiteEntry(host, settings.blockedSites) ? 'sectionBlockedSites' : findSiteEntry(host, settings.myRules) ? 'sectionMyRules' : null;
    if (own) name.append(Object.assign(document.createElement('span'), { className: 'page-tag', textContent: `(${t(language, own)})` }));
    return countRow(name, language, count);
  }));
  byId('page-hosts-more').hidden = !pageHosts.more;
  byId('page-hosts-more').textContent = format(language, 'pageBlockedMore', { count: formatNumber(language, pageHosts.more) });
  byId('page-hosts-none').hidden = hosts.length > 0 || pageHosts.more > 0;
}

// Report this site (F18, F34). Nothing leaves until Open: then the tab's address carries exactly the
// previewed text. On the person's own blocked page the likelier report is a site to add, not a broken one.
const report = { open: false, kind: tab?.url?.startsWith(chrome.runtime.getURL(BLOCKED_PAGE)) ? 'missed' : 'broken', lists: null };

function currentReport() {
  return buildReport({
    kind: report.kind, site, version: chrome.runtime.getManifest().version, browser: browserLabel(navigator), settings, lists: report.lists,
  });
}

function renderReport(language) {
  byId('site').toggleAttribute('data-reporting', report.open);
  byId('report').setAttribute('aria-expanded', String(report.open));
  byId('report-panel').hidden = !report.open;
  if (!report.open) return;
  for (const input of document.querySelectorAll('input[name="report-kind"]')) input.checked = input.value === report.kind;
  byId('report-text').textContent = currentReport().text;
  if (language === 'fa') fillWithLatin(byId('report-note'), t(language, 'reportNote'));
  else byId('report-note').textContent = t(language, 'reportNote');
}

function render() {
  const language = applyPage(settings);
  byId('master').checked = settings.master;
  renderNewVersion(language);
  byId('site').hidden = !site;
  byId('restricted').hidden = Boolean(site);
  if (!site) return;

  const entry = findSiteEntry(site, settings.pausedSites);
  const blockedHere = Boolean(findSiteEntry(site, settings.blockedSites));
  byId('domain').textContent = site;
  renderNotice(language);
  renderBlocked(language);
  renderPageBlocked(language);
  byId('pause').textContent = t(language, entry ? 'resume' : 'pause');
  // No pause reaches a person's own blocked sites, so the button would do nothing.
  byId('pause').hidden = blockedHere;
  // The picker runs only in a web page, and its hides follow the main switch and pausing like Ads.
  byId('hide-element').hidden = blockedHere || !/^https?:/.test(tab.url);
  byId('hide-element').disabled = !settings.master || Boolean(entry);

  const state = byId('state');
  state.hidden = !entry && settings.master && !blockedHere;
  if (blockedHere && settings.master) state.textContent = t(language, 'stateBlockedSite');
  else if (entry && entry !== site) fillWithDomains(state, t(language, 'statePausedVia'), { domain: entry });
  else if (entry) state.textContent = t(language, 'statePaused');
  else state.textContent = t(language, 'stateOff');
  // Pausing and the master switch leave Harmful and Adult sites on (PRD D10), and the popup says so.
  // The Adult part shows only while that switch is on.
  const harmful = harmfulRunning(settings);
  const adult = adultRunning(settings);
  const stays = byId('stays');
  stays.hidden = !(entry || !settings.master) || !(harmful || adult);
  if (harmful || adult) stays.textContent = t(language, harmful && adult ? 'stateProtectionStays' : harmful ? 'stateHarmfulStays' : 'stateAdultStays');

  byId('reload-offer').hidden = settings.master === opened.master && entry === opened.paused;
  renderReport(language);
}

function reportStatus(key) {
  byId('report-status').textContent = key ? t(document.documentElement.lang, key) : '';
}

async function save(change) {
  try {
    settings = await updateSettings(change);
    byId('error').hidden = true;
  } catch {
    byId('error').hidden = false;
  }
  render();
}

byId('master').addEventListener('change', (event) => save({ master: event.target.checked }));

byId('pause').addEventListener('click', () => save((current) => {
  const entry = findSiteEntry(site, current.pausedSites);
  return {
    pausedSites: entry
      ? current.pausedSites.filter((domain) => domain !== entry)
      : addSite(current.pausedSites, site).sites,
  };
}));

// The picker can't import, so it gets its strings, the brand tokens and Vazirmatn from here, in the same
// isolated world it then runs in. Fonts go as bytes: a page's font-src could refuse a URL.
const PICKER_STRINGS = ['pickerTitle', 'pickerHint', 'pickerCount', 'pickerHide', 'pickerBigger', 'pickerCancel', 'pickerNoSelector'];

async function fontData(file) {
  const blob = await fetch(`../assets/fonts/${file}`).then((response) => response.blob());
  const url = await new Promise((done, fail) => {
    const reader = new FileReader();
    reader.onload = () => done(reader.result);
    reader.onerror = () => fail(reader.error);
    reader.readAsDataURL(blob);
  });
  return url.slice(url.indexOf(',') + 1);
}

byId('hide-element').addEventListener('click', async () => {
  const language = document.documentElement.lang;
  try {
    const [regular, medium, tokens] = await Promise.all([
      fontData('Vazirmatn-Regular.ttf'), fontData('Vazirmatn-Medium.ttf'), fetch('../assets/tokens.css').then((response) => response.text()),
    ]);
    const strings = {
      ...Object.fromEntries(PICKER_STRINGS.map((key) => [key, t(language, key)])),
      pickerFull: format(language, 'pickerFull', { count: formatNumber(language, MAX_SELECTORS_PER_SITE) }),
      pickerSaveError: t(language, 'saveError'),
    };
    const fonts = [{ weight: '400', data: regular }, { weight: '500', data: medium }];
    const target = { tabId: tab.id };
    await chrome.scripting.executeScript({
      target, func: (options) => { globalThis.cpabPickerOptions = options; }, args: [{ language, theme: settings.theme, strings, tokens, fonts }],
    });
    await chrome.scripting.executeScript({ target, files: ['content/picker.js'] });
    window.close();
  } catch {
    byId('hide-error').hidden = false;
  }
});

byId('reload').addEventListener('click', async () => {
  await chrome.tabs.reload(tab.id);
  window.close();
});

byId('report').addEventListener('click', async () => {
  // The titles in the credits, read from the package only when a report is wanted.
  report.lists ??= await readLists();
  report.open = true;
  reportStatus(null);
  render();
  document.querySelector('input[name="report-kind"]:checked')?.focus();
});

for (const input of document.querySelectorAll('input[name="report-kind"]')) {
  input.addEventListener('change', () => {
    if (!REPORT_KINDS.includes(input.value)) return;
    report.kind = input.value;
    reportStatus(null);
    render();
  });
}

byId('report-open').addEventListener('click', async () => {
  try {
    await chrome.tabs.create({ url: currentReport().url, openerTabId: tab.id });
    window.close();
  } catch {
    reportStatus('reportOpenError');
  }
});

byId('report-copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(currentReport().text);
    reportStatus('reportCopied');
  } catch {
    reportStatus('reportCopyError');
  }
});

byId('report-cancel').addEventListener('click', () => {
  report.open = false;
  render();
  byId('report').focus();
});

byId('new-version-link').addEventListener('click', async (event) => {
  event.preventDefault();
  await chrome.tabs.create({ url: chrome.runtime.getURL('settings/settings.html#about') });
  window.close();
});

byId('open-settings').addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
  window.close();
});

// The worker writes this tab's hosts every two seconds or so, and clears them when the tab loads a page.
if (hostsKey) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'session' || !(hostsKey in changes)) return;
    pageHosts = normalizePage(changes[hostsKey].newValue);
    if (IS_FIREFOX) blocked = { total: pageTotal(pageHosts), groups: [], lists: [] };
    render();
  });
}

onSettingsChange((next) => {
  settings = next;
  render();
});

render();
