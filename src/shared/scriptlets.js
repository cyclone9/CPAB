// SPDX-License-Identifier: GPL-3.0-or-later
// CPAB's own scriptlets: the names and arguments a rule may use, and what the worker registers for
// them. The code that runs in pages is scriptlets/run.js; this file never ships into a page.
import { wantedRulesets } from './blocking.js';

export const SCRIPTLET_ID_PREFIX = 'scriptlets-';
export const SCRIPTLET_RUNNER = 'scriptlets/run.js';
// The property a data file sets on the page's window for run.js, which deletes it at once.
export const SCRIPTLET_KEY = '__cpabScriptlets';

export const CONSTANTS = Object.freeze(['true', 'false', 'null', 'undefined', '0', '1', "''", 'noopFunc', 'trueFunc', 'falseFunc', 'emptyArr', 'emptyObj']);

const NAME = /^[A-Za-z_$][\w$]*$/;
const MAX_DEPTH = 8;
const MAX_NEEDLE = 200;
// Scriptlets answer ads and blocker warnings. These would let a rule reach a person's identity, the
// address, storage or another window, or another object's prototype.
const REFUSED = new Set(['navigator', 'screen', 'location', 'localStorage', 'sessionStorage', 'indexedDB', 'caches', 'cookieStore',
  'top', 'parent', 'opener', 'frames', '__proto__', 'prototype', 'constructor']);
const REFUSED_ON_DOCUMENT = new Set(['cookie', 'URL', 'documentURI', 'referrer', 'domain']);

export function chainProblem(chain) {
  const parts = chain.split('.');
  if (parts.length > MAX_DEPTH) return 'property chain too deep';
  if (!parts.every((part) => NAME.test(part))) return 'invalid property chain';
  if (parts.some((part) => REFUSED.has(part) || /storage/i.test(part))) return 'property not allowed';
  if (parts.some((part, index) => index > 0 && parts[index - 1] === 'document' && REFUSED_ON_DOCUMENT.has(part))) return 'property not allowed';
  return null;
}

// A plain text to look for, or /a regular expression/.
export function needleProblem(needle, required = true) {
  if (required && !needle) return 'empty needle';
  if (needle.length > MAX_NEEDLE) return 'needle too long';
  if (needle.length > 1 && needle.startsWith('/') && needle.endsWith('/')) {
    try {
      new RegExp(needle.slice(1, -1));
    } catch {
      return 'invalid regular expression';
    }
  }
  return null;
}

const timer = ([needle, delay, ...extra]) => {
  if (extra.length) return 'too many arguments';
  if (delay !== undefined && !/^\d{1,7}$/.test(delay)) return 'invalid delay';
  return needleProblem(needle ?? '');
};

// Each name with the check its arguments must pass: null when they pass.
const SCRIPTLETS = Object.freeze({
  'set-constant': ([chain, value, ...extra]) => (extra.length || value === undefined ? 'needs a property and a value'
    : chainProblem(chain) ?? (CONSTANTS.includes(value) ? null : 'value not allowed')),
  'abort-on-property-read': ([chain, ...extra]) => (extra.length ? 'too many arguments' : chainProblem(chain ?? '')),
  'no-setTimeout-if': timer,
  'no-setInterval-if': timer,
  'addEventListener-defuser': ([type, handler = '', ...extra]) => (extra.length ? 'too many arguments'
    : needleProblem(type ?? '') ?? needleProblem(handler, false)),
});

export const SCRIPTLET_NAMES = Object.freeze(Object.keys(SCRIPTLETS));

// The text inside +js( ): a name, then arguments split on commas. shortcut: no quoting or escaped
// commas, so an argument can't hold a comma; add it when a rule needs one.
export function parseScriptletCall(body) {
  const [name, ...args] = body.split(',').map((part) => part.trim());
  if (!Object.hasOwn(SCRIPTLETS, name)) return { dropped: 'unknown scriptlet' };
  const problem = SCRIPTLETS[name](args);
  return problem ? { dropped: `${name}: ${problem}` } : { call: [name, ...args] };
}

const sitePattern = (domain) => `*://*.${domain}/*`;

// One main-world script per list that has scriptlet rules and is switched on, only on its sites. It
// follows the master switch and the list's own switch like the list's CSS, and a paused site is left out.
export function wantedScriptlets(settings, index) {
  const on = wantedRulesets(settings, index.lists.map(({ id }) => id));
  const paused = settings.pausedSites.map(sitePattern).sort();
  return index.lists.filter(({ id, scriptlets }) => scriptlets && on.includes(id)).map(({ id, scriptlets }) => ({
    id: `${SCRIPTLET_ID_PREFIX}${id}`,
    js: [scriptlets.file, SCRIPTLET_RUNNER],
    matches: scriptlets.sites.map(sitePattern),
    excludeMatches: paused,
    world: 'MAIN',
    runAt: 'document_start',
    allFrames: true,
    matchOriginAsFallback: true,
    persistAcrossSessions: true,
  }));
}
