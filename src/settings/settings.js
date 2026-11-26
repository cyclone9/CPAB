// SPDX-License-Identifier: GPL-3.0-or-later
import { format, formatDate, formatDateTime, formatNumber, t } from '../i18n/i18n.js';
import { EXCEPTIONS_FILE } from '../shared/blocking.js';
import { recentChangelog } from '../shared/changelog.js';
import { addSite, findOverlap, normalizeDomain } from '../shared/domains.js';
import { HIDDEN_KEY, normalizeHidden, removeHidden } from '../shared/hidden.js';
import { applyPage, fillWithDomains, fillWithLatin } from '../shared/page.js';
import { PAGE_SIZE, searchSites } from '../shared/site-search.js';
import { STATS_KEY, loadStats, onStatsChange, statsTotals, topSites } from '../shared/stats.js';
import { RELEASE_URL, UPDATE_BASE } from '../shared/update-source.js';
import { UPDATE_KEY, isHostList, newerVersion } from '../shared/updates.js';
import {
  GROUP_IDS,
  loadRulesetProblems,
  loadSettings,
  normalizeSettings,
  onRulesetProblemsChange,
  onSettingsChange,
  updateSettings,
} from '../shared/settings.js';

const EXAMPLE_DOMAIN = 'example.com';

const byId = (id) => document.getElementById(id);
const nav = byId('nav');

// Paused sites, Blocked sites and Allowed addresses are one control with three lists. Blocked sites
// can't share a site with either of the others: each would undo what the other says.
const SITE_LISTS = [
  {
    key: 'pausedSites',
    conflicts: [{ key: 'blockedSites', error: 'errorConflictBlocked' }],
    form: byId('add-site'),
    input: byId('site-input'),
    errorLine: byId('site-error'),
    list: byId('paused-list'),
    empty: byId('paused-empty'),
    search: byId('paused-search'),
    searchLabel: 'searchPausedLabel',
    none: byId('paused-none'),
    more: byId('paused-more'),
    count: byId('paused-count'),
    showMore: byId('paused-show-more'),
    limit: PAGE_SIZE,
    duplicate: 'errorDuplicate',
    error: null,
  },
  {
    key: 'blockedSites',
    conflicts: [{ key: 'pausedSites', error: 'errorConflictPaused' }, { key: 'allowedSites', error: 'errorConflictAllowed' }],
    form: byId('add-blocked-site'),
    input: byId('blocked-site-input'),
    errorLine: byId('blocked-site-error'),
    list: byId('blocked-site-list'),
    empty: byId('blocked-site-empty'),
    search: byId('blocked-site-search'),
    searchLabel: 'searchBlockedLabel',
    none: byId('blocked-site-none'),
    more: byId('blocked-site-more'),
    count: byId('blocked-site-count'),
    showMore: byId('blocked-site-show-more'),
    limit: PAGE_SIZE,
    duplicate: 'errorDuplicateBlocked',
    error: null,
  },
  {
    key: 'allowedSites',
    conflicts: [{ key: 'blockedSites', error: 'errorAllowedConflictBlocked' }],
    form: byId('add-allowed'),
    input: byId('allowed-input'),
    errorLine: byId('allowed-error'),
    list: byId('allowed-list'),
    empty: byId('allowed-empty'),
    search: byId('allowed-search'),
    searchLabel: 'searchAllowedLabel',
    none: byId('allowed-none'),
    more: byId('allowed-more'),
    count: byId('allowed-count'),
    showMore: byId('allowed-show-more'),
    limit: PAGE_SIZE,
    duplicate: 'errorDuplicateAllowed',
    error: null,
  },
];

let settings = await loadSettings().catch(() => normalizeSettings());
let problems = await loadRulesetProblems().catch(() => ({}));
const lists = await fetch('../rules/summary.json').then((response) => response.json()).then((summary) => summary.lists).catch(() => null);
const exceptions = await fetch(`../${EXCEPTIONS_FILE}`).then((response) => response.json()).then(({ domains }) => domains).catch(() => []);
let stats = await loadStats().catch(() => ({ days: {} }));
let update = await chrome.storage.local.get(UPDATE_KEY).then((stored) => stored[UPDATE_KEY] ?? null, () => null);
let hidden = await chrome.storage.local.get(HIDDEN_KEY).then((stored) => normalizeHidden(stored[HIDDEN_KEY]), () => ({}));
let hiddenLimit = PAGE_SIZE;
// What Check now last answered: 'checking', 'wait', 'unavailable' or null.
let checkAnswer = null;
let statsCleared = null;
let language = 'en';

