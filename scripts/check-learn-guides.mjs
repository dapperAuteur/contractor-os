// scripts/check-learn-guides.mjs
// Run: npm run check:learn-guides
//
// Asks Learn.WitUS, as a signed-out visitor, for the series page and the seven Work.WitUS guides,
// and prints each status. Exit 0 when every one answers 200, 1 otherwise. Use it before setting
// LEARN_WITUS_GUIDES_PUBLIC to true in lib/ecosystem/learn-witus.mjs. Read-only: GET requests, no
// cookies, no body sent.

import {
  LEARN_WITUS_GUIDES, LEARN_WITUS_GUIDES_PUBLIC, WORK_WITUS_GUIDES_SERIES_URL,
} from '../lib/ecosystem/learn-witus.mjs';

const urls = [WORK_WITUS_GUIDES_SERIES_URL, ...Object.values(LEARN_WITUS_GUIDES).map((g) => g.url)];

let ok = 0;
for (const url of urls) {
  let status;
  try {
    const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(15_000) });
    status = res.status;
  } catch (err) {
    status = `no response (${err instanceof Error ? err.name : 'error'})`;
  }
  if (status === 200) ok += 1;
  console.log(`${status === 200 ? 'ok  ' : 'FAIL'} ${status}  ${url}`);
}

console.log(`\n${ok} of ${urls.length} answer 200. LEARN_WITUS_GUIDES_PUBLIC is ${LEARN_WITUS_GUIDES_PUBLIC}.`);
if (ok === urls.length && !LEARN_WITUS_GUIDES_PUBLIC) {
  console.log('Every guide is public: set LEARN_WITUS_GUIDES_PUBLIC to true and run npm run test:copy.');
} else if (ok < urls.length && LEARN_WITUS_GUIDES_PUBLIC) {
  console.log('Some guides are not public but the flag is true: those links are dead ends.');
}
process.exit(ok === urls.length ? 0 : 1);
