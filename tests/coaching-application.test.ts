// tests/coaching-application.test.ts
// The coaching application checks (lib/coaching/application.ts) and the route that uses them
// (app/api/coaching/route.ts). Plan 19 item 5: the route used the loose email pattern the ecosystem
// replaced on 2026-12-09, which accepted addresses no mail reaches (a@b.c).
// Run: npm run test:inbox
//
// No network, no database. Every name and address below is made up.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  COACHING_MESSAGES,
  checkCoachingApplication,
} from '../lib/coaching/application.ts';

const ROOT = join(import.meta.dirname, '..');
const ROUTE = readFileSync(join(ROOT, 'app/api/coaching/route.ts'), 'utf8');

/** The route's check before 2026-12-09. */
const OLD_LOOSE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const good = { name: 'Sam Rivera', email: 'sam@example.com', priorities: ['longevity'] };

test('a@b.c is refused (the old check accepted it) and a normal address is accepted', () => {
  assert.equal(OLD_LOOSE_EMAIL.test('a@b.c'), true, 'the old check let a@b.c through');
  assert.deepEqual(checkCoachingApplication({ ...good, email: 'a@b.c' }), {
    ok: false,
    error: COACHING_MESSAGES.invalidEmail,
  });

  const accepted = checkCoachingApplication(good);
  assert.equal(accepted.ok, true);
  assert.equal(accepted.ok && accepted.application.email, 'sam@example.com');
});

test('other addresses the old check accepted and the Inbox rule refuses are refused', () => {
  for (const email of ['first&last@example.com', 'sam@example.c', 'a..b@example.com', 'josé@example.com', 'user@example.com.']) {
    assert.equal(OLD_LOOSE_EMAIL.test(email), true, email);
    assert.deepEqual(checkCoachingApplication({ ...good, email }), { ok: false, error: COACHING_MESSAGES.invalidEmail }, email);
  }
});

test('a good application is trimmed, the email lowercased, and blanks become null', () => {
  assert.deepEqual(
    checkCoachingApplication({
      name: '  Sam Rivera ',
      email: ' Sam@Example.COM\n',
      role: '   ',
      priorities: ['longevity', 'strength'],
      message: '  ',
    }),
    {
      ok: true,
      application: {
        name: 'Sam Rivera',
        email: 'sam@example.com',
        role: null,
        priorities: ['longevity', 'strength'],
        message: null,
      },
    },
  );
});

test('the other checks keep their messages and caps', () => {
  const fail = (body: unknown) => {
    const r = checkCoachingApplication(body);
    return r.ok ? null : r.error;
  };
  assert.equal(fail({ ...good, name: '  ' }), COACHING_MESSAGES.required);
  assert.equal(fail({ ...good, email: '' }), COACHING_MESSAGES.required);
  // A non-text name or email used to throw (a 500); now it is a 400 like a missing one.
  assert.equal(fail({ ...good, name: 42 }), COACHING_MESSAGES.required);
  assert.equal(fail({ ...good, email: ['sam@example.com'] }), COACHING_MESSAGES.required);
  assert.equal(fail(null), COACHING_MESSAGES.required);
  assert.equal(fail({ ...good, name: 'n'.repeat(201) }), COACHING_MESSAGES.tooLong);
  assert.equal(fail({ ...good, email: `${'a'.repeat(243)}@example.com` }), COACHING_MESSAGES.tooLong);
  assert.equal(fail({ ...good, priorities: [] }), COACHING_MESSAGES.noPriorities);
  assert.equal(fail({ ...good, priorities: 'longevity' }), COACHING_MESSAGES.noPriorities);
  assert.equal(fail({ ...good, message: 'm'.repeat(5001) }), COACHING_MESSAGES.messageTooLong);
  assert.equal(fail({ ...good, name: 'n'.repeat(200), message: 'm'.repeat(5000) }), null);
});

test('the route checks with checkCoachingApplication, not the old loose regex', () => {
  assert.match(ROUTE, /const checked = checkCoachingApplication\(await req\.json\(\)\);/);
  assert.match(ROUTE, /if \(!checked\.ok\) \{\s*return NextResponse\.json\(\{ error: checked\.error \}, \{ status: 400 \}\);\s*\}/);
  assert.doesNotMatch(ROUTE, /\[\^\\s@\]\+@/);
  // The checked application is what the rate limit compares and what the table stores.
  assert.match(ROUTE, /\.eq\('email', application\.email\)/);
  assert.match(ROUTE, /from\('coaching_applications'\)\.insert\(application\)/);
});

test('the route logs a failure with the error code only, never the row', () => {
  assert.doesNotMatch(ROUTE, /console\.error\('Coaching application error:', err\)/);
  assert.match(ROUTE, /console\.error\('Coaching application error:', \{ code: /);
});