function renderError(sites) {
  const { errorLine, input, error } = sites;
  errorLine.hidden = !error;
  input.toggleAttribute('aria-invalid', false);
  if (!error) return;
  input.setAttribute('aria-invalid', 'true');
  fillWithDomains(errorLine, t(language, error.key), error.params);
}

function setError(sites, key, params = {}) {
  sites.error = key ? { key, params } : null;
  renderError(sites);
}

function renderSiteList(sites) {
  const domains = settings[sites.key];
  const { shown, matched, total, more } = searchSites(domains, sites.search.value, sites.limit);
  sites.list.replaceChildren(...shown.map((domain) => {
    const item = document.createElement('li');
    const name = document.createElement('bdi');
    name.dir = 'ltr';
    name.textContent = domain;
    const actions = document.createElement('div');
    actions.className = 'site-actions';
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'button button-quiet';
    remove.textContent = t(language, 'pausedRemove');
    remove.setAttribute('aria-label', format(language, 'pausedRemoveLabel', { domain }));
    remove.dataset.domain = domain;
    actions.append(remove);
    item.append(name, actions);
    return item;
  }));
  sites.empty.hidden = total > 0;
  sites.search.closest('.search').hidden = total === 0;
  sites.search.setAttribute('aria-label', t(language, sites.searchLabel));
  sites.search.placeholder = t(language, 'searchPlaceholder');
  sites.none.hidden = total === 0 || matched > 0;
  sites.more.hidden = shown.length === total || matched === 0;
  sites.count.textContent = format(language, 'searchCount', { shown: formatNumber(language, shown.length), total: formatNumber(language, total) });
  sites.showMore.hidden = more === 0;
  sites.showMore.textContent = format(language, 'searchShowMore', { count: formatNumber(language, more) });
}

// Hidden elements: searched and paged by site, like the site lists, each site with its picked selectors.
function renderHidden() {
  const search = byId('hidden-search');
  const { shown, matched, total, more } = searchSites(Object.keys(hidden).sort(), search.value, hiddenLimit);
  byId('hidden-list').replaceChildren(...shown.map((site) => {
    const item = document.createElement('li');
    const name = Object.assign(document.createElement('p'), { className: 'hidden-site' });
    name.append(Object.assign(document.createElement('bdi'), { dir: 'ltr', textContent: site }));
    const selectors = Object.assign(document.createElement('ul'), { className: 'hidden-selectors' });
    selectors.append(...hidden[site].map((selector) => {
      const line = document.createElement('li');
      const remove = Object.assign(document.createElement('button'), { type: 'button', className: 'button button-quiet', textContent: t(language, 'pausedRemove') });
      remove.setAttribute('aria-label', format(language, 'hiddenRemoveLabel', { selector, domain: site }));
      Object.assign(remove.dataset, { site, selector });
      const actions = Object.assign(document.createElement('div'), { className: 'site-actions' });
      actions.append(remove);
      line.append(Object.assign(document.createElement('code'), { dir: 'ltr', textContent: selector }), actions);
      return line;
    }));
    item.append(name, selectors);
    return item;
  }));
  byId('hidden-empty').hidden = total > 0;
  search.closest('.search').hidden = total === 0;
  search.setAttribute('aria-label', t(language, 'searchHiddenLabel'));
  search.placeholder = t(language, 'searchPlaceholder');
  byId('hidden-none').hidden = total === 0 || matched > 0;
  byId('hidden-more').hidden = shown.length === total || matched === 0;
  byId('hidden-count').textContent = format(language, 'searchCount', { shown: formatNumber(language, shown.length), total: formatNumber(language, total) });
  byId('hidden-show-more').hidden = more === 0;
  byId('hidden-show-more').textContent = format(language, 'searchShowMore', { count: formatNumber(language, more) });
}

