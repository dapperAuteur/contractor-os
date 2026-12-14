// File: tests/safe-redirect.test.ts
// The demo-login open redirect (plans/bugs/01-authorization-gaps-2026-10-05.md, "Demo login"):
// `//evil.com` passed the route's `startsWith('/')` check and came back as the place to send the
// browser. Run with `npm run test:auth`.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { safeRedirectPath } from '../lib/auth/safe-redirect.ts';

test('same-site paths pass through unchanged, query and hash included', () => {
  assert.equal(safeRedirectPath('/dashboard/contractor'), '/dashboard/contractor');
  assert.equal(
    safeRedirectPath('/dashboard/contractor/jobs?tour=auto'),
    '/dashboard/contractor/jobs?tour=auto',
  );
  assert.equal(safeRedirectPath('/dashboard/finance#accounts'), '/dashboard/finance#accounts');
});

test('protocol-relative and backslash forms that leave the site are refused', () => {
  for (const value of [
    '//evil.com',
    '//evil.com/dashboard',
    '/\\evil.com',
    '/\\/evil.com',
    '\\\\evil.com',
    '/\t/evil.com',
    '/\n/evil.com',
  ]) {
    assert.equal(safeRedirectPath(value), null, JSON.stringify(value));
  }
});

test('absolute URLs, other schemes and non-strings are refused', () => {
  for (const value of [
    'https://evil.com',
    'http://evil.com/dashboard',
    'javascript:alert(1)',
    'dashboard/contractor',
    ' /dashboard',
    '',
    undefined,
    null,
    42,
    ['/dashboard'],
  ]) {
    assert.equal(safeRedirectPath(value), null, JSON.stringify(value));
  }
});

test('a path that only looks odd but stays on the site comes back resolved, still on the site', () => {
  assert.equal(safeRedirectPath('/dashboard/../admin'), '/admin');
  assert.equal(safeRedirectPath('/a/b/./c'), '/a/b/c');
});

test('demo-login takes its redirect only through safeRedirectPath', () => {
  const src = readFileSync(new URL('../app/api/auth/demo-login/route.ts', import.meta.url), 'utf8');
  assert.match(src, /safeRedirectPath\(body\.redirect\)/);
  assert.doesNotMatch(src, /redirect\.startsWith\('\/'\)/, 'the bare startsWith check is gone');
});
