// File: tests/knowledge-status.test.ts
// /admin/sync said "Never synced" after every reload: the status route answers `lastSyncedAt`, the
// page read `value` and `lastSynced` (plans/bugs/2026-11-13-admin-sync-never-synced.md). Run with
// `npm run test:sync`.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lastSyncedFromStatus } from '../lib/admin/knowledge-status.ts';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('the page reads the time the status route sends', () => {
  assert.equal(
    lastSyncedFromStatus({ lastSyncedAt: '2026-11-13T19:42:55.517Z' }),
    '2026-11-13T19:42:55.517Z',
  );
});

test('no sync yet, or an answer without the field, reads as never synced', () => {
  assert.equal(lastSyncedFromStatus({ lastSyncedAt: null }), null);
  assert.equal(lastSyncedFromStatus({ lastSyncedAt: '' }), null);
  assert.equal(lastSyncedFromStatus({ error: 'Forbidden' }), null);
  assert.equal(lastSyncedFromStatus(null), null);
  assert.equal(lastSyncedFromStatus('2026-11-13'), null);
});

test('the old field names are not what the page reads', () => {
  // What the page used to look for. The route never sent either, so this was always null.
  assert.equal(lastSyncedFromStatus({ value: '2026-11-13T19:42:55.517Z' }), null);
  assert.equal(lastSyncedFromStatus({ lastSynced: '2026-11-13T19:42:55.517Z' }), null);
});

test('route and page share one shape', () => {
  const route = read('app/api/admin/knowledge/status/route.ts');
  assert.match(route, /const body: KnowledgeStatus = \{ lastSyncedAt: /);
  const page = read('app/admin/sync/page.tsx');
  assert.match(page, /setStatus\(\{ lastSynced: lastSyncedFromStatus\(d\) \}\)/);
  assert.doesNotMatch(page, /d\.value|d\.lastSynced\b/, 'no read of fields the route does not send');
});