const inGroup = (group) => (lists ?? []).filter((list) => list.group === group);
const listsOf = (group) => inGroup(group).filter((list) => list.listed !== false);

// A group with one list shows it only when the group's switch does more than the list's: the Popups
// switch also closes ad tabs for the Ads lists.
const showsLists = (group) => listsOf(group).length > 1
  || (listsOf(group).length === 1 && Boolean(document.querySelector(`[data-lists="${group}"][data-lists-always]`)));

function fillMeta(element, parts) {
  element.replaceChildren(...parts.map((text) => Object.assign(document.createElement('span'), { textContent: text })));
}

// An updated list shows its update's date. Its count changes only for Harmful and Adult sites, whose
// served count is the same measure as the build's: hosts.
function listFacts(list) {
  if (!list.available) return [t(language, 'groupUnavailable')];
  const live = update?.lists?.[list.ruleset];
  const count = live && isHostList(list.ruleset) ? live.files.domains?.count ?? list.converted : list.converted;
  return [format(language, 'metaRules', { count: formatNumber(language, count) }),
    format(language, 'metaSnapshot', { date: formatDate(language, live?.snapshot.date ?? list.snapshotDate) })];
}

// The group's own line, once it has several lists. It counts what really runs, so a group that is on
// with every list off doesn't read as working.
function groupFacts(group, members) {
  const running = settings.groups[group] ? members.filter((list) => list.available && settings.lists[list.ruleset]) : [];
  const count = running.reduce((total, list) => total + list.converted, 0);
  return [
    format(language, 'metaListsOn', { on: formatNumber(language, running.length), total: formatNumber(language, members.length) }),
    ...(count ? [format(language, 'metaRules', { count: formatNumber(language, count) })] : []),
  ];
}

// On the group's row, not the list's: a refusal has to show while the group is closed.
function renderProblems(group, members) {
  const refused = inGroup(group).filter((list) => problems[list.ruleset]);
  const problem = document.querySelector(`[data-problem="${group}"]`);
  problem.hidden = !refused.length;
  problem.replaceChildren(...refused.map((list) => {
    const line = document.createElement('span');
    fillWithDomains(line, t(language, showsLists(group) ? 'rulesetRefusedNamed' : 'rulesetRefused'), {
      list: list.title,
      count: formatNumber(language, list.converted),
      reason: problems[list.ruleset],
    });
    return line;
  }));
}

function renderGroups() {
  for (const group of GROUP_IDS) {
    const members = listsOf(group);
    if (!members.length) continue;
    const anyAvailable = members.some((list) => list.available);
    const toggle = document.querySelector(`[data-group="${group}"]`);
    fillMeta(document.querySelector(`[data-meta="${group}"]`), showsLists(group) ? groupFacts(group, members) : listFacts(members[0]));
    toggle.disabled = !anyAvailable;
    if (!anyAvailable) toggle.checked = false;
    toggle.closest('.row').classList.toggle('is-later', !anyAvailable);
    renderProblems(group, members);
  }
}

function listRow(list) {
  const row = Object.assign(document.createElement('label'), { className: 'row row-list' });
  const text = Object.assign(document.createElement('span'), { className: 'row-text' });
  const title = Object.assign(document.createElement('bdi'), { className: 'row-title', id: `list-${list.ruleset}-title`, dir: 'ltr', textContent: list.title });
  const meta = Object.assign(document.createElement('span'), { className: 'row-meta' });
  meta.dataset.listMeta = list.ruleset;
  text.append(title);
  if (list.descriptionKey) {
    const description = Object.assign(document.createElement('span'), { className: 'row-desc', id: `list-${list.ruleset}-desc` });
    description.dataset.t = list.descriptionKey;
    text.append(description);
  }
  text.append(meta);

  const toggle = Object.assign(document.createElement('input'), { className: 'switch', type: 'checkbox' });
  toggle.setAttribute('role', 'switch');
  toggle.setAttribute('aria-labelledby', title.id);
  if (list.descriptionKey) toggle.setAttribute('aria-describedby', `list-${list.ruleset}-desc`);
  toggle.dataset.list = list.ruleset;
  toggle.addEventListener('change', () => save((current) => ({
    lists: { ...current.lists, [list.ruleset]: toggle.checked },
  })));

  row.append(text, toggle);
  return row;
}

