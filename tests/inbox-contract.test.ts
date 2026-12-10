// tests/inbox-contract.test.ts
// The WitUS Inbox contract on the sending side (witus plans/46 and this repo's plan 19 item 1,
// 2026-12-09): lib/inbox-contract.ts (the Inbox's field rules and toInboxContract),
// lib/inbox-deliver.ts (the one door to the Inbox) and the feedback mirror.
// Ported from CentenarianOS tests/unit/inbox-contract.test.ts (branch fix/inbox-contract-2026-12-09).
// Run: npm run test:inbox
//
// No network: global fetch is replaced by a fake that answers like the Inbox. No database.
// Every address, id and secret below is made up.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import {
  INBOX_EMAIL_MAX,
  INBOX_FORM_TYPE_MAX,
  INBOX_NAME_MAX,
  isInboxEmail,
  toInboxContract,
} from '../lib/inbox-contract.ts';
import { deliverToInbox } from '../lib/inbox-deliver.ts';
import { mirrorFeedbackToInbox } from '../lib/feedback/inbox-mirror.ts';

const ROOT = join(import.meta.dirname, '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

/** The loose check the ecosystem replaced on 2026-12-09 (still in app/api/coaching until item 5). */
const OLD_LOOSE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * zod's email pattern in the Inbox's install (witus-inbox, zod 4.3.6), copied 2026-12-09.
 * If this repo's zod moves to a different pattern, this test says so before the Inbox does.
 */
const INBOX_ZOD_EMAIL_SOURCE =
  "^(?!\\.)(?!.*\\.\\.)([A-Za-z0-9_'+\\-\\.]*)[A-Za-z0-9_+-]@([A-Za-z0-9][A-Za-z0-9\\-]*\\.)+[A-Za-z]{2,}$";

/** The Inbox's own field rule, built from this repo's installed zod. */
const INBOX_ZOD_EMAIL = z.string().email().max(255);

/** Each passes the old loose check and gets a 400 from the Inbox (checked against its zod). */
const OLD_ACCEPTED_INBOX_REFUSES = [
  'a@b.c',
  'sam@example.c',
  'a!b@example.com',
  'first&last@example.com',
  'a..b@example.com',
  '.a@example.com',
  'pat.@example.com',
  'user@example.com.',
  'josé@example.com',
  'sam@x_y.com',
  `${'a'.repeat(250)}@example.com`,
];

const INBOX_ACCEPTS = ['sam@example.com', "o'neil@example.co.uk", 'first.last+tag@sub.example.org'];

const AT_255 = `${'a'.repeat(255 - '@example.com'.length)}@example.com`;

/** Tricky inputs for the pin test: the plan's list plus the edges around them. */
const TRICKY = [
  ...OLD_ACCEPTED_INBOX_REFUSES,
  ...INBOX_ACCEPTS,
  'sam@example.com\n',
  '\nsam@example.com',
  ' sam@example.com',
  'sam@example.com ',
  'SAM@EXAMPLE.COM',
  'sam@example.co',
  'sam@localhost',
  'sam@[127.0.0.1]',
  '"sam"@example.com',
  '',
  AT_255,
  `a${AT_255}`,
];

const ENV = {
  INBOX_INGEST_URL: 'https://inbox.example/api/ingest',
  INBOX_SOURCE_SLUG: 'work-witus',
  INBOX_INGEST_SECRET: 'test-secret-0123456789abcdef0123456789abcdef',
};

// ─── The Inbox's email rule ─────────────────────────────────────────────────

test("this repo's zod uses the same email pattern as the Inbox's zod", () => {
  assert.equal(z.regexes.email.source, INBOX_ZOD_EMAIL_SOURCE);
});

test("pin: isInboxEmail agrees with the installed zod's z.string().email().max(255) on tricky addresses", () => {
  assert.equal(AT_255.length, 255);
  assert.equal(`a${AT_255}`.length, 256);
  for (const address of TRICKY) {
    assert.equal(isInboxEmail(address), INBOX_ZOD_EMAIL.safeParse(address).success, JSON.stringify(address));
  }
  // The plan's named cases, spelled out.
  assert.equal(isInboxEmail('a@b.c'), false);
  assert.equal(isInboxEmail('first&last@example.com'), false);
  assert.equal(isInboxEmail('sam@example.com\n'), false);
  assert.equal(isInboxEmail(AT_255), true);
  assert.equal(isInboxEmail(`a${AT_255}`), false);
});

test('isInboxEmail refuses every address the old check let through and the Inbox refuses', () => {
  for (const address of OLD_ACCEPTED_INBOX_REFUSES) {
    assert.equal(OLD_LOOSE_EMAIL.test(address), true, `old check accepted ${address}`);
    assert.equal(isInboxEmail(address), false, `isInboxEmail(${address})`);
  }
  for (const address of INBOX_ACCEPTS) assert.equal(isInboxEmail(address), true, address);
});

test('isInboxEmail caps at the Inbox limit of 255 characters', () => {
  assert.equal(INBOX_EMAIL_MAX, 255);
  assert.equal(isInboxEmail(AT_255), true);
  assert.equal(isInboxEmail(`a${AT_255}`), false);
});

// ─── toInboxContract ────────────────────────────────────────────────────────

test('toInboxContract trims, leaves out blank or refused fields, and caps lengths', () => {
  assert.deepEqual(
    toInboxContract({
      form_type: ' work-feedback ',
      submitter_email: '  sam@example.com\n',
      submitter_name: '  Sam  ',
      priority: 'high',
      payload: { a: 1 },
    }),
    {
      form_type: 'work-feedback',
      submitter_email: 'sam@example.com',
      submitter_name: 'Sam',
      priority: 'high',
      payload: { a: 1 },
    },
  );

  const blank = toInboxContract({ form_type: 'x', submitter_email: '   ', submitter_name: '', payload: {} });
  assert.equal('submitter_email' in blank, false);
  assert.equal('submitter_name' in blank, false);
  assert.equal('priority' in blank, false);

  const whitespaceName = toInboxContract({ form_type: 'x', submitter_name: '   ', payload: {} });
  assert.equal('submitter_name' in whitespaceName, false);

  for (const address of OLD_ACCEPTED_INBOX_REFUSES) {
    assert.equal('submitter_email' in toInboxContract({ form_type: 'x', submitter_email: address, payload: {} }), false);
  }

  const long = toInboxContract({
    form_type: 'f'.repeat(200),
    submitter_name: 'n'.repeat(400),
    priority: 'urgent' as 'high',
    payload: {},
  });
  assert.equal(long.form_type.length, INBOX_FORM_TYPE_MAX);
  assert.equal(long.submitter_name?.length, INBOX_NAME_MAX);
  assert.equal('priority' in long, false);

  assert.deepEqual(toInboxContract({ form_type: 'x', payload: null as unknown as Record<string, unknown> }).payload, {});
  assert.deepEqual(toInboxContract({ form_type: 'x', payload: [1, 2] as unknown as Record<string, unknown> }).payload, {});
});

// ─── deliverToInbox: shaping, refusals and logging ──────────────────────────

test('deliverToInbox is a quiet no-op when the Inbox is not configured (any of the three missing)', async () => {
  for (const env of [{}, { ...ENV, INBOX_SOURCE_SLUG: undefined }, { ...ENV, INBOX_INGEST_SECRET: '' }]) {
    let sent = 0;
    let logged = 0;
    const outcome = await deliverToInbox(
      { form_type: 'work-feedback', payload: {} },
      { tag: 't', env, send: async () => { sent++; return { ok: true, status: 201, id: 'x' }; }, logError: () => { logged++; } },
    );
    assert.equal(outcome, 'not_configured');
    assert.equal(sent, 0);
    assert.equal(logged, 0);
  }
});

test('deliverToInbox sends the shaped submission and logs nothing on success', async () => {
  const sentBodies: unknown[] = [];
  const logs: unknown[] = [];
  const outcome = await deliverToInbox(
    { form_type: 'work-feedback', submitter_email: ' josé@example.com ', submitter_name: ' ', payload: { m: 'hi' } },
    {
      tag: 't',
      env: ENV,
      send: async (args) => { sentBodies.push(args.submission); return { ok: true, status: 201, id: 'sub_1' }; },
      logError: (...a) => { logs.push(a); },
    },
  );
  assert.equal(outcome, 'sent');
  assert.deepEqual(sentBodies, [{ form_type: 'work-feedback', payload: { m: 'hi' } }]);
  assert.deepEqual(logs, []);
});

test('deliverToInbox logs a refusal and a thrown send with form_type and status only', async () => {
  const logs: Array<[string, Record<string, unknown>]> = [];
  const logError = (m: string, f: Record<string, unknown>) => { logs.push([m, f]); };
  const submission = { form_type: 'work-feedback', submitter_email: 'sam@example.com', payload: { feedback_id: 'fb1' } };

  const refused = await deliverToInbox(submission, {
    tag: 'inbox-mirror', env: ENV, logError,
    send: async () => ({ ok: false, status: 400, detail: '{"ok":false}' }),
  });
  assert.equal(refused, 'refused');

  const thrown = await deliverToInbox(submission, {
    tag: 'inbox-mirror', env: ENV, logError,
    send: async () => { throw new TypeError('fetch failed for sam@example.com'); },
  });
  assert.equal(thrown, 'error');

  assert.deepEqual(logs, [
    ['[inbox-mirror] Inbox refused the submission', { form_type: 'work-feedback', http_status: 400 }],
    ['[inbox-mirror] Inbox send failed with no response', { form_type: 'work-feedback', http_status: null }],
  ]);
  assert.doesNotMatch(JSON.stringify(logs), /sam@example\.com|fb1|TypeError|fetch failed|work-witus/);
});

// ─── The feedback mirror, end to end with a fake Inbox ──────────────────────
// These go through the real sendToInbox and replace global fetch, so they also hold for any
// code path that does not pass test doubles.

type FakeInbox = number | 'throw';

async function withFakeInbox(
  answer: FakeInbox,
  run: (requests: Array<{ url: string; body: Record<string, unknown> }>, errors: unknown[][]) => Promise<void>,
  env: Record<string, string> = ENV,
): Promise<void> {
  const savedFetch = globalThis.fetch;
  const savedError = console.error;
  const keys = Object.keys(ENV);
  const savedEnv = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  const requests: Array<{ url: string; body: Record<string, unknown> }> = [];
  const errors: unknown[][] = [];
  for (const k of keys) delete process.env[k];
  Object.assign(process.env, env);
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    requests.push({ url: String(url), body: JSON.parse(String(init?.body)) });
    if (answer === 'throw') throw new TypeError('fetch failed');
    const ok = answer >= 200 && answer < 300;
    return new Response(JSON.stringify(ok ? { ok: true, id: 'sub_1' } : { ok: false }), { status: answer });
  }) as typeof fetch;
  console.error = (...args: unknown[]) => { errors.push(args); };
  try {
    await run(requests, errors);
  } finally {
    globalThis.fetch = savedFetch;
    console.error = savedError;
    for (const k of keys) {
      if (savedEnv[k] === undefined) delete process.env[k];
      else process.env[k] = savedEnv[k];
    }
  }
}

