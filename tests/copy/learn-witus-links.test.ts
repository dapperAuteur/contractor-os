// tests/copy/learn-witus-links.test.ts
// Run: npm run test:copy
//
// Work.WitUS links to its guides on Learn.WitUS from one module (lib/ecosystem/learn-witus.mjs).
// This test checks the URL shapes against Learn.WitUS's routes and fails when a page types a
// Learn.WitUS URL of its own, when a page links a course or the series without checking
// LEARN_WITUS_GUIDES_PUBLIC (the courses are not public yet, so those links 404), or when /academy
// stops following that flag.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  ACADEMY_REDIRECT_URL, LEARN_WITUS_GUIDES, LEARN_WITUS_GUIDES_PUBLIC, LEARN_WITUS_URL,
  WORK_WITUS_GUIDES_SERIES_URL,
} from '../../lib/ecosystem/learn-witus.mjs';

const ROOT = join(import.meta.dirname, '..', '..');

test('series and course URLs follow Learn.WitUS routes (/series/<slug>, /<username>/<courseSlug>)', () => {
  assert.equal(LEARN_WITUS_URL, 'https://learn.witus.online');
  assert.equal(WORK_WITUS_GUIDES_SERIES_URL, 'https://learn.witus.online/series/work-witus-guides');
  const urls = Object.values(LEARN_WITUS_GUIDES).map((g) => g.url);
  assert.deepEqual(urls.sort(), [
    'https://learn.witus.online/bam/work-witus-blog',
    'https://learn.witus.online/bam/work-witus-contractor-guide',
    'https://learn.witus.online/bam/work-witus-crewops-guide',
    'https://learn.witus.online/bam/work-witus-data-hub',
    'https://learn.witus.online/bam/work-witus-equipment',
    'https://learn.witus.online/bam/work-witus-finance',
    'https://learn.witus.online/bam/work-witus-settings-and-billing',
  ]);
});

test('the seven guides hold the 56 lessons the series was built with', () => {
  const total = Object.values(LEARN_WITUS_GUIDES).reduce((n, g) => n + g.lessons, 0);
  assert.equal(total, 56);
});

test('/academy goes to the series page once it is public, and to the Learn.WitUS home until then', () => {
  assert.equal(ACADEMY_REDIRECT_URL, LEARN_WITUS_GUIDES_PUBLIC ? WORK_WITUS_GUIDES_SERIES_URL : LEARN_WITUS_URL);
  const config = readFileSync(join(ROOT, 'next.config.mjs'), 'utf8');
  assert.match(config, /source: '\/academy', destination: ACADEMY_REDIRECT_URL/);
  assert.match(config, /source: '\/academy\/:path\*', destination: ACADEMY_REDIRECT_URL/);
});

test('the guide links stay hidden until the courses are public (BAM, 2026-12-10)', () => {
  // The series page and all seven courses answered 404 when signed out on 2026-12-09. Flip the flag
  // only after `npm run check:learn-guides` shows every URL answering 200, then update this line.
  assert.equal(LEARN_WITUS_GUIDES_PUBLIC, false);
});

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(join(ROOT, dir))) {
    const rel = `${dir}/${name}`;
    if (statSync(join(ROOT, rel)).isDirectory()) out.push(...sourceFiles(rel));
    else if (/\.(tsx?|mjs)$/.test(name) && rel !== 'lib/ecosystem/learn-witus.mjs') out.push(rel);
  }
  return out;
}

function linesMatching(pattern: RegExp): string[] {
  const hits: string[] = [];
  for (const file of ['app', 'components', 'lib'].flatMap(sourceFiles)) {
    readFileSync(join(ROOT, file), 'utf8').split('\n').forEach((line, i) => {
      if (pattern.test(line)) hits.push(`${file}:${i + 1}: ${line.trim()}`);
    });
  }
  return hits;
}

test('no page types a Learn.WitUS URL of its own', () => {
  const offenders = linesMatching(/['"`]https:\/\/learn\.witus\.online/);
  assert.deepEqual(offenders, [], `Use lib/ecosystem/learn-witus.mjs instead:\n${offenders.join('\n')}`);
});

test('every file that links a course or the series checks LEARN_WITUS_GUIDES_PUBLIC', () => {
  const uses = /\bLEARN_WITUS_GUIDES\b|\bWORK_WITUS_GUIDES_SERIES_URL\b/;
  const ungated = ['app', 'components', 'lib'].flatMap(sourceFiles).filter((file) => {
    const src = readFileSync(join(ROOT, file), 'utf8');
    return uses.test(src) && !/\bLEARN_WITUS_GUIDES_PUBLIC\b/.test(src);
  });
  assert.deepEqual(ungated, [], `These files link a guide without checking LEARN_WITUS_GUIDES_PUBLIC:\n${ungated.join('\n')}`);
});

test('the dashboard guide link renders nothing while the guides are not public', () => {
  const src = readFileSync(join(ROOT, 'components/ecosystem/LearnGuideLink.tsx'), 'utf8');
  assert.match(src, /if \(!LEARN_WITUS_GUIDES_PUBLIC\) return null;/);
});

test('nothing still says the guides are "moving to" Learn.WitUS', () => {
  const offenders = linesMatching(/(moving|move) to Learn\.WitUS/i);
  assert.deepEqual(offenders, [], offenders.join('\n'));
});