// Built once and only updated after that, so a switch keeps keyboard focus when it is pressed.
function buildListRows() {
  for (const panel of document.querySelectorAll('[data-lists]')) {
    const members = listsOf(panel.dataset.lists);
    if (!showsLists(panel.dataset.lists)) continue;
    panel.append(...members.map(listRow));
    document.querySelector(`[data-opens-lists="${panel.dataset.lists}"]`).hidden = false;
  }
}

function renderListRows() {
  for (const list of lists ?? []) {
    const toggle = document.querySelector(`[data-list="${list.ruleset}"]`);
    if (!toggle) continue;
    toggle.checked = list.available && settings.lists[list.ruleset];
    toggle.disabled = !list.available || !settings.groups[list.group];
    toggle.closest('.row').classList.toggle('is-later', toggle.disabled);
    fillMeta(document.querySelector(`[data-list-meta="${list.ruleset}"]`), listFacts(list));
  }
  for (const note of document.querySelectorAll('[data-lists-note]')) {
    note.hidden = settings.groups[note.dataset.listsNote];
  }
}

function creditLink(href, text) {
  const link = Object.assign(document.createElement('a'), { href, target: '_blank', rel: 'noopener' });
  const label = document.createElement('bdi');
  label.textContent = text;
  link.append(label);
  return link;
}

// List titles and attributions come from the lists in English, so in Persian the whole line is left to
// right, not only an isolate inside it: a closing bracket at the end must stay with the URL before it.
// CPAB's own entry is interface text in the page's language, so it passes no direction and follows the page.
function creditText(text, className, dir = 'ltr') {
  const line = document.createElement('p');
  line.className = className;
  if (!dir) {
    line.textContent = text;
    return line;
  }
  line.dir = dir;
  const content = document.createElement('bdi');
  content.dir = dir;
  content.textContent = text;
  line.append(content);
  return line;
}

function renderCredits() {
  // CPAB's own rules and leak list come first, right under the lists repository; the other lists keep their order.
  const shown = (lists ?? []).filter((list) => list.available).sort((a, b) => Number(b.own === true) - Number(a.own === true));
  byId('credits').replaceChildren(...shown.map((list) => {
    const item = document.createElement('li');
    const links = document.createElement('p');
    links.className = 'credit-links small';
    links.append(creditLink(list.homepage, t(language, 'creditsHomepage')));
    const licence = creditLink(list.licence.copy ? `../rules/${list.licence.copy}` : list.licence.url, list.licence.name);
    licence.firstChild.dir = 'ltr';
    links.append(licence);
    if (list.sourceLink) links.append(creditLink(list.sourceLink, t(language, 'creditsSource')));

    const facts = document.createElement('p');
    facts.className = 'small muted';
    const date = formatDate(language, list.snapshotDate);
    const [ownTitle, ownBy] = list.group === 'dataleak' ? ['creditsOwnLeaksTitle', 'creditsOwnLeaksBy'] : ['creditsOwnTitle', 'creditsOwnBy'];
    facts.textContent = list.own
      ? format(language, 'creditsOwnUpdated', { date })
      : `${format(language, 'metaSnapshot', { date })} · ${t(language, 'creditsConverted')}`;

    item.append(
      list.own ? creditText(t(language, ownTitle), 'credit-title', null) : creditText(list.title, 'credit-title'),
      list.own ? creditText(t(language, ownBy), 'small muted', null) : creditText(list.attribution, 'small muted'),
      links,
      facts,
    );
    return item;
  }));
  byId('credits-empty').hidden = shown.length > 0;
}

// One switch for both sources: the sites they list together, and the newer of their snapshots.
function renderDataLeak() {
  byId('dataleak').checked = settings.dataLeak;
  const available = inGroup('dataleak').filter((list) => list.available);
  const sites = available.reduce((total, list) => total + list.domains, 0);
  const newest = available.map((list) => list.snapshotDate).sort().at(-1);
  fillMeta(byId('dataleak-meta'), available.length
    ? [format(language, 'metaSites', { count: formatNumber(language, sites) }), format(language, 'metaSnapshot', { date: formatDate(language, newest) })]
    : [t(language, 'groupUnavailable')]);
}

