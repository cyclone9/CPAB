// SPDX-License-Identifier: GPL-3.0-or-later
// What the service worker asks of Chrome, kept free of chrome.* calls so it can be tested.
import { GROUP_RULESETS, PROTECTION_GROUPS, RULESET_IDS } from './settings.js';

// chrome.action can't read CSS variables, so these repeat Ink and Citron from tokens.css.
// test/blocking.test.js fails if the two ever differ.
export const BADGE_COLORS = Object.freeze({ text: '#1A1A11', background: '#D4DE3A' });

export const PAUSED_RULE_ID = 1;
const PAUSED_PRIORITY = 3;

// Above the pause rule, so pausing a page can't let a person's own blocked site through it. What a
// blocked site's pages load is blocked; the site itself is sent to the blocked page, at Adult sites'
// priority, so Continue once past a harmful-site warning can't open a site the person blocked.
export const BLOCKED_RULE_ID = 2;
export const BLOCKED_PAGE_RULE_ID = 5;
const BLOCKED_PRIORITY = 4;

// Allowed addresses and the recommended exceptions sit with the lists' own exceptions: above every list
// block and below the pause rule and a person's blocked sites. Harmful and Adult sites must go above
// the pause rule, so these can never lift them either.
export const ALLOWED_RULE_ID = 3;
export const EXCEPTIONS_RULE_ID = 4;
const ALLOWED_PRIORITY = 2;

// My rules' block rules sit with the lists' own blocks, so a pause, an allowed address or the
// recommended exceptions lift them, as they lift a list's. All of them are one rule.
export const MY_RULES_RULE_ID = 6;
const MY_RULES_PRIORITY = 1;

// Harmful sites warn above all of those, so neither a pause nor an allowed address lifts a warning.
// Continue once is a session rule for one tab, just above the warning. Adult sites sit above both, so
// Continue once on a host that is on both kinds of list never opens it, and such a host always shows
// the blocked page.
export const HARMFUL_PRIORITY = 5;
export const CONTINUE_PRIORITY = 6;
export const ADULT_PRIORITY = 7;

// Chrome replaces only the part a regexFilter matched, so this one runs to the end of the address: the
// path and query never reach the blocked page. \1 is the host, without any user name or port.
export const HOST_OF_ADDRESS = '^https?://(?:[^/?#@]*@)?([^/?#:]+).*';

// The recommended exceptions, as { domains } built from lists/cpab-exceptions.txt.
export const EXCEPTIONS_FILE = 'rules/cpab-exceptions.json';

const ALL_RESOURCE_TYPES = Object.freeze([
  'main_frame', 'sub_frame', 'stylesheet', 'script', 'image', 'font', 'object', 'xmlhttprequest',
  'ping', 'csp_report', 'media', 'websocket', 'webtransport', 'webbundle', 'other',
]);

const DYNAMIC_RULESET = '_dynamic';

// Block rule ids stay below this and allow rule ids above it, in every static ruleset.
export const ALLOW_RULE_ID_BASE = 1000000;

// Dynamic rule ids: the person's own rules stay under 1,000 (today 1 to 6). A list updated from
// cpab.cyclone9.dev runs as a dynamic copy in a range of its own, from its place in RULESET_IDS: block
// rules at base + 1 and up, allow rules at base + 50,001 and up.
export const OWN_RULE_ID_MAX = 999;
const LIST_RANGE = 100000;
const LIST_ALLOW_OFFSET = 50000;

export const listRuleBase = (ruleset) => {
  const index = RULESET_IDS.indexOf(ruleset);
  if (index < 0) throw new Error(`${ruleset} is not a ruleset`);
  return LIST_RANGE * (index + 1);
};

// A list's rule as Chrome holds it in its dynamic copy. Ids as scripts/convert.js writes them, which
// the update schema keeps under 50,000 for block rules and from 1,000,001 to 1,049,999 for allow rules.
export function dynamicRuleId(ruleset, id) {
  const base = listRuleBase(ruleset);
  return id > ALLOW_RULE_ID_BASE ? base + LIST_ALLOW_OFFSET + (id - ALLOW_RULE_ID_BASE) : base + id;
}

// The list a dynamic rule belongs to, and whether it is one of its allow rules. Null for the person's own.
export function dynamicRuleList(id) {
  const index = Math.floor(id / LIST_RANGE) - 1;
  if (index < 0 || index >= RULESET_IDS.length) return null;
  return { ruleset: RULESET_IDS[index], allow: id % LIST_RANGE > LIST_ALLOW_OFFSET };
}

// A ruleset runs only with its group and its own list both on. The master switch stops every group
// except the protection groups, which only their own switches stop.
export function wantedRulesets(settings, declared) {
  const running = (group) => settings.groups[group] && (settings.master || PROTECTION_GROUPS.includes(group));
  const on = Object.entries(GROUP_RULESETS).flatMap(([group, rulesets]) => (running(group) ? rulesets : []));
  return declared.filter((id) => on.includes(id) && settings.lists[id]);
}

// True while at least one harmful-sites list is warning, whatever the master switch says.
export function harmfulRunning(settings) {
  return wantedRulesets(settings, GROUP_RULESETS.harmful).length > 0;
}

export function adultRunning(settings) {
  return wantedRulesets(settings, GROUP_RULESETS.adult).length > 0;
}

