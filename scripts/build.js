// SPDX-License-Identifier: GPL-3.0-or-later
// Builds the loadable extension into a clean dist/, with one rule file per list. Usage: npm run build
// npm run build -- --firefox writes dist-firefox/ instead, with the manifest Firefox takes.
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { convertBreaches, formatBreachReport } from './convert-breaches.js';
import { convertCpabLeaks } from './convert-cpab-leaks.js';
import { convertLeakfa, formatLeakfaReport } from './convert-leakfa.js';
import { convertList, formatReport } from './convert.js';
import { exceptedSelectors, finishCss, formatCssReport, readCss } from './convert-css.js';
import { parseExceptions } from './convert-exceptions.js';
import { convertHarmful, extensionId, formatHarmfulReport } from './convert-harmful.js';
import { convertPopups, formatPopupReport, hasPopupRules, popupBadfilters } from './convert-popup.js';
import { convertScriptlets, formatScriptletReport, scriptletData } from './convert-scriptlets.js';
import { describeFiles, servedFiles } from './data-files.js';
import { AGPL_TEXT, DATALEAK_LISTS, LISTS } from './lists.config.js';
import { EXCEPTIONS_FILE } from '../src/shared/blocking.js';
import { CSS_INDEX, seedEntries, storedBytes } from '../src/shared/css.js';
import { POPUP_INDEX } from '../src/shared/popups.js';
import { LIMITS, checkTotals } from '../src/shared/update-schema.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const firefox = process.argv.includes('--firefox');
const dist = join(root, firefox ? 'dist-firefox' : 'dist');
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));

// storage.local holds 10 MiB. Settings and the rest need little, so this is where a build stops
// rather than leave a seed that fails on someone's machine.
const SITE_CSS_BUDGET = 9 * 1024 * 1024;

// Chrome's limit on regex rules across the static rulesets.
const MAX_REGEX_RULES = 1000;

const pkg = readJson(join(root, 'package.json'));
const manifest = readJson(join(root, 'src/manifest.json'));
if (manifest.version !== pkg.version) {
  throw new Error(`src/manifest.json says ${manifest.version}, package.json says ${pkg.version}`);
}
// The warning and adult rules name their pages by this ID, which the manifest key keeps stable.
const ownId = extensionId(manifest.key);

function convertInto(rulesDir, list, css, cancelledPopups) {
  const source = join(root, 'lists', list.listFile);
  if (!existsSync(source)) {
    if (list.required) throw new Error(`lists/${list.listFile} is missing. Run npm run lists.`);
    console.log(`${list.title}: no snapshot in lists/, so this build leaves the ${list.ruleset} ruleset out`);
    return { group: list.group, ruleset: list.ruleset, title: list.title, available: false };
  }

  const meta = readJson(join(root, 'lists', list.metaFile));
  const text = readFileSync(source, 'utf8');
  const listed = {
    group: list.group,
    ruleset: list.ruleset,
    available: true,
    listed: list.listed !== false,
    own: list.ownFormat === true,
    descriptionKey: list.descriptionKey ?? null,
    title: meta.title,
    attribution: meta.attribution,
    homepage: meta.homepage,
    sourceLink: list.sourceLink ?? null,
    licence: { name: meta.licence.name, url: meta.licence.url, copy: meta.licence.copy ?? null },
    snapshotDate: meta.snapshot.date,
    snapshotSha256: createHash('sha256').update(text).digest('hex'),
  };

  if (list.harmful || list.adult) {
    const result = convertHarmful(text, { listId: list.ruleset, extensionId: ownId, plainRules: list.plainRules, adult: Boolean(list.adult) });
    writeFileSync(join(rulesDir, list.rulesFile), JSON.stringify(result.rules));
    console.log(formatHarmfulReport(list.title, result));
    return { ...listed, popupFile: null, read: result.read, converted: result.converted, dropped: result.dropped, rules: result.rules.length, domains: result.converted, rulesList: result.rules };
  }

  const result = convertList(text);
  writeFileSync(join(rulesDir, list.rulesFile), JSON.stringify(result.rules));
  if (meta.licence.copy) cpSync(join(root, 'lists', AGPL_TEXT.file), join(rulesDir, meta.licence.copy));
  console.log(formatReport(list.title, result));

  const stem = list.rulesFile.replace(/\.json$/, '');
  writeFileSync(join(rulesDir, `${stem}.generic.css`), css.genericCss);
  writeFileSync(join(rulesDir, `${stem}.sites.json`), JSON.stringify(css.sites));
  console.log(formatCssReport(list.title, css));

  const popups = convertPopups(text, cancelledPopups);
  const popupFile = `${stem}.popup.json`;
  if (hasPopupRules(popups)) writeFileSync(join(rulesDir, popupFile), JSON.stringify(popups.data));
  console.log(formatPopupReport(list.title, popups));

  return {
    ...listed,
    popupFile: hasPopupRules(popups) ? `rules/${popupFile}` : null,
    rulesList: result.rules,
    read: result.read,
    converted: result.converted + css.stats.converted,
    dropped: result.dropped,
    rules: result.rules.length,
    domains: result.domains,
    cssGeneric: css.stats.generic,
    cssSiteDomains: css.stats.siteDomains,
  };
}