function renderExceptions() {
  byId('exceptions-list').replaceChildren(...exceptions.map((domain) => {
    const item = document.createElement('li');
    item.append(Object.assign(document.createElement('bdi'), { dir: 'ltr', textContent: domain }));
    return item;
  }));
  byId('exceptions-list').closest('.exceptions').hidden = !exceptions.length;
}

function renderChangelog() {
  const running = chrome.runtime.getManifest().version;
  byId('changelog-list').replaceChildren(...recentChangelog().map(({ version, date, ...changes }) => {
    const item = document.createElement('li');
    const heading = Object.assign(document.createElement('h3'), { className: 'changelog-heading' });
    const number = Object.assign(document.createElement('bdi'), { dir: 'ltr', textContent: version });
    heading.append(number, Object.assign(document.createElement('span'), { className: 'small muted', textContent: formatDate(language, date) }));
    if (version === running) {
      heading.append(Object.assign(document.createElement('span'), { className: 'tag', textContent: t(language, 'changelogCurrent') }));
    }
    const lines = changes[language].map((change) => {
      const line = document.createElement('li');
      if (language === 'fa') fillWithLatin(line, change);
      else line.textContent = change;
      return line;
    });
    const list = Object.assign(document.createElement('ul'), { className: 'changelog-lines' });
    list.append(...lines);
    item.append(heading, list);
    return item;
  }));
}

const STATS_COUNTS = [['stats-today', 'today'], ['stats-yesterday', 'yesterday'], ['stats-last-7-days', 'last7Days'], ['stats-last-30-days', 'last30Days']];

function renderStats() {
  byId('stats-daily').checked = settings.statsDaily;
  byId('stats-daily-note').hidden = settings.statsDaily;
  byId('stats-top').checked = settings.statsTopSites;
  const now = new Date();
  const totals = statsTotals(stats, now);
  for (const [id, key] of STATS_COUNTS) byId(id).textContent = formatNumber(language, totals[key]);
  const sites = settings.statsTopSites ? topSites(stats, now) : [];
  byId('stats-top-list').replaceChildren(...sites.map(([site, count]) => {
    const item = document.createElement('li');
    item.append(
      Object.assign(document.createElement('bdi'), { dir: 'ltr', textContent: site }),
      Object.assign(document.createElement('span'), { className: 'stats-count', textContent: formatNumber(language, count) }),
    );
    return item;
  }));
  byId('stats-top-list').hidden = !sites.length;
  byId('stats-top-empty').hidden = !settings.statsTopSites || sites.length > 0;
  const status = byId('stats-clear-status');
  status.textContent = statsCleared === null ? '' : t(language, statsCleared ? 'statsCleared' : 'statsClearError');
  status.className = statsCleared === false ? 'error' : 'small muted';
}

const UPDATE_STATUS = { ok: 'updatesStatusOk', offline: 'updatesStatusOffline', refused: 'updatesStatusRefused' };
const CHECK_ANSWER = { checking: 'updatesChecking', wait: 'updatesCheckWait', unavailable: 'updatesCheckUnavailable' };

function renderUpdates() {
  byId('updates-daily').checked = settings.updates;
  fillWithDomains(byId('updates-desc'), t(language, 'updatesDailyDesc'), { host: new URL(UPDATE_BASE).host });
  byId('updates-off-note').hidden = settings.updates;
  const updated = Object.keys(update?.lists ?? {}).length > 0 && update.generated;
  byId('updates-lists-from').textContent = updated ? formatDate(language, update.generated.slice(0, 10)) : t(language, 'updatesListsBundled');
  byId('updates-checked').textContent = update?.checkedAt ? formatDateTime(language, update.checkedAt) : t(language, 'updatesNever');
  byId('updates-status').textContent = t(language, settings.updates ? UPDATE_STATUS[update?.status] ?? 'updatesStatusPending' : 'updatesStatusOff');
  byId('updates-check').disabled = !settings.updates || checkAnswer === 'checking';
  byId('updates-check-status').textContent = checkAnswer && settings.updates ? t(language, CHECK_ANSWER[checkAnswer]) : '';
}

