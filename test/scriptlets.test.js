// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import vm from 'node:vm';
import { convertScriptlets, formatScriptletReport, scriptletData } from '../scripts/convert-scriptlets.js';
import { servedFiles } from '../scripts/data-files.js';
import { LISTS } from '../scripts/lists.config.js';
import { scriptChanges, scriptList, wantedScripts } from '../src/shared/css.js';
import { SCRIPTLET_KEY, SCRIPTLET_NAMES, chainProblem, parseScriptletCall, wantedScriptlets } from '../src/shared/scriptlets.js';
import { normalizeSettings } from '../src/shared/settings.js';

const RUNNER = readFileSync(new URL('../src/scriptlets/run.js', import.meta.url), 'utf8');

test('the four scriptlets, with their arguments checked', () => {
  assert.deepEqual(SCRIPTLET_NAMES, ['set-constant', 'abort-on-property-read', 'no-setTimeout-if', 'no-setInterval-if', 'addEventListener-defuser']);
  assert.deepEqual(parseScriptletCall('set-constant, ads.show , true'), { call: ['set-constant', 'ads.show', 'true'] });
  assert.deepEqual(parseScriptletCall("set-constant, adsOn, ''").call, ['set-constant', 'adsOn', "''"]);
  assert.deepEqual(parseScriptletCall('no-setTimeout-if, /adb(lock)?/, 1000').call, ['no-setTimeout-if', '/adb(lock)?/', '1000']);
  assert.deepEqual(parseScriptletCall('addEventListener-defuser, load').call, ['addEventListener-defuser', 'load']);
  const dropped = (body) => parseScriptletCall(body).dropped;
  assert.equal(dropped('set, adsOn, true'), 'unknown scriptlet');
  assert.equal(dropped('trusted-set-constant, a, b'), 'unknown scriptlet');
  assert.equal(dropped('toString'), 'unknown scriptlet');
  assert.equal(dropped('set-constant, adsOn, alert(1)'), 'set-constant: value not allowed');
  assert.equal(dropped('set-constant, adsOn, 2'), 'set-constant: value not allowed');
  assert.equal(dropped('set-constant, adsOn'), 'set-constant: needs a property and a value');
  assert.equal(dropped('set-constant, a[0], true'), 'set-constant: invalid property chain');
  assert.equal(dropped('abort-on-property-read, a, b'), 'abort-on-property-read: too many arguments');
  assert.equal(dropped('no-setTimeout-if, '), 'no-setTimeout-if: empty needle');
  assert.equal(dropped('no-setInterval-if, x, soon'), 'no-setInterval-if: invalid delay');
  assert.equal(dropped('no-setTimeout-if, /(/'), 'no-setTimeout-if: invalid regular expression');
  assert.equal(dropped('addEventListener-defuser, '), 'addEventListener-defuser: empty needle');
});

test('a chain never reaches identity, the address, storage or a prototype', () => {
  for (const chain of [
    'navigator.userAgent', 'window.navigator.webdriver', 'screen.width', 'location.href', 'document.cookie', 'document.URL',
    'document.referrer', 'document.domain', 'localStorage', 'window.sessionStorage.x', 'app.storageKey', 'indexedDB',
    'a.__proto__.b', 'Object.prototype.x', 'a.constructor', 'top.ads', 'parent.ads', 'opener.x',
  ]) assert.equal(chainProblem(chain), 'property not allowed', chain);
  for (const chain of ['adsOn', 'window.adsShow', 'document.adsLoaded', 'app.config.showAds', 'cookieless']) assert.equal(chainProblem(chain), null, chain);
});