export function pausedRules(pausedSites) {
  if (!pausedSites.length) return [];
  return [{
    id: PAUSED_RULE_ID,
    priority: PAUSED_PRIORITY,
    action: { type: 'allowAllRequests' },
    condition: { requestDomains: [...pausedSites], resourceTypes: ['main_frame', 'sub_frame'] },
  }];
}

// The person's own list follows the master switch and nothing else. `redirect` is where a blocked site's
// page goes: ownBlockedRedirect() in shared/harmful.js, with this extension's ID.
export function blockedRules(settings, redirect) {
  if (!settings.master || !settings.blockedSites.length) return [];
  return [{
    id: BLOCKED_RULE_ID,
    priority: BLOCKED_PRIORITY,
    action: { type: 'block' },
    condition: { requestDomains: [...settings.blockedSites], resourceTypes: ALL_RESOURCE_TYPES.filter((type) => type !== 'main_frame') },
  }, {
    id: BLOCKED_PAGE_RULE_ID,
    priority: ADULT_PRIORITY,
    action: { type: 'redirect', redirect: { ...redirect } },
    condition: { requestDomains: [...settings.blockedSites], regexFilter: HOST_OF_ADDRESS, resourceTypes: ['main_frame'] },
  }];
}

// Follows the master switch, like the lists.
export function myRulesRules(settings) {
  if (!settings.master || !settings.myRules.length) return [];
  return [{
    id: MY_RULES_RULE_ID,
    priority: MY_RULES_PRIORITY,
    action: { type: 'block' },
    condition: { requestDomains: [...settings.myRules], resourceTypes: ALL_RESOURCE_TYPES.filter((type) => type !== 'main_frame') },
  }];
}

// The addresses never blocked: the person's own, then the recommended exceptions while their switch is on.
export function allowedDomains(settings, exceptions) {
  return [...settings.allowedSites, ...(settings.recommendedExceptions ? exceptions : [])];
}

// Both follow the master switch, since with it off nothing is blocked for them to lift.
export function allowedRules(settings, exceptions) {
  if (!settings.master) return [];
  const rule = (id, domains) => ({
    id,
    priority: ALLOWED_PRIORITY,
    action: { type: 'allow' },
    condition: { requestDomains: [...domains], resourceTypes: [...ALL_RESOURCE_TYPES] },
  });
  const rules = [];
  if (settings.allowedSites.length) rules.push(rule(ALLOWED_RULE_ID, settings.allowedSites));
  if (settings.recommendedExceptions && exceptions.length) rules.push(rule(EXCEPTIONS_RULE_ID, exceptions));
  return rules;
}

// The popup's split of the count, in display order. A group joins by adding one entry: it lists every
// ruleset it owns, because each list keeps its own ruleset and one switch can cover several lists.
export const BLOCK_GROUPS = Object.freeze([
  Object.freeze({ label: 'groupAds', rulesets: GROUP_RULESETS.ads }),
  Object.freeze({ label: 'groupTrackers', rulesets: GROUP_RULESETS.trackers }),
  Object.freeze({ label: 'groupPopups', rulesets: GROUP_RULESETS.popups }),
  Object.freeze({ label: 'groupWidgets', rulesets: GROUP_RULESETS.widgets }),
  Object.freeze({ label: 'harmful', rulesets: GROUP_RULESETS.harmful }),
  Object.freeze({ label: 'groupYourSites', rulesets: Object.freeze([DYNAMIC_RULESET]) }),
]);

// Which list a match came from, with an updated list's dynamic copy counted as that list.
function matchedList({ rulesetId, ruleId }) {
  if (rulesetId !== DYNAMIC_RULESET) return { ruleset: rulesetId, block: ruleId <= ALLOW_RULE_ID_BASE };
  const list = dynamicRuleList(ruleId);
  if (list) return { ruleset: list.ruleset, block: !list.allow };
  const own = ruleId === BLOCKED_RULE_ID ? 'blocked' : ruleId === MY_RULES_RULE_ID ? 'myRules' : null;
  return { ruleset: DYNAMIC_RULESET, block: Boolean(own), own };
}

// getMatchedRules also reports allow rules and the pause rule, which block nothing. Adult sites never
// count anywhere (privacy.md).
const blockMatches = (matches) => matches
  .map(({ rule }) => matchedList(rule))
  .filter(({ ruleset, block }) => block && !GROUP_RULESETS.adult.includes(ruleset));

export function countBlocked(matches) {
  return blockMatches(matches).length;
}

// One { label, count } per group that blocked something. Groups with nothing are left out.
export function splitBlocked(matches, groups = BLOCK_GROUPS) {
  const blocked = blockMatches(matches);
  return groups
    .map(({ label, rulesets }) => ({ label, count: blocked.filter(({ ruleset }) => rulesets.includes(ruleset)).length }))
    .filter(({ count }) => count > 0);
}

// One { ruleset, own, count } per list that blocked something, largest first. The person's Blocked sites
// and My rules share the dynamic ruleset, so `own` ('blocked' or 'myRules') tells them apart.
export function splitBlockedByList(matches) {
  const lists = new Map();
  for (const { ruleset, own = null } of blockMatches(matches)) {
    const key = own ?? ruleset;
    const entry = lists.get(key) ?? { ruleset, own, count: 0 };
    entry.count += 1;
    lists.set(key, entry);
  }
  return [...lists.values()].sort((a, b) => b.count - a.count);
}