// Read before writing, because an exception in one list can name a selector from another.
function convertCss(lists) {
  const read = new Map(lists.map((list) => [list, readCss(readFileSync(join(root, 'lists', list.listFile), 'utf8'), { ownFormat: list.ownFormat, styles: list.cssStyles })]));
  const excepted = exceptedSelectors([...read.values()]);
  const selectors = (css) => [...css.generic, ...[...css.site.values()].flatMap((set) => [...set])];
  const hiddenBy = new Map(lists.map((list) => [list, new Set(selectors(read.get(list)))]));
  return new Map(lists.map((list) => {
    const others = new Set(lists.filter((other) => other !== list).flatMap((other) => [...hiddenBy.get(other)]));
    return [list, finishCss(read.get(list), others, excepted)];
  }));
}

// The data-leak notice's data: no rules, just a file per source that the popup and the worker read.
function convertDataLeak(rulesDir, list) {
  const source = join(root, 'lists', list.listFile);
  if (!existsSync(source)) {
    if (list.required) throw new Error(`lists/${list.listFile} is missing. Run npm run lists -- ${list.name}.`);
    console.log(`${list.title}: no snapshot in lists/, so this build leaves it out of the data-leak notice`);
    return { group: list.group, title: list.title, available: false, listed: false };
  }
  const meta = readJson(join(root, 'lists', list.metaFile));
  const snapshotDay = new Date(`${meta.snapshot.date}T00:00:00Z`);
  const result = {
    'hibp-breaches': () => convertBreaches(readJson(source), { now: snapshotDay }),
    'leakfa-breaches': () => convertLeakfa(readJson(source)),
    // The month check runs against the build's own day, since the owner adds entries without a new record.
    'cpab-leaks': () => convertCpabLeaks(readFileSync(source, 'utf8')),
  }[list.name]();
  writeFileSync(join(rulesDir, list.rulesFile), JSON.stringify(result.data));
  // MIT asks for its text with every copy.
  if (meta.licence.copy) cpSync(join(root, 'lists', meta.licence.copy), join(rulesDir, meta.licence.copy));
  console.log(list.name === 'hibp-breaches' ? formatBreachReport(list.title, result) : formatLeakfaReport(list.title, result));
  return {
    group: list.group,
    available: true,
    listed: false,
    own: list.ownFormat === true,
    descriptionKey: null,
    title: meta.title,
    attribution: meta.attribution,
    homepage: meta.homepage,
    sourceLink: list.sourceLink ?? null,
    licence: { name: meta.licence.name, url: meta.licence.url, copy: meta.licence.copy ?? null },
    snapshotDate: meta.snapshot.date,
    read: result.read,
    converted: result.kept,
    domains: Object.keys(result.data.domains).length,
  };
}

// A list's scriptlet rules, for the lists that may carry them: a data file in scriptlets/ beside
// CPAB's run.js, or nothing when the list has none.
function writeScriptlets(list, stem) {
  if (!list.scriptlets) return null;
  const result = convertScriptlets(readFileSync(join(root, 'lists', list.listFile), 'utf8'));
  console.log(formatScriptletReport(list.title, result));
  const sites = Object.keys(result.table);
  if (!sites.length) return null;
  const file = `scriptlets/${stem}.data.js`;
  writeFileSync(join(dist, file), scriptletData(result.table, list.licence.spdx));
  return { file, sites };
}

function writeCssIndex(lists, css) {
  const entries = lists.map((list) => ({ list, stem: list.rulesFile.replace(/\.json$/, ''), output: css.get(list) }));
  const seed = createHash('sha256');
  for (const { output } of entries) seed.update(JSON.stringify(output.sites));
  const index = {
    seed: seed.digest('hex'),
    lists: entries.map(({ list, stem, output }) => ({
      id: list.ruleset,
      sites: `rules/${stem}.sites.json`,
      generic: output.stats.generic ? `rules/${stem}.generic.css` : null,
      genericOff: output.genericOff,
      scriptlets: writeScriptlets(list, stem),
    })),
  };
  writeFileSync(join(dist, CSS_INDEX), JSON.stringify(index));

  const bytes = entries.reduce((total, { list, output }) => total + storedBytes(seedEntries(list.ruleset, output.sites)), 0);
  console.log(`site CSS in storage: ${(bytes / 1024 / 1024).toFixed(2)} MiB of the ${SITE_CSS_BUDGET / 1024 / 1024} MiB budget`);
  if (bytes > SITE_CSS_BUDGET) throw new Error(`site CSS needs ${bytes} bytes of storage, over the ${SITE_CSS_BUDGET} byte budget`);
}

