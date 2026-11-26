// SPDX-License-Identifier: GPL-3.0-or-later
// Stores what the element picker hides. The site comes from Chrome's record of the sending frame, never
// from the page, and the selector passes the same check as on every read.
import { siteFromUrl } from '../shared/domains.js';
import { HIDDEN_KEY, addHidden } from '../shared/hidden.js';

let writes = Promise.resolve();

function store(site, selector) {
  const write = writes.then(async () => {
    const { [HIDDEN_KEY]: stored } = await chrome.storage.local.get(HIDDEN_KEY);
    const { status, hidden } = addHidden(stored, site, selector);
    if (status === 'added') await chrome.storage.local.set({ [HIDDEN_KEY]: hidden });
    return status;
  });
  writes = write.catch(() => {});
  return write;
}

// Only CPAB's picker, running in a tab's top frame, may ask.
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message?.type !== 'hideElement') return false;
  const site = sender.id === chrome.runtime.id && sender.tab && sender.frameId === 0 ? siteFromUrl(sender.url ?? '') : null;
  if (!site) {
    reply({ status: 'invalid' });
    return false;
  }
  store(site, message.selector).then((status) => reply({ status }), () => {
    console.error('CPAB could not save a hidden element');
    reply({ status: 'error' });
  });
  return true;
});