// The new-version notice (F21): a version number from the signed data, and a link that is CPAB's own.
function renderNewVersion() {
  const version = settings.updates ? newerVersion(update, chrome.runtime.getManifest().version) : null;
  byId('new-version').hidden = !version;
  if (!version) return;
  fillWithDomains(byId('new-version-line'), t(language, 'aboutNewVersionLine'), { version });
  byId('new-version-step1').textContent = t(language, 'aboutNewVersionStep1');
  fillWithDomains(byId('new-version-step2'), t(language, 'aboutNewVersionStep2'), { page: 'chrome://extensions' });
  byId('new-version-link').href = RELEASE_URL;
}

function render() {
  language = applyPage(settings);
  nav.setAttribute('aria-label', t(language, nav.dataset.labelKey));
  byId('master').checked = settings.master;
  byId('master-note').hidden = settings.master;
  byId('badge').checked = settings.badge;
  byId('recommended-exceptions').checked = settings.recommendedExceptions;
  for (const toggle of document.querySelectorAll('[data-group]')) {
    toggle.checked = settings.groups[toggle.dataset.group];
  }
  for (const name of ['language', 'theme']) {
    document.querySelector(`input[name="${name}"][value="${settings[name]}"]`).checked = true;
  }
  renderGroups();
  renderListRows();
  renderCredits();
  renderDataLeak();
  renderExceptions();
  renderChangelog();
  renderStats();
  renderUpdates();
  renderNewVersion();
  byId('name-fa').hidden = language !== 'fa';
  for (const sites of SITE_LISTS) {
    renderSiteList(sites);
    renderError(sites);
  }
  renderHidden();
}

async function save(change) {
  try {
    settings = await updateSettings(change);
  } catch {
    setError(SITE_LISTS[0], 'saveError');
  }
  render();
}

byId('master').addEventListener('change', (event) => save({ master: event.target.checked }));
byId('badge').addEventListener('change', (event) => save({ badge: event.target.checked }));
byId('recommended-exceptions').addEventListener('change', (event) => save({ recommendedExceptions: event.target.checked }));
byId('dataleak').addEventListener('change', (event) => save({ dataLeak: event.target.checked }));
byId('stats-daily').addEventListener('change', (event) => save({ statsDaily: event.target.checked }));
byId('stats-top').addEventListener('change', (event) => save({ statsTopSites: event.target.checked }));
byId('updates-daily').addEventListener('change', (event) => save({ updates: event.target.checked }));

// The worker checks and answers. A page in an incognito window talks to the incognito worker, which
// leaves updates to the regular one and doesn't answer.
byId('updates-check').addEventListener('click', async () => {
  checkAnswer = 'checking';
  renderUpdates();
  const answer = await chrome.runtime.sendMessage({ type: 'updateCheck' }).catch(() => null);
  checkAnswer = !answer ? 'unavailable' : answer.status === 'wait' ? 'wait' : null;
  renderUpdates();
});

// The worker clears, so counts it still holds can't come back. A page in an incognito window talks to
// the incognito worker, which keeps no statistics and doesn't answer: then the page clears them itself.
byId('stats-clear').addEventListener('click', async () => {
  const answer = await chrome.runtime.sendMessage({ type: 'statsClear' }).then((reply) => reply?.ok ?? null, () => null);
  statsCleared = answer ?? await chrome.storage.local.remove(STATS_KEY).then(() => true, () => false);
  renderStats();
});

for (const toggle of document.querySelectorAll('[data-group]')) {
  toggle.addEventListener('change', () => save((current) => ({
    groups: { ...current.groups, [toggle.dataset.group]: toggle.checked },
  })));
}

for (const opener of document.querySelectorAll('[data-opens-lists]')) {
  opener.addEventListener('click', () => {
    const panel = byId(opener.getAttribute('aria-controls'));
    panel.hidden = !panel.hidden;
    opener.setAttribute('aria-expanded', String(!panel.hidden));
  });
}

for (const radio of document.querySelectorAll('input[type="radio"]')) {
  radio.addEventListener('change', () => save({ [radio.name]: radio.value }));
}