test('lines become a table by site, and everything else is counted by reason', () => {
  const result = convertScriptlets([
    '! a comment',
    'site.ir,www.other.ir##+js(set-constant, adsOn, true)',
    'site.ir##+js(set-constant, adsOn, true)',
    'site.ir##+js(no-setTimeout-if, adblock)',
    '##+js(set-constant, adsOn, true)',
    'site.ir#@#+js(set-constant, adsOn, true)',
    'site.ir,~sub.site.ir##+js(set-constant, adsOn, true)',
    'site.*##+js(set-constant, adsOn, true)',
    'site.ir##+js(set-constant, navigator.userAgent, null)',
    'site.ir##.ad',
    '||ads.example^',
  ].join('\n'));
  assert.deepEqual(result.table, {
    'site.ir': [['set-constant', 'adsOn', 'true'], ['no-setTimeout-if', 'adblock']],
    'www.other.ir': [['set-constant', 'adsOn', 'true']],
  });
  assert.equal(result.read, 8);
  assert.equal(result.converted, 3);
  assert.deepEqual(result.dropped, {
    'scriptlet needs a site': 1,
    'scriptlet exception': 1,
    'scriptlet with a site left out': 1,
    'wildcard domain': 1,
    'set-constant: property not allowed': 1,
  });
  assert.match(formatScriptletReport('List', result), /^List scriptlets: read 8, converted 3, dropped 5, on 2 sites/);
});

test('CPAB\'s own rules ship with no scriptlet rule, and it is the only list that may carry them', () => {
  assert.deepEqual(LISTS.filter((list) => list.scriptlets).map(({ name }) => name), ['cpab-own']);
  const own = readFileSync(new URL('../lists/cpab-own.txt', import.meta.url), 'utf8');
  assert.deepEqual(convertScriptlets(own).table, {});
});

