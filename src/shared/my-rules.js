// SPDX-License-Identifier: GPL-3.0-or-later
// My rules: the small part of the filter syntax a person can type or paste, and the export file that carries
// their own lists. Both are untrusted input, so every entry passes the same checks as the forms in Settings.
// Block rules are stored in settings.myRules as hosts; allow rules go to Allowed addresses and hiding rules
// to Hidden elements, so each kind of rule has one place it is kept.
import { addSite, findOverlap, normalizeDomain } from './domains.js';
import { addHidden, hiddenSelectorProblem, normalizeHidden } from './hidden.js';

export const MAX_MY_RULES = 1000;
export const EXPORT_FORMAT = 'cpab-rules';
export const EXPORT_VERSION = 1;
export const MAX_IMPORT_BYTES = 1024 * 1024;

// The site lists an export carries, in the order an import merges them: each one is checked against the
// lists merged before it, as the forms check a new entry.
const SITE_LISTS = ['myRules', 'pausedSites', 'blockedSites', 'allowedSites'];
const CONFLICTS = { pausedSites: ['blockedSites'], blockedSites: ['pausedSites', 'allowedSites'], allowedSites: ['blockedSites'] };

const HOST_RULE = /^(@@)?\|\|([^|^]+)\^$/;
const BARE_HOST = /^[a-z0-9.-]+$/i;

// A host as a rule names it: no scheme, path or port, only what normalizeDomain keeps.
const ruleHost = (text) => (BARE_HOST.test(text) ? normalizeDomain(text) : null);