test('the feedback mirror leaves out an auth email the Inbox would refuse, so the mirror still arrives', async () => {
  await withFakeInbox(201, async (requests, errors) => {
    await mirrorFeedbackToInbox({
      category: 'bug',
      message: 'The timer stopped.',
      feedbackId: 'fb000000-0000-4000-8000-000000000001',
      submitterEmail: 'first&last@example.com',
    });
    assert.equal(requests.length, 1);
    const body = requests[0].body;
    assert.equal(body.form_type, 'work-bug-report');
    assert.equal(body.priority, 'high');
    assert.equal('submitter_email' in body, false);
    const payload = body.payload as Record<string, unknown>;
    assert.equal(payload.feedback_id, 'fb000000-0000-4000-8000-000000000001');
    assert.equal(payload.app, 'work-witus');
    assert.deepEqual(errors, []);
  });
});

test('the feedback mirror sends a good auth email, trimmed, with the mapped form_type', async () => {
  await withFakeInbox(201, async (requests, errors) => {
    await mirrorFeedbackToInbox({
      category: 'feature',
      message: 'Dark mode please',
      feedbackId: 'fb2',
      kind: 'reply',
      submitterEmail: ' sam@example.com ',
    });
    assert.deepEqual(requests[0].body, {
      form_type: 'work-feature-request',
      submitter_email: 'sam@example.com',
      priority: 'normal',
      payload: {
        kind: 'reply',
        category: 'feature',
        message: 'Dark mode please',
        feedback_id: 'fb2',
        app: 'work-witus',
        url: 'https://work.witus.online/admin/feedback',
      },
    });
    assert.deepEqual(errors, []);
  });
});

