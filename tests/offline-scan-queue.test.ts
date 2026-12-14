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
// Finding (2026-12-03): offline scanning was broken. See
// plans/bugs/2026-12-03-offline-scan-queue-formdata.md. A FormData could not enter the
// IndexedDB queue (DataCloneError), so an offline scan or union upload rejected and its files
// were lost; replay sent everything as JSON.
//
// Fix (2026-12-14), the bug file's Part A plus Part B option 1:
//   - the queue stores a FormData as its entries (files kept as Blobs with name and type) and
//     replays it as multipart, so union uploads made offline are sent when the connection returns;
//   - ScanButton does not use the queue at all: offline, it says scanning needs a connection,
//     because a scan's result has to come back to a person and a background replay discards it;
//   - the union page's three upload handlers reset their spinners in `finally`.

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

// ── The queue carries FormData (Part A) ────────────────────────────────────

/** What the union page builds for an upload (app/dashboard/contractor/union/page.tsx). */
function unionUploadFormData(): FormData {
  const fd = new FormData();
  fd.append('file', new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 9, 8, 7])], 'iatse-600.pdf', { type: 'application/pdf' }));
  fd.append('name', 'IATSE 600 agreement');
  fd.append('doc_type', 'contract');
  fd.append('is_shared', 'false');
  return fd;
}

test('offline, a FormData POST is queued with its file and answers 202 queued', async () => {
  online = false;
  fetchShouldThrow = false;
  sent.length = 0;
  await clearQueue();

  const res = await offlineFetch('/api/contractor/union/documents', { method: 'POST', body: unionUploadFormData() });
  assert.equal(res.status, 202);
  assert.equal(res.headers.get('X-Offline-Queued'), 'true');

  const queued = await readQueue();
  assert.equal(queued.length, 1, 'the upload is in the queue, not lost');
  const body = queued[0].body as { __kind: string; entries: Array<[string, unknown]> };
  assert.equal(body.__kind, 'formdata');
  const file = body.entries.find(([k]) => k === 'file')?.[1] as { name: string; type: string; blob: Blob };
  assert.equal(file.name, 'iatse-600.pdf');
  assert.equal(file.type, 'application/pdf');
  assert.ok(file.blob instanceof Blob, 'IndexedDB keeps the bytes as a Blob');
  assert.equal(sent.length, 0, 'nothing reached the network');
  await clearQueue();
});

test('online but the network drops (fetch throws): the FormData is queued the same way', async () => {
  online = true;
  fetchShouldThrow = true;
  sent.length = 0;
  await clearQueue();

  try {
    const res = await offlineFetch('/api/contractor/union/submissions', { method: 'POST', body: unionUploadFormData() });
    assert.equal(res.status, 202);
    assert.equal((await readQueue()).length, 1);
  } finally {
    fetchShouldThrow = false;
    await clearQueue();
  }
});

test('replay sends a queued FormData as multipart with the file name, type and bytes intact', async () => {
  online = false;
  fetchShouldThrow = false;
  sent.length = 0;
  await clearQueue();
  await offlineFetch('/api/contractor/scan', { method: 'POST', body: scanFormData() });
  assert.equal((await readQueue()).length, 1, 'queued');

  // Capture what replay sends, then let the recorder answer as before.
  let replayed: FormData | null = null;
  const recorder = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (init?.body instanceof FormData) replayed = init.body;
    return recorder(input, init);
  }) as typeof fetch;
  try {
    online = true;
    await manager.processSyncQueue();
  } finally {
    globalThis.fetch = recorder;
  }

  assert.equal(sent.length, 1);
  assert.equal(sent[0].bodyKind, 'FormData', 'replay sends the files as multipart');
  assert.equal(sent[0].contentType, null, 'no JSON Content-Type; the browser sets the multipart boundary');
  assert.ok(replayed);
  const fd = replayed as FormData;
  const file = fd.get('files') as File;
  assert.equal(file.name, 'paystub.jpg');
  assert.equal(file.type, 'image/jpeg');
  assert.deepEqual([...new Uint8Array(await file.arrayBuffer())], [0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
  assert.equal(fd.get('document_type'), 'pay_stub');
  assert.deepEqual(await readQueue(), [], 'a sent item leaves the queue');
});

test('JSON mutations still queue and replay as JSON, unchanged', async () => {
  online = false;
  fetchShouldThrow = false;
  sent.length = 0;
  await clearQueue();
  const res = await offlineFetch('/api/contractor/jobs/1/notes', {
    method: 'POST',
    body: JSON.stringify({ body: 'call time 6am' }),
  });
  assert.equal(res.status, 202);
  assert.deepEqual(await res.json(), { queued: true });

  online = true;
  await manager.processSyncQueue();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].contentType, 'application/json');
  assert.equal(sent[0].bodyText, '{"body":"call time 6am"}');
  await clearQueue();
});

test('a body the queue cannot replay is refused loudly, not stored as garbage', async () => {
  online = false;
  await clearQueue();
  await assert.rejects(
    offlineFetch('/api/contractor/union/documents', { method: 'POST', body: new Blob([new Uint8Array([1])]) }),
    /cannot queue this request body/,
  );
  assert.deepEqual(await readQueue(), []);
});

// ── Scanning needs a connection (Part B option 1) and the union spinners reset ──

test('ScanButton does not queue: offline it says scanning needs a connection', () => {
  const src = readFileSync(new URL('../components/scan/ScanButton.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /offlineFetch/, 'the scan never goes through the offline queue');
  assert.match(src, /if \(!navigator\.onLine\) \{\s*onError\?\.\(SCAN_NEEDS_CONNECTION\);/);
  assert.match(src, /Scanning needs a connection/);
  // A dropped connection mid-request gets the same message, not "Scan failed".
  assert.match(src, /await fetch\('\/api\/contractor\/scan', \{ method: 'POST', body: fd \}\);\s*\} catch \{[^}]*onError\?\.\(SCAN_NEEDS_CONNECTION\);/);
  // A 2xx without a scan result is not read as one.
  assert.match(src, /if \(!json\?\.classification \|\| !json\?\.extraction\) throw/);
});

test('the union page resets every upload spinner in finally and says when a file was saved offline', () => {
  const src = readFileSync(new URL('../app/dashboard/contractor/union/page.tsx', import.meta.url), 'utf8');
  for (const setter of ['setUploading(false)', 'setReplacing(false)', 'setSubmitting(false)']) {
    assert.match(
      src,
      new RegExp(`finally \\{\\s*${setter.replace(/[()]/g, '\\$&')};`),
      `${setter} runs in a finally block`,
    );
  }
  assert.match(src, /res\.headers\.get\('X-Offline-Queued'\) === 'true'/);
  assert.match(src, /will upload when you're back online/);
});

test.after(() => {
  mock.timers.reset();
});