// One line: null for a blank or comment line, { error } for anything this subset can't express.
export function parseRuleLine(raw) {
  const line = raw.trim();
  if (!line || line.startsWith('!')) return null;
  if (/#@[?$%]?#/.test(line)) return { error: 'exception' };
  if (/#[?$%]#|##\+js|##\^/.test(line)) return { error: 'procedural' };
  const hide = line.indexOf('##');
  if (hide >= 0) {
    const sites = line.slice(0, hide).split(',').map((site) => site.trim());
    const selector = line.slice(hide + 2).trim();
    if (!line.slice(0, hide).trim()) return { error: 'generic' };
    const hosts = sites.map(ruleHost);
    if (hosts.some((host) => !host)) return { error: 'host' };
    if (hiddenSelectorProblem(selector)) return { error: 'selector' };
    return { hide: [...new Set(hosts)].map((site) => ({ site, selector })) };
  }
  if (/^(@@)?\//.test(line)) return { error: 'regex' };
  if (line.includes('$')) return { error: 'options' };
  const match = line.match(HOST_RULE);
  if (!match) return { error: 'format' };
  const host = ruleHost(match[2]);
  if (!host) return { error: 'host' };
  return match[1] ? { allow: host } : { block: host };
}

// Every line, with line numbers from 1 for the error list.
export function parseMyRules(text) {
  const parsed = { block: [], allow: [], hide: [], errors: [] };
  String(text ?? '').split(/\r?\n/).forEach((raw, index) => {
    const line = index + 1;
    const result = parseRuleLine(raw);
    if (!result) return;
    if (result.error) parsed.errors.push({ line, code: result.error, text: raw.trim() });
    else if (result.block) parsed.block.push(result.block);
    else if (result.allow) parsed.allow.push({ line, host: result.allow, text: raw.trim() });
    else parsed.hide.push(...result.hide.map((entry) => ({ line, ...entry, text: raw.trim() })));
  });
  return parsed;
}

export const formatMyRules = (hosts) => hosts.map((host) => `||${host}^`).join('\n');

// What Save does: the block rules replace My rules, allow and hiding rules are added to their lists.
// Nothing is applied when any line is wrong, as the forms add nothing on an error.
export function saveMyRules(settings, hidden, text) {
  const parsed = parseMyRules(text);
  const errors = [...parsed.errors];
  const myRules = [...new Set(parsed.block)].sort();
  let allowedSites = settings.allowedSites;
  let allowedAdded = 0;
  for (const { line, host, text: rule } of parsed.allow) {
    if (findOverlap(host, settings.blockedSites)) {
      errors.push({ line, code: 'conflict', text: rule });
      continue;
    }
    const result = addSite(allowedSites, host);
    if (result.status === 'added') allowedAdded += 1;
    allowedSites = result.sites;
  }
  let nextHidden = normalizeHidden(hidden);
  let hiddenAdded = 0;
  for (const { line, site, selector, text: rule } of parsed.hide) {
    const result = addHidden(nextHidden, site, selector);
    if (result.status === 'full') errors.push({ line, code: 'full', text: rule });
    if (result.status === 'added') hiddenAdded += 1;
    nextHidden = result.hidden;
  }
  if (errors.length) return { errors: errors.sort((a, b) => a.line - b.line) };
  if (myRules.length > MAX_MY_RULES) return { errors: [], limit: true };
  return {
    errors: [],
    patch: { myRules, allowedSites },
    hidden: nextHidden,
    moved: { allowed: allowedAdded, hidden: hiddenAdded },
  };
}

// The person's own lists, never the switches, statistics or update data.
export function exportRules(settings, hidden) {
  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    ...Object.fromEntries(SITE_LISTS.map((key) => [key, [...settings[key]]])),
    hiddenElements: normalizeHidden(hidden),
  };
}

export function exportFileName(date) {
  const pad = (number) => String(number).padStart(2, '0');
  return `cpab-rules-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.json`;
}

const isPlainObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

// The file as read, or { error }. Every entry must already be in the form CPAB stores it, as an export
// writes it: one entry CPAB can't use refuses the whole file.
export function readImport(text, size) {
  if (size > MAX_IMPORT_BYTES) return { error: 'tooBig' };
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    return { error: 'notCpab' };
  }
  if (!isPlainObject(value) || value.format !== EXPORT_FORMAT) return { error: 'notCpab' };
  if (value.version !== EXPORT_VERSION) return { error: 'version' };
  const data = {};
  for (const key of SITE_LISTS) {
    const entries = value[key] ?? [];
    if (!Array.isArray(entries) || !entries.every((entry) => typeof entry === 'string' && normalizeDomain(entry) === entry)) return { error: 'invalid' };
    data[key] = entries;
  }
  const hidden = value.hiddenElements ?? {};
  if (!isPlainObject(hidden)) return { error: 'invalid' };
  for (const [site, selectors] of Object.entries(hidden)) {
    if (normalizeDomain(site) !== site || !Array.isArray(selectors) || selectors.some((selector) => hiddenSelectorProblem(selector))) return { error: 'invalid' };
  }
  data.hiddenElements = hidden;
  return { data };
}

// Adds a read file to the current lists, never replacing or removing anything. An entry the lists
// already cover is left out quietly; one that conflicts with another list or goes over a cap is skipped
// and counted.
export function mergeImport(settings, hidden, data) {
  const patch = {};
  const added = {};
  let skipped = 0;
  const current = (key) => patch[key] ?? settings[key];
  for (const key of SITE_LISTS) {
    let sites = settings[key];
    added[key] = 0;
    for (const domain of data[key]) {
      if ((CONFLICTS[key] ?? []).some((other) => findOverlap(domain, current(other)))) {
        skipped += 1;
        continue;
      }
      const result = addSite(sites, domain);
      if (result.status !== 'added') continue;
      if (key === 'myRules' && result.sites.length > MAX_MY_RULES) {
        skipped += 1;
        continue;
      }
      sites = result.sites;
      added[key] += 1;
    }
    patch[key] = sites;
  }
  let nextHidden = normalizeHidden(hidden);
  added.hiddenElements = 0;
  for (const [site, selectors] of Object.entries(data.hiddenElements)) {
    for (const selector of selectors) {
      const result = addHidden(nextHidden, site, selector);
      if (result.status === 'added') added.hiddenElements += 1;
      if (result.status === 'full') skipped += 1;
      nextHidden = result.hidden;
    }
  }
  return { patch, hidden: nextHidden, added, skipped };
}
