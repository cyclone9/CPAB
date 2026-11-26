// SPDX-License-Identifier: GPL-3.0-or-later
// What differs in Firefox, found from the extension's own address, never from the user agent. Imported
// only by extension pages and the background, since it reads chrome.runtime.
export const IS_FIREFOX = chrome.runtime.getURL('').startsWith('moz-extension://');

// The error webRequest.onErrorOccurred gives a request a declarativeNetRequest rule blocked. Another
// extension's block reads the same in both browsers.
export const BLOCKED_ERROR = IS_FIREFOX ? 'NS_ERROR_ABORT' : 'net::ERR_BLOCKED_BY_CLIENT';

// What names CPAB's own pages in a redirect rule: Chrome's fixed extension ID, or the moz-extension://
// address Firefox gives each install.
export const PAGE_REF = IS_FIREFOX ? chrome.runtime.getURL('') : chrome.runtime.id;

// Firefox allows 5,000 dynamic rules and the daily list data needs about 24,000, so the Firefox build
// keeps the lists it ships with and makes no update request.
export const UPDATES_AVAILABLE = !IS_FIREFOX;
