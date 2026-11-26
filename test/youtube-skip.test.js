// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { normalizeSettings } from '../src/shared/settings.js';

const source = readFileSync(new URL('../src/content/youtube-skip.js', import.meta.url), 'utf8');
const manifest = JSON.parse(readFileSync(new URL('../src/manifest.json', import.meta.url), 'utf8'));
const tick = (ms = 150) => new Promise((done) => setTimeout(done, ms));

const button = ({ visible = true, disabled = false } = {}) => {
  const self = { visible, disabled, clicks: 0, click: () => { self.clicks += 1; }, checkVisibility: () => self.visible };
  return self;
};

// Runs the real content script against a stub page: `players` are the players the page has, each a list
// of the Skip buttons inside it.
async function runSkip({ hostname = 'www.youtube.com', settings, players }) {
  const listeners = [];
  const observers = [];
  const document = {
    documentElement: {},
    querySelectorAll: () => players.map((buttons) => ({ querySelectorAll: () => buttons })),
  };
  class MutationObserver {
    constructor(callback) { this.callback = callback; this.on = false; observers.push(this); }
    observe() { this.on = true; }
    disconnect() { this.on = false; }
  }
  const chrome = {
    storage: {
      local: { get: async () => ({ settings }) },
      onChanged: { addListener: (listener) => listeners.push(listener) },
    },
  };
  vm.runInNewContext(source, { chrome, document, location: { hostname }, MutationObserver, setTimeout, performance });
  await tick();
  return {
    mutate: async () => { for (const observer of observers.filter(({ on }) => on)) observer.callback([]); await tick(); },
    change: async (next) => { for (const listener of listeners) listener({ settings: { newValue: next } }, 'local'); await tick(); },
  };
}

test('it is on by default and stored as its own switch', () => {
  assert.equal(normalizeSettings(undefined).youtubeSkip, true);
  assert.equal(normalizeSettings({ youtubeSkip: false }).youtubeSkip, false);
});

test('the manifest runs it on YouTube only, in the top frame, in the isolated world', () => {
  const script = manifest.content_scripts.find(({ js }) => js.includes('content/youtube-skip.js'));
  assert.deepEqual(script.matches, ['https://www.youtube.com/*', 'https://m.youtube.com/*', 'https://music.youtube.com/*']);
  assert.equal(script.all_frames, undefined);
  assert.equal(script.world, undefined);
});

test('a visible, enabled Skip button inside the player is pressed once', async () => {
  const skip = button();
  const page = await runSkip({ settings: undefined, players: [[skip]] });
  assert.equal(skip.clicks, 1);
  await page.mutate();
  assert.equal(skip.clicks, 1, 'not again within a second');
});

test('a hidden or disabled button is left alone, and the first pressable one is pressed', async () => {
  const hidden = button({ visible: false });
  const disabled = button({ disabled: true });
  const ready = button();
  await runSkip({ settings: undefined, players: [[hidden, disabled], [ready]] });
  assert.deepEqual([hidden.clicks, disabled.clicks, ready.clicks], [0, 0, 1]);
});

test('a button that appears later is pressed after the next change in the page', async () => {
  const later = button({ visible: false });
  const page = await runSkip({ settings: undefined, players: [[later]] });
  assert.equal(later.clicks, 0);
  later.visible = true;
  await page.mutate();
  assert.equal(later.clicks, 1);
});

test('the switch, the master switch and a paused youtube.com stop it', async () => {
  for (const settings of [{ youtubeSkip: false }, { master: false }, { pausedSites: ['youtube.com'] }]) {
    const skip = button();
    const page = await runSkip({ settings, players: [[skip]] });
    await page.mutate();
    assert.equal(skip.clicks, 0, JSON.stringify(settings));
  }
  const other = button();
  await runSkip({ settings: { pausedSites: ['example.com'] }, players: [[other]] });
  assert.equal(other.clicks, 1);
});

test('turning the switch off or on applies to the open page', async () => {
  const skip = button({ visible: false });
  const page = await runSkip({ settings: undefined, players: [[skip]] });
  await page.change({ youtubeSkip: false });
  skip.visible = true;
  await page.mutate();
  assert.equal(skip.clicks, 0);
  await page.change({ youtubeSkip: true });
  assert.equal(skip.clicks, 1);
});