// Firefox runs the worker as an event page, installs a "split" extension as not allowed in private
// windows and has no use for Chrome's key. Its warning and blocked-page rules can't name a page by a
// fixed ID (each install has its own moz-extension:// address), so those rulesets start off and the
// worker runs them as dynamic rules (platform.js).
function firefoxManifest({ key, minimum_chrome_version: chromeVersion, incognito, background, ...rest }) {
  return {
    ...rest,
    background: { scripts: [background.service_worker], type: background.type },
    declarative_net_request: {
      rule_resources: rest.declarative_net_request.rule_resources.map((ruleset) => (HOST_RULESETS.has(ruleset.id) ? { ...ruleset, enabled: false } : ruleset)),
    },
    browser_specific_settings: {
      gecko: { id: 'cpab@cyclone9.dev', strict_min_version: '140.0', data_collection_permissions: { required: ['none'] } },
    },
  };
}
const HOST_RULESETS = new Set(LISTS.filter((list) => list.harmful || list.adult).map((list) => list.ruleset));

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
cpSync(join(root, 'src'), dist, { recursive: true });
for (const file of ['LICENSE', 'NOTICE', 'THIRD-PARTY-NOTICES.md']) {
  cpSync(join(root, file), join(dist, file));
}

const rulesDir = join(dist, 'rules');
mkdirSync(rulesDir);
// Harmful-sites and adult-sites lists only act on whole hosts: their CSS and popup lines are never used.
const present = LISTS.filter((list) => !list.harmful && !list.adult && existsSync(join(root, 'lists', list.listFile)));
const css = convertCss(present);
const cancelledPopups = new Set(present.flatMap((list) => popupBadfilters(readFileSync(join(root, 'lists', list.listFile), 'utf8'))));
const lists = LISTS.map((list) => convertInto(rulesDir, list, css.get(list), cancelledPopups));
writeCssIndex(present, css);
const dataLeak = DATALEAK_LISTS.map((list) => convertDataLeak(rulesDir, list));

const regexRules = lists.reduce((total, { rulesList = [] }) => total + rulesList.filter(({ condition }) => condition.regexFilter).length, 0);
const staticRules = lists.reduce((total, { rulesList = [] }) => total + rulesList.length, 0);
console.log(`static rules: ${staticRules}, of which regex: ${regexRules}`);
if (regexRules > MAX_REGEX_RULES) throw new Error(`${regexRules} regex rules, over Chrome's ${MAX_REGEX_RULES}`);
writeFileSync(join(dist, POPUP_INDEX), JSON.stringify({
  lists: lists.filter(({ popupFile }) => popupFile).map(({ ruleset, popupFile }) => ({ id: ruleset, file: popupFile })),
}));

// What each list would serve as a list update, checked as an update would be, with the hashes 0.3.3
// compares against so it never downloads what already ships.
const cssIndex = JSON.parse(readFileSync(join(dist, CSS_INDEX), 'utf8'));
const served = [];
for (const [index, list] of LISTS.entries()) {
  if (!lists[index].available) continue;
  const files = describeFiles(list.ruleset, servedFiles(rulesDir, { ...list, licenceCopy: lists[index].licence.copy }, cssIndex));
  served.push(...files);
  lists[index].files = Object.fromEntries(files.map(({ kind, name, ...file }) => [kind, { path: name, ...file }]));
}
const totals = checkTotals(served);
console.log(`served data: ${totals.rules} rules of the ${LIMITS.rules} an update may carry, ${(totals.siteBytes / 1024 / 1024).toFixed(2)} MiB of site CSS`);
if (totals.problems.length) throw new Error(`the list data fails its checks: ${totals.problems.join('; ')}`);
writeFileSync(join(rulesDir, 'summary.json'), JSON.stringify({ lists: [...lists.map(({ popupFile, rulesList, ...list }) => list), ...dataLeak] }));

const exceptions = parseExceptions(readFileSync(join(root, 'lists', 'cpab-exceptions.txt'), 'utf8'));
writeFileSync(join(dist, EXCEPTIONS_FILE), JSON.stringify({ domains: exceptions }));
console.log(`recommended exceptions: ${exceptions.length} domains`);

// Chrome won't load an extension whose manifest names a rule file that isn't there.
const built = new Set(lists.filter((list) => list.available).map((list) => list.ruleset));
manifest.declarative_net_request.rule_resources = manifest.declarative_net_request.rule_resources
  .filter((ruleset) => built.has(ruleset.id));
writeFileSync(join(dist, 'manifest.json'), `${JSON.stringify(firefox ? firefoxManifest(manifest) : manifest, null, 2)}\n`);

console.log(`built ${dist} (version ${manifest.version})`);
