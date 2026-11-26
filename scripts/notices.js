// SPDX-License-Identifier: GPL-3.0-or-later
// Describes one list from its lists/<name>.meta.json record, for THIRD-PARTY-NOTICES.md (the package)
// and SOURCES.md (the lists repository), so the two never say different things about a list.

export function listLines(meta, licenceLabel) {
  return [
    `## ${meta.title}`,
    '',
    `- **Title:** ${meta.title}`,
    `- **Attribution:** ${meta.attribution}`,
    `- **Homepage:** ${meta.homepage}`,
    `- **Source:** ${meta.sourceUrl}`,
    `- **${licenceLabel}:** ${meta.licence.name}, SPDX \`${meta.licence.spdx}\`, ${meta.licence.url}`,
    `- **Licence of the list:** ${meta.licence.source}`,
  ];
}

export const snapshotParts = (snapshot) => [snapshot.date, snapshot.listVersion && `version ${snapshot.listVersion}`,
  snapshot.listCommit && `commit ${snapshot.listCommit}`];

export function noticeEntry(meta) {
  const lines = [
    ...listLines(meta, 'Licence of the converted file'),
    `- **Snapshot:** ${[...snapshotParts(meta.snapshot),
      !meta.snapshot.listVersion && !meta.snapshot.listCommit && `SHA-256 ${meta.snapshot.sha256}`].filter(Boolean).join(', ')}`,
    meta.changes ? `- **Changes:** ${meta.changes}, by CPAB's build` : {
      harmful: '- **Changes:** converted to declarativeNetRequest warning and block rules by CPAB\'s build',
      adult: '- **Changes:** converted to a declarativeNetRequest rule that sends listed sites to a blocked page, by CPAB\'s build',
    }[meta.group] ?? '- **Changes:** converted to declarativeNetRequest form, CSS and popup data by CPAB\'s build',
  ];
  if (meta.snapshot.files) lines.push(`- **Files used:** ${meta.snapshot.files.map(({ name }) => `\`${name}\``).join(', ')}, joined in that order`);
  if (meta.licence.copy) lines.push(`- **Copy in the package:** \`rules/${meta.licence.copy}\`, beside the rule file`);
  if (meta.name === 'persianblocker') lines.push('- **Where it lives:** `lists/persianblocker.txt`, with its licence in `lists/LICENSE.AGPL-3.0.txt`.');
  return lines.join('\n');
}

export const REPOSITORY = 'https://github.com/cyclone9/CPAB';

// SOURCES.md, written into the package by scripts/package.js: where the complete source of this exact
// package is, and which files come from which list. Each list is { title, files, licence, snapshot, upstream }.
export function sourcesText({ version, commit, date, dirty, lists }) {
  const cell = (text) => String(text).replaceAll('|', '\\|');
  return [
    `# CPAB ${version}: sources`,
    '',
    ...(dirty ? ['**Built from a working copy with changes that are not in the repository; not for handing to anyone.**', ''] : []),
    `- **Version:** ${version}`,
    `- **Commit:** \`${commit}\``,
    `- **Commit date:** ${date}`,
    `- **Source:** ${REPOSITORY} at that commit, also as an archive: ${REPOSITORY}/archive/${commit}.zip`,
    '',
    'The complete source of this package is that commit: the extension in `src/`, the converters and the build in `scripts/`, and every list snapshot in `lists/`. `npm run build` at that commit makes the files in `rules/` again.',
    '',
    '| List | Files in this package | Licence of the files | Snapshot | Upstream |',
    '|---|---|---|---|---|',
    ...lists.map((list) => `| ${cell(list.title)} | ${list.files.map((file) => `\`${cell(file)}\``).join(', ')} | ${cell(list.licence)} | ${cell(list.snapshot)} | ${cell(list.upstream)} |`),
    '',
    'The index files `rules/css-index.json`, `rules/popup-index.json` and `rules/summary.json` hold one section per list, labelled with that list\'s ID, and each section is under that list\'s licence. Licence texts and credits are in `LICENSE`, `NOTICE` and `THIRD-PARTY-NOTICES.md`.',
    '',
  ].join('\n');
}