test('the feedback mirror logs a refusal with form_type and status only', async () => {
  await withFakeInbox(400, async (_requests, errors) => {
    await mirrorFeedbackToInbox({ category: 'general', message: 'Hello', feedbackId: 'fb1', submitterEmail: 'sam@example.com' });
    assert.deepEqual(errors, [
      ['[inbox-mirror] Inbox refused the submission', { form_type: 'work-feedback', http_status: 400 }],
    ]);
  });
});

test('the feedback mirror logs a thrown send with form_type and http_status null only', async () => {
  await withFakeInbox('throw', async (requests, errors) => {
    await mirrorFeedbackToInbox({ category: 'general', message: 'Hello', feedbackId: 'fb1', submitterEmail: 'sam@example.com' });
    assert.equal(requests.length, 1);
    assert.deepEqual(errors, [
      ['[inbox-mirror] Inbox send failed with no response', { form_type: 'work-feedback', http_status: null }],
    ]);
    assert.doesNotMatch(JSON.stringify(errors), /TypeError|sam@example\.com|work-witus/);
  });
});

test('the feedback mirror sends nothing and logs nothing when INBOX_SOURCE_SLUG is missing (Production on 2026-12-09)', async () => {
  const withoutSlug: Record<string, string> = { ...ENV };
  delete withoutSlug.INBOX_SOURCE_SLUG;
  await withFakeInbox(201, async (requests, errors) => {
    await mirrorFeedbackToInbox({ category: 'bug', message: 'x', feedbackId: 'fb3', submitterEmail: 'sam@example.com' });
    assert.equal(requests.length, 0);
    assert.deepEqual(errors, []);
  }, withoutSlug);
});

// ─── Every Inbox send goes through deliverToInbox ───────────────────────────

test('only lib/inbox-deliver.ts calls sendToInbox, so no send skips the shaping', () => {
  const offenders: string[] = [];
  for (const dir of ['app', 'lib', 'components']) {
    for (const entry of readdirSync(join(ROOT, dir), { recursive: true }) as string[]) {
      if (!/\.(ts|tsx)$/.test(entry)) continue;
      const rel = join(dir, entry);
      if (rel === join('lib', 'inbox-sender.ts') || rel === join('lib', 'inbox-deliver.ts')) continue;
      // An import of the sender, or a call to it. A comment that names the file is fine.
      const src = read(rel);
      if (/from\s+['"][^'"]*inbox-sender(\.ts)?['"]/.test(src) || /\bsendToInbox\s*\(/.test(src)) offenders.push(rel);
    }
  }
  assert.deepEqual(offenders, []);
});