test('the data file is one statement, with the table only inside a string', () => {
  const table = { 'site.ir': [['set-constant', 'a', 'true']], 'x.ir': [['no-setTimeout-if', '"); alert(1); ("']] };
  const text = scriptletData(table, 'GPL-3.0-or-later');
  const lines = text.trimEnd().split('\n');
  assert.equal(lines[0], '// SPDX-License-Identifier: GPL-3.0-or-later');
  assert.match(lines[1], /^Object\.defineProperty\(self, "__cpabScriptlets", \{ configurable: true, value: JSON\.parse\("(?:[^"\\]|\\.)*"\) \}\);$/);
  const context = vm.createContext({});
  vm.runInContext(`globalThis.self = globalThis;${text}`, context);
  assert.deepEqual(JSON.parse(JSON.stringify(context.__cpabScriptlets)), table);
});

test('run.js and the data file agree on the key', () => {
  assert.ok(RUNNER.includes(`const KEY = '${SCRIPTLET_KEY}';`));
});

test('the page-world code makes no request, runs no strings and reaches no extension API', () => {
  const banned = /\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|\beval\s*\(|Function\s*\(|\bimport\s*\(|importScripts|\bchrome\.|\bbrowser\.|localStorage|sessionStorage|indexedDB|document\.cookie|postMessage|console\./;
  const dir = new URL('../src/scriptlets/', import.meta.url);
  const files = readdirSync(dir);
  assert.deepEqual(files, ['run.js']);
  for (const name of files) {
    const code = readFileSync(new URL(name, dir), 'utf8').replace(/^\s*\/\/.*$/gm, '');
    assert.equal(code.match(banned)?.[0], undefined, name);
  }
});

// A small page world: the data file, run.js, then the page's own code, in one vm context.
function page(table, origin = 'https://www.site.ir') {
  const timers = [];
  const listeners = [];
  const context = vm.createContext({ URL, origin, timers, listeners });
  vm.runInContext(`
    globalThis.self = globalThis;
    globalThis.EventTarget = class { addEventListener(type, listener) { listeners.push([type, listener.name]); } };
    Object.setPrototypeOf(globalThis, EventTarget.prototype);
    let next = 1;
    globalThis.setTimeout = (handler, ms) => { timers.push(['timeout', typeof handler === 'function' ? handler.name : handler, ms]); return next++; };
    globalThis.setInterval = (handler, ms) => { timers.push(['interval', typeof handler === 'function' ? handler.name : handler, ms]); return next++; };
  `, context);
  vm.runInContext(scriptletData(table, 'GPL-3.0-or-later'), context);
  vm.runInContext(RUNNER, context);
  return { run: (code) => vm.runInContext(code, context), timers, listeners };
}

test('set-constant holds its value against the page, now and along a chain the page builds later', () => {
  const world = page({ 'site.ir': [['set-constant', 'adsOn', 'true'], ['set-constant', 'app.config.blocked', 'false'], ['set-constant', 'check', 'noopFunc']] });
  assert.equal(world.run('adsOn = false; adsOn'), true);
  assert.equal(world.run('app = { config: { blocked: true, other: 1 } }; [app.config.blocked, app.config.other]').join(), 'false,1');
  assert.equal(world.run('app.config = { blocked: true }; app.config.blocked'), false);
  assert.equal(world.run('typeof check === "function" && check() === undefined'), true);
});

test('abort-on-property-read throws on reading', () => {
  const world = page({ 'site.ir': [['abort-on-property-read', 'adBlockCheck']] });
  assert.equal(world.run('try { adBlockCheck; "read" } catch (error) { error instanceof ReferenceError }'), true);
});

test('timers whose callback matches are never scheduled, and others are', () => {
  const world = page({ 'site.ir': [['no-setTimeout-if', 'showWarning'], ['no-setInterval-if', '/ad[bB]lock/', '500']] });
  world.run('setTimeout(function showWarning() {}, 10); setTimeout(function other() {}, 10)');
  world.run('setInterval(function adblockLoop() {}, 500); setInterval(function adblockLoop() {}, 900); setInterval(function fine() {}, 500)');
  assert.deepEqual(world.timers.map(([kind, name]) => `${kind}:${name}`), ['timeout:noop', 'timeout:other', 'interval:noop', 'interval:adblockLoop', 'interval:fine']);
  assert.equal(world.run('typeof setTimeout(function showWarning() {}, 1)'), 'number');
});

test('addEventListener-defuser keeps matching listeners out', () => {
  const world = page({ 'site.ir': [['addEventListener-defuser', 'load', 'detect'], ['addEventListener-defuser', 'scroll']] });
  world.run('addEventListener("load", function detectBlocker() {}); addEventListener("load", function other() {}); addEventListener("scroll", function any() {}); addEventListener("click", function any() {})');
  assert.deepEqual(world.listeners.map((entry) => [...entry]), [['load', 'other'], ['click', 'any']]);
});

test('rules apply on the named site and below it, never elsewhere, and the data is gone from the page', () => {
  const table = { 'site.ir': [['set-constant', 'adsOn', 'true']] };
  assert.equal(page(table, 'https://a.b.site.ir').run('adsOn = false; adsOn'), true);
  assert.equal(page(table, 'https://othersite.ir').run('adsOn = false; adsOn'), false);
  assert.equal(page(table, 'null').run('adsOn = false; adsOn'), false);
  const world = page(table);
  assert.equal(world.run(`"${SCRIPTLET_KEY}" in self`), false);
});

test('one rule that fails never stops the next', () => {
  const world = page({ 'site.ir': [['no-setTimeout-if'], ['unknown'], ['set-constant', 'adsOn', 'true']] }, 'https://site.ir');
  assert.equal(world.run('adsOn = false; adsOn'), true);
});

const INDEX = {
  seed: 'x',
  lists: [
    { id: 'ads', sites: 's1', generic: 'a.css', genericOff: [], scriptlets: null },
    { id: 'cpab-own', sites: 's2', generic: null, genericOff: [], scriptlets: { file: 'scriptlets/ads-cpab-own.data.js', sites: ['site.ir', 'other.ir'] } },
  ],
};

test('a list with scriptlet rules registers one main-world script on its sites, in every frame', () => {
  assert.deepEqual(wantedScriptlets(normalizeSettings({}), INDEX), [{
    id: 'scriptlets-cpab-own',
    js: ['scriptlets/ads-cpab-own.data.js', 'scriptlets/run.js'],
    matches: ['*://*.site.ir/*', '*://*.other.ir/*'],
    excludeMatches: [],
    world: 'MAIN',
    runAt: 'document_start',
    allFrames: true,
    matchOriginAsFallback: true,
    persistAcrossSessions: true,
  }]);
  assert.equal(scriptList('scriptlets-cpab-own'), 'cpab-own');
});

test('scriptlets follow the master switch, the Ads group, the list\'s switch and paused sites', () => {
  const ids = (settings) => wantedScriptlets(normalizeSettings(settings), INDEX).map(({ id }) => id);
  assert.deepEqual(ids({ master: false }), []);
  assert.deepEqual(ids({ groups: { ads: false } }), []);
  assert.deepEqual(ids({ lists: { 'cpab-own': false } }), []);
  const [paused] = wantedScriptlets(normalizeSettings({ pausedSites: ['site.ir'] }), INDEX);
  assert.deepEqual(paused.excludeMatches, ['*://*.site.ir/*']);
  assert.deepEqual(wantedScriptlets(normalizeSettings({}), { lists: [{ ...INDEX.lists[1], scriptlets: null }] }), []);
});

test('reconciling scriptlet scripts beside the CSS ones', () => {
  const all = (settings) => [...wantedScripts(normalizeSettings(settings), INDEX), ...wantedScriptlets(normalizeSettings(settings), INDEX)];
  const wanted = all({});
  assert.deepEqual(scriptChanges(wanted, wanted), { remove: [], add: [], update: [] });
  assert.deepEqual(scriptChanges(all({ lists: { 'cpab-own': false } }), wanted).remove, ['scriptlets-cpab-own']);
  const { update } = scriptChanges(all({ pausedSites: ['site.ir'] }), wanted);
  assert.deepEqual(update.find(({ id }) => id === 'scriptlets-cpab-own'), {
    id: 'scriptlets-cpab-own',
    js: ['scriptlets/ads-cpab-own.data.js', 'scriptlets/run.js'],
    matches: ['*://*.site.ir/*', '*://*.other.ir/*'],
    excludeMatches: ['*://*.site.ir/*'],
    persistAcrossSessions: true,
  });
  const reordered = wanted.map((script) => (script.js ? { ...script, js: [...script.js].reverse() } : script));
  assert.deepEqual(scriptChanges(wanted, reordered).update.map(({ id }) => id), ['scriptlets-cpab-own']);
  const moved = wanted.map((script) => (script.js ? { ...script, matches: ['*://*.site.ir/*'] } : script));
  assert.deepEqual(scriptChanges(wanted, moved).update.map(({ id }) => id), ['scriptlets-cpab-own']);
});

test('a list\'s served files never include its scriptlet data', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cpab-scriptlets-'));
  try {
    const rulesDir = join(dir, 'rules');
    mkdirSync(rulesDir);
    mkdirSync(join(dir, 'scriptlets'));
    writeFileSync(join(rulesDir, 'ads-cpab-own.json'), '[]');
    writeFileSync(join(rulesDir, 'ads-cpab-own.data.js'), 'x');
    writeFileSync(join(dir, 'scriptlets', 'ads-cpab-own.data.js'), 'x');
    const cssIndex = { lists: [{ id: 'cpab-own', genericOff: [], scriptlets: { file: 'scriptlets/ads-cpab-own.data.js', sites: ['site.ir'] } }] };
    const files = servedFiles(rulesDir, { ruleset: 'cpab-own', rulesFile: 'ads-cpab-own.json' }, cssIndex);
    assert.deepEqual(files.map(({ kind }) => kind), ['rules', 'genericOff']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