for (const sites of SITE_LISTS) {
  const { key, conflicts, form, input, list, duplicate, search, showMore } = sites;

  search.addEventListener('input', () => {
    sites.limit = PAGE_SIZE;
    renderSiteList(sites);
  });
  search.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !search.value) return;
    event.preventDefault();
    search.value = '';
    sites.limit = PAGE_SIZE;
    renderSiteList(sites);
  });
  showMore.addEventListener('click', () => {
    const before = list.children.length;
    sites.limit += PAGE_SIZE;
    renderSiteList(sites);
    // Focus goes to the first new row, so the next Tab doesn't jump back over the page just added.
    list.children[before]?.querySelector('button')?.focus();
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!input.value.trim()) return setError(sites, 'errorEmpty', { domain: EXAMPLE_DOMAIN });
    const domain = normalizeDomain(input.value);
    if (!domain) return setError(sites, 'errorInvalid', { domain: EXAMPLE_DOMAIN });

    const result = addSite(settings[key], domain);
    if (result.status === 'duplicate') return setError(sites, duplicate, { domain });
    if (result.status === 'covered') return setError(sites, 'errorCovered', { domain, parent: result.parent });
    for (const conflict of conflicts) {
      const entry = findOverlap(domain, settings[conflict.key]);
      if (entry) return setError(sites, conflict.error, { domain, entry });
    }

    input.value = '';
    setError(sites, null);
    await save((current) => ({ [key]: addSite(current[key], domain).sites }));
  });

  input.addEventListener('input', () => setError(sites, null));

  list.addEventListener('click', async (event) => {
    const button = event.target.closest('button[data-domain]');
    if (!button) return;
    const { domain } = button.dataset;
    const index = [...list.querySelectorAll('button')].indexOf(button);
    await save((current) => ({ [key]: current[key].filter((entry) => entry !== domain) }));
    // The pressed button is gone, so keyboard focus moves to its neighbour or back to the field.
    const buttons = list.querySelectorAll('button');
    (buttons[Math.min(index, buttons.length - 1)] ?? (search.closest('.search').hidden ? input : search)).focus();
  });
}

byId('hidden-search').addEventListener('input', () => {
  hiddenLimit = PAGE_SIZE;
  renderHidden();
});
byId('hidden-search').addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || !event.target.value) return;
  event.preventDefault();
  event.target.value = '';
  hiddenLimit = PAGE_SIZE;
  renderHidden();
});
byId('hidden-show-more').addEventListener('click', () => {
  const before = byId('hidden-list').children.length;
  hiddenLimit += PAGE_SIZE;
  renderHidden();
  byId('hidden-list').children[before]?.querySelector('button')?.focus();
});
byId('hidden-list').addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-selector]');
  if (!button) return;
  const { site, selector } = button.dataset;
  const index = [...byId('hidden-list').querySelectorAll('button')].indexOf(button);
  const { [HIDDEN_KEY]: stored } = await chrome.storage.local.get(HIDDEN_KEY);
  hidden = removeHidden(stored, site, selector);
  await chrome.storage.local.set({ [HIDDEN_KEY]: hidden });
  renderHidden();
  // The pressed button is gone, so keyboard focus moves to its neighbour or back to the search.
  const buttons = byId('hidden-list').querySelectorAll('button');
  (buttons[Math.min(index, buttons.length - 1)] ?? byId('hidden-search')).focus();
});

const links = new Map([...nav.querySelectorAll('a')].map((link) => [link.hash.slice(1), link]));
const observer = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    for (const link of links.values()) link.removeAttribute('aria-current');
    links.get(entry.target.id).setAttribute('aria-current', 'true');
  }
}, { rootMargin: '-15% 0px -75% 0px' });
for (const id of links.keys()) observer.observe(byId(id));

byId('version').textContent = chrome.runtime.getManifest().version;

buildListRows();

onSettingsChange((next) => {
  settings = next;
  render();
});

onStatsChange((next) => {
  stats = next;
  renderStats();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes[UPDATE_KEY]) return;
  update = changes[UPDATE_KEY].newValue ?? null;
  renderListRows();
  renderUpdates();
  renderNewVersion();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes[HIDDEN_KEY]) return;
  hidden = normalizeHidden(changes[HIDDEN_KEY].newValue);
  renderHidden();
});

onRulesetProblemsChange((next) => {
  problems = next;
  render();
});

render();
