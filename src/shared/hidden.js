// SPDX-License-Identifier: GPL-3.0-or-later
// The elements a person hid with the picker: { site: [selector, ...] }, stored on the device only. The site is
// the tab's host without www, as siteFromUrl gives it. src/content/hide.js reads the same key and repeats the
// cheap part of this check, because a content script can't import.
import { selectorProblem } from './css-safety.js';
import { normalizeDomain } from './domains.js';

export const HIDDEN_KEY = 'hiddenElements';
export const MAX_SELECTORS_PER_SITE = 200;
export const MAX_SELECTOR_LENGTH = 500;

// Why a picked selector can't be stored or applied, or null.
export function hiddenSelectorProblem(selector) {
  if (typeof selector !== 'string' || !selector.trim()) return 'invalid selector';
  if (selector.length > MAX_SELECTOR_LENGTH) return 'too long';
  if (/[;<]/.test(selector)) return 'invalid character';
  return selectorProblem(selector);
}

// Stored data can come from an older version or be edited by hand, so only valid entries survive.
export function normalizeHidden(stored) {
  const hidden = {};
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return hidden;
  for (const [key, selectors] of Object.entries(stored)) {
    const site = normalizeDomain(key);
    if (site !== key || !Array.isArray(selectors)) continue;
    const kept = [...new Set(selectors.filter((selector) => !hiddenSelectorProblem(selector)))].slice(0, MAX_SELECTORS_PER_SITE);
    if (kept.length) hidden[site] = kept;
  }
  return hidden;
}

// status: 'added', 'duplicate', 'full' or 'invalid'. The map is new only when something was added.
export function addHidden(stored, site, selector) {
  const hidden = normalizeHidden(stored);
  if (!site || normalizeDomain(site) !== site || hiddenSelectorProblem(selector)) return { status: 'invalid', hidden };
  const selectors = hidden[site] ?? [];
  if (selectors.includes(selector)) return { status: 'duplicate', hidden };
  if (selectors.length >= MAX_SELECTORS_PER_SITE) return { status: 'full', hidden };
  return { status: 'added', hidden: { ...hidden, [site]: [...selectors, selector] } };
}

export function removeHidden(stored, site, selector) {
  const hidden = normalizeHidden(stored);
  const kept = (hidden[site] ?? []).filter((entry) => entry !== selector);
  if (kept.length) hidden[site] = kept;
  else delete hidden[site];
  return hidden;
}

export function removeHiddenSite(stored, site) {
  const { [site]: _removed, ...hidden } = normalizeHidden(stored);
  return hidden;
}
