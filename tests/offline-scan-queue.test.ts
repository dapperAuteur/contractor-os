// tests/offline-scan-queue.test.ts
// Run: npm run test:offline
//
// Does offline document scanning work? ScanButton (components/scan/ScanButton.tsx)
// posts a FormData of image/PDF files through offlineFetch (lib/offline/offline-fetch.ts),
// which queues mutations in IndexedDB (lib/offline/sync-manager.ts) when the device is
// offline and replays them when it comes back.
//
// This file runs the real offlineFetch + OfflineSyncManager against fake-indexeddb, which
// clones values with structuredClone the way a browser's IndexedDB does. No network, no
// Supabase, no OCR: fetch is a local recorder.
//
// Finding (2026-12-03): offline scanning is broken. See
// plans/bugs/2026-12-03-offline-scan-queue-formdata.md. The "current behavior" tests pin
// what happens today and pass; the "desired behavior" test is marked `todo` so it runs and
// reports its failure without failing the suite. When the bug is fixed, flip the todo test
// to a normal test and replace the "current behavior" tests.

import 'fake-indexeddb/auto';
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';

// lib/offline/offline-fetch.ts imports './sync-manager' with no extension (Next resolves
// that; plain Node does not). Retry extensionless relative imports with `.ts`.
const resolveHook = `
export async function resolve(specifier, context, next) {
  try {
    return await next(specifier, context);
  } catch (err) {
    if (err && err.code === 'ERR_MODULE_NOT_FOUND' && specifier.startsWith('.') && !/\\.[cm]?[jt]sx?$/.test(specifier)) {
      return next(specifier + '.ts', context);
    }
    throw err;
  }
}`;
register('data:text/javascript,' + encodeURIComponent(resolveHook));

// ── Browser globals the offline layer touches ──────────────────────────────
// The sync manager starts a 30 s setInterval; mock it so the process can exit.
mock.timers.enable({ apis: ['setInterval'] });

let online = false;
Object.defineProperty(globalThis.navigator, 'onLine', {
  get: () => online,
  configurable: true,
});
const fakeWindow = new EventTarget();
Object.defineProperty(globalThis, 'window', { value: fakeWindow, configurable: true });

interface SentRequest {
  url: string;
  method: string;
  contentType: string | null;
  bodyKind: string;
  bodyText: string | null;
}
const sent: SentRequest[] = [];
let fetchShouldThrow = false;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  if (fetchShouldThrow) throw new TypeError('Failed to fetch');
  const headers = new Headers(init?.headers);
  const body = init?.body;
  sent.push({
    url: String(input),
    method: init?.method ?? 'GET',
    contentType: headers.get('content-type'),
    bodyKind: body instanceof FormData ? 'FormData' : typeof body,
    bodyText: typeof body === 'string' ? body : null,
  });
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}) as typeof fetch;

const { offlineFetch } = await import('../lib/offline/offline-fetch.ts');
const { OfflineSyncManager } = await import('../lib/offline/sync-manager.ts');
const manager = OfflineSyncManager.getInstance();
await manager.ready();

/** What ScanButton builds before calling offlineFetch (ScanButton.tsx lines 47-51). */
function scanFormData(): FormData {
  const fd = new FormData();
  const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]); // JPEG magic + payload
  fd.append('files', new File([bytes], 'paystub.jpg', { type: 'image/jpeg' }));
  fd.append('document_type', 'pay_stub');
  return fd;
}

/** Read the raw sync_queue store, the way a reload would see it. */
function readQueue(): Promise<Array<{ url: string; method: string; body: unknown }>> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('witus_work_offline');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const req = db.transaction('sync_queue', 'readonly').objectStore('sync_queue').getAll();
      req.onsuccess = () => {
        db.close();
        resolve(req.result);
      };
      req.onerror = () => reject(req.error);
    };
  });
}

function clearQueue(): Promise<void> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('witus_work_offline');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('sync_queue', 'readwrite');
      tx.objectStore('sync_queue').clear();
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => reject(tx.error);
    };
  });
}

// ── Current behavior (these pass today and document the bug) ───────────────

