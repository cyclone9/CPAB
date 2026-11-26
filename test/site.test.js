// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { copySite } from '../scripts/publish-data.js';

const site = join(dirname(fileURLToPath(import.meta.url)), '..', 'site');
// Each page with its language and the folder its twins live in, as the hreflang alternates name them.
const PAGES = [
  { lang: 'en', path: 'index.html', folder: '' },
  { lang: 'fa', path: 'fa/index.html', folder: '' },
  { lang: 'en', path: 'install/index.html', folder: 'install/' },
  { lang: 'fa', path: 'fa/install/index.html', folder: 'install/' },
];
const PATHS = PAGES.map(({ path }) => path);
const read = (path) => readFileSync(join(site, path), 'utf8');
const attrs = (html, name) => [...html.matchAll(new RegExp(`\\s${name}="([^"]*)"`, 'g'))].map((match) => match[1]);

test('both pages exist with their language and direction', () => {
  for (const { lang, path } of PAGES) assert.match(read(path), new RegExp(`<html lang="${lang}" dir="${lang === 'fa' ? 'rtl' : 'ltr'}">`), path);
});

test('each page names both languages as alternates and links to the other', () => {
  for (const { path, folder } of PAGES) {
    const html = read(path);
    const alternates = [...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)].map(([, lang, href]) => `${lang} ${href}`);
    const base = 'https://cpab.cyclone9.dev/';
    assert.deepEqual(alternates, [`en ${base}${folder}`, `fa ${base}fa/${folder}`, `x-default ${base}${folder}`], path);
  }
  assert.match(read('index.html'), /<a href="fa\/" hreflang="fa"/);
  assert.match(read('fa/index.html'), /<a href="\.\.\/" hreflang="en"/);
  assert.match(read('install/index.html'), /<a href="\.\.\/fa\/install\/" hreflang="fa"/);
  assert.match(read('fa/install/index.html'), /<a href="\.\.\/\.\.\/install\/" hreflang="en"/);
});

test('no script, and every stylesheet, font, image and icon is a local file', () => {
  for (const path of PATHS) {
    const html = read(path);
    assert.ok(!/<script/i.test(html), `${path} has a script`);
    const local = [
      ...attrs(html, 'src'),
      ...attrs(html, 'srcset'),
      ...[...html.matchAll(/<link rel="(?:stylesheet|icon)"[^>]*href="([^"]+)"/g)].map((match) => match[1]),
    ];
    assert.ok(local.length >= 5, path);
    for (const ref of local) {
      assert.ok(!/^(?:[a-z]+:|\/\/)/i.test(ref), `${path}: ${ref} is not local`);
      assert.ok(existsSync(join(site, dirname(path), ref)), `${path}: ${ref} is missing`);
    }
  }
  const css = read('assets/site.css');
  for (const [, ref] of css.matchAll(/url\("([^"]+)"\)/g)) {
    assert.ok(!/^(?:[a-z]+:|\/\/)/i.test(ref), ref);
    assert.ok(existsSync(join(site, 'assets', ref)), ref);
  }
  assert.ok(!/@import/.test(css));
  assert.ok(!/#[0-9a-f]{3,8}\b/i.test(css), 'site.css uses a raw colour');
});

test('tokens.css is the same bytes as the extension\'s copy', () => {
  assert.ok(readFileSync(join(site, 'assets/tokens.css')).equals(readFileSync(join(site, '../src/assets/tokens.css'))));
});

test('the pages avoid the forms the naming and wording rules forbid', () => {
  for (const path of PATHS) {
    const html = read(path);
    assert.ok(!/adblock|\babp\b|vpn|فیلتر/i.test(html), path);
    // From 0.5.2 the pages may say CPAB skips YouTube ads, never that it blocks them.
    assert.ok(!/block(s|ing)? (all )?youtube|مسدود (کردن|کردنِ) تبلیغ‌های یوتیوب|تبلیغ‌های یوتیوب را مسدود (می‌کند|کند)/i.test(html), path);
  }
});

const brandFile = '/home/cyclone/projects/cpbs/cpab/brand.json';
test('tagline and motto match CPBS word for word', { skip: !existsSync(brandFile) }, () => {
  const { text } = JSON.parse(readFileSync(brandFile, 'utf8'));
  for (const { lang: language, path } of PAGES) {
    const html = read(path);
    assert.ok(html.includes(`<p class="tagline">${text[language].tagline}</p>`), `${language} tagline`);
    assert.ok(html.includes(`<p class="motto">${text[language].motto}</p>`), `${language} motto`);
    assert.ok(!html.includes(text[language].description), `${language} uses the brand description`);
  }
});

test('publish-data copies the whole site and leaves data and CNAME alone', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cpab-site-'));
  try {
    const target = join(dir, 'out');
    mkdirSync(join(target, 'data/v1'), { recursive: true });
    writeFileSync(join(target, 'data/v1/version.json'), '{}');
    writeFileSync(join(target, 'CNAME'), 'cpab.cyclone9.dev\n');
    copySite(target);
    for (const path of [...PATHS, 'assets/site.css', 'assets/tokens.css', 'assets/fonts/OFL.txt']) {
      assert.ok(readFileSync(join(target, path)).equals(readFileSync(join(site, path))), path);
    }
    assert.equal(readFileSync(join(target, 'data/v1/version.json'), 'utf8'), '{}');
    assert.equal(readFileSync(join(target, 'CNAME'), 'utf8'), 'cpab.cyclone9.dev\n');

    const bad = join(dir, 'bad-site');
    mkdirSync(bad);
    writeFileSync(join(bad, 'CNAME'), 'elsewhere.example\n');
    assert.throws(() => copySite(target, bad), /must not hold CNAME/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
