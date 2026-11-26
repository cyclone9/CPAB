// SPDX-License-Identifier: GPL-3.0-or-later
import { STRINGS } from './strings.js';

export function resolveLanguage(preference, uiLanguage) {
  if (preference === 'en' || preference === 'fa') return preference;
  return String(uiLanguage ?? '').toLowerCase().startsWith('fa') ? 'fa' : 'en';
}

// Firefox gives the extension a moz-extension:// address. There a string with a "<key>OnFirefox" twin, one
// that names Chrome or the daily list request, reads as that twin.
const FIREFOX = globalThis.chrome?.runtime?.getURL?.('').startsWith('moz-extension://') ?? false;

export function t(language, key) {
  const text = (FIREFOX && STRINGS[language][`${key}OnFirefox`]) || STRINGS[language][key];
  if (text === undefined) throw new Error(`no string "${key}" in ${language}`);
  return text;
}

const LOCALES = { en: 'en', fa: 'fa-IR' };

export function formatNumber(language, value) {
  return new Intl.NumberFormat(LOCALES[language]).format(value);
}

const YEAR_SEPARATORS = { en: ', ', fa: '، ' };

// Years as written in a sentence, with no thousands separator: "2012, 2021".
export function formatYears(language, years) {
  const number = new Intl.NumberFormat(LOCALES[language], { useGrouping: false });
  return years.map((year) => number.format(year)).join(YEAR_SEPARATORS[language]);
}

// A YYYY-MM-DD date. Persian uses the Solar Hijri calendar, the fa-IR default.
export function formatDate(language, date) {
  return new Intl.DateTimeFormat(LOCALES[language], { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));
}

// A YYYY-MM month in the Gregorian calendar in both languages, as "March 2025" or «مارس ۲۰۲۵».
export function formatMonth(language, month) {
  return new Intl.DateTimeFormat(LOCALES[language], { year: 'numeric', month: 'long', calendar: 'gregory', timeZone: 'UTC' })
    .format(new Date(`${month}-01T00:00:00Z`));
}

// A moment, such as a check's time, as a date and time on this device's clock.
export function formatDateTime(language, time) {
  return new Intl.DateTimeFormat(LOCALES[language], { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(time));
}

export function format(language, key, params = {}) {
  return t(language, key).replace(/\{(\w+)\}/g, (_, name) => params[name]);
}