test('current: offline, a scan POST rejects with DataCloneError and nothing is queued', async () => {
  online = false;
  fetchShouldThrow = false;
  sent.length = 0;
  await clearQueue();

  await assert.rejects(
    offlineFetch('/api/contractor/scan', { method: 'POST', body: scanFormData() }),
    (err: unknown) => {
      assert.equal((err as Error).name, 'DataCloneError');
      return true;
    },
    'IndexedDB cannot store a FormData, so queueMutation throws',
  );

  assert.deepEqual(await readQueue(), [], 'the scan is not in the queue: the files are gone');
  assert.equal(sent.length, 0, 'nothing reached the network');
});

test('current: online but the network drops (fetch throws) takes the same path and loses the scan', async () => {
  online = true;
  fetchShouldThrow = true;
  sent.length = 0;
  await clearQueue();

  await assert.rejects(
    offlineFetch('/api/contractor/scan', { method: 'POST', body: scanFormData() }),
    { name: 'DataCloneError' },
  );
  assert.deepEqual(await readQueue(), []);
  fetchShouldThrow = false;
});

test('current: ScanButton turns that rejection into a generic "Scan failed" and never shows a queued state', () => {
  const src = readFileSync(new URL('../components/scan/ScanButton.tsx', import.meta.url), 'utf8');
  // It sends FormData through the offline wrapper...
  assert.match(src, /offlineFetch\('\/api\/contractor\/scan',\s*\{\s*method: 'POST',\s*body: fd,/);
  // ...any throw lands in the catch with a generic message...
  assert.match(src, /catch \{\s*onError\?\.\('Scan failed — please try again'\);/);
  // ...and it has no branch for a queued (202 / X-Offline-Queued) response.
  assert.doesNotMatch(src, /queued|X-Offline-Queued|status === 202/);
  // It reads classification unconditionally on any 2xx.
  assert.match(src, /documentType: json\.classification\.document_type/);
});

test('current: even a successful queue would answer ScanButton with { queued: true }, which has no classification', async () => {
  // A JSON mutation is what offlineFetch can queue; its 202 is what ScanButton would get.
  online = false;
  await clearQueue();
  const res = await offlineFetch('/api/contractor/scan', {
    method: 'POST',
    body: JSON.stringify({ document_type: 'pay_stub' }),
  });
  assert.equal(res.status, 202);
  assert.equal(res.ok, true, 'res.ok is true, so ScanButton skips its error branch');
  assert.equal(res.headers.get('X-Offline-Queued'), 'true');
  const json = await res.json();
  assert.deepEqual(json, { queued: true });
  // ScanButton line 66 does json.classification.document_type:
  assert.throws(() => (json as unknown as { classification: { document_type: string } }).classification.document_type, TypeError);
  await clearQueue();
});

test('current: replay always sends JSON, so a stored file would arrive as {}', async () => {
  // Store a file the only way IndexedDB allows (a Blob inside a plain object), then replay.
  online = false;
  sent.length = 0;
  await clearQueue();
  const file = new File([new Uint8Array([1, 2, 3])], 'paystub.jpg', { type: 'image/jpeg' });
  await manager.queueMutation('/api/contractor/scan', 'POST', { files: [file], document_type: 'pay_stub' });
  const queued = await readQueue();
  assert.equal(queued.length, 1);
  assert.ok((queued[0].body as { files: Blob[] }).files[0] instanceof Blob, 'IndexedDB keeps a Blob');

  online = true;
  await manager.processSyncQueue();

  assert.equal(sent.length, 1);
  assert.equal(sent[0].contentType, 'application/json', 'replay forces Content-Type: application/json');
  assert.equal(sent[0].bodyKind, 'string');
  assert.equal(sent[0].bodyText, '{"files":[{}],"document_type":"pay_stub"}', 'JSON.stringify drops the file bytes');
  await clearQueue();
});

// ── Desired behavior (fails today; todo so the suite stays green) ──────────

test(
  'desired: offline scan is queued with its file and replays as multipart/form-data',
  { todo: 'broken: plans/bugs/2026-12-03-offline-scan-queue-formdata.md' },
  async () => {
    online = false;
    sent.length = 0;
    await clearQueue();

    const res = await offlineFetch('/api/contractor/scan', { method: 'POST', body: scanFormData() });
    assert.equal(res.status, 202);
    assert.equal((await readQueue()).length, 1, 'the scan is queued');

    online = true;
    await manager.processSyncQueue();
    assert.equal(sent.length, 1);
    assert.equal(sent[0].bodyKind, 'FormData', 'replay sends the files as multipart');
    assert.notEqual(sent[0].contentType, 'application/json');
  },
);

test.after(() => {
  mock.timers.reset();
});
