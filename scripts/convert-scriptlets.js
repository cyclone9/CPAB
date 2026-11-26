// SPDX-License-Identifier: GPL-3.0-or-later
// Reads `site##+js(name, arg, ...)` lines from a list CPAB lets run scriptlets (only its own, today)
// and writes the data file a main-world script reads. Each line is checked here against CPAB's own
// scriptlets and their argument rules; the data carries names and strings, never code.
import { isIgnorable } from './convert.js';
import { parseHidingDomains } from './convert-css.js';
import { SCRIPTLET_KEY, parseScriptletCall } from '../src/shared/scriptlets.js';

const SCRIPTLET_LINE = /^([^#]*)#(@?)#\+js\((.*)\)$/;

// { table: { domain: [[name, ...args]] }, read, converted, dropped: { reason: count } }
export function convertScriptlets(text) {
  const table = new Map();
  const result = { read: 0, converted: 0, dropped: {} };
  const drop = (reason) => {
    result.dropped[reason] = (result.dropped[reason] ?? 0) + 1;
  };
  for (const line of text.split(/\r?\n/).map((raw) => raw.trim()).filter((raw) => !isIgnorable(raw))) {
    const match = line.match(SCRIPTLET_LINE);
    if (!match) continue;
    const [, domains, at, body] = match;
    result.read += 1;
    if (at) {
      drop('scriptlet exception');
      continue;
    }
    const sites = parseHidingDomains(domains);
    if (sites.dropped) drop(sites.dropped);
    else if (!sites.included.length) drop('scriptlet needs a site');
    else if (sites.excluded.length) drop('scriptlet with a site left out');
    else {
      const parsed = parseScriptletCall(body);
      if (parsed.dropped) {
        drop(parsed.dropped);
        continue;
      }
      result.converted += 1;
      for (const domain of sites.included) {
        const calls = table.get(domain) ?? new Map();
        calls.set(JSON.stringify(parsed.call), parsed.call);
        table.set(domain, calls);
      }
    }
  }
  const sorted = [...table.keys()].sort();
  return { ...result, table: Object.fromEntries(sorted.map((domain) => [domain, [...table.get(domain).values()]])) };
}

// One statement. The table goes in as a string literal for JSON.parse, so no list text is ever in code position.
export const scriptletData = (table, spdx) => `// SPDX-License-Identifier: ${spdx}\n`
  + `Object.defineProperty(self, ${JSON.stringify(SCRIPTLET_KEY)}, { configurable: true, value: JSON.parse(${JSON.stringify(JSON.stringify(table))}) });\n`;

export function formatScriptletReport(title, { read, converted, dropped, table }) {
  const total = Object.values(dropped).reduce((sum, count) => sum + count, 0);
  return [
    `${title} scriptlets: read ${read}, converted ${converted}, dropped ${total}, on ${Object.keys(table).length} sites`,
    ...Object.entries(dropped).sort(([, a], [, b]) => b - a).map(([reason, count]) => `    ${String(count).padStart(7)}  ${reason}`),
  ].join('\n');
}
