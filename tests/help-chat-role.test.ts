// File: tests/help-chat-role.test.ts
// The help chat took `role` from the request body, so any signed-in user could read the admin help
// articles (plans/bugs/01-authorization-gaps-2026-10-05.md, "Help chat"). The server now decides
// from the session. Run with `npm run test:auth`.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EMBED_DIMS } from '../lib/ai/mistral-embed.ts';
import { ADMIN_HELP_ROLE, HELP_MATCH_FN, matchVisibleHelpArticles, type Rpc } from '../lib/rag/retrieve.ts';

const VECTOR = Array.from({ length: EMBED_DIMS }, () => 0.01);

/** A fake match_help_articles_v2 that applies the SQL's own role rule to a fixed set of rows. */
function fakeRpc(rows: Array<{ id: string; role: string; similarity: number }>) {
  const calls: Array<{ fn: string; args: Record<string, unknown> }> = [];
  const rpc: Rpc = async (fn, args) => {
    calls.push({ fn, args });
    const roleFilter = args.role_filter as string | null;
    const data = rows
      .filter((r) => roleFilter === null || r.role === roleFilter || r.role === 'all')
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, args.match_count as number)
      .map((r) => ({ ...r, title: r.id, content: r.id }));
    return { data, error: null };
  };
  return { rpc, calls };
}

// The closest rows are admin articles, the case that leaked.
const ROWS = [
  { id: 'admin-campaigns', role: 'admin', similarity: 0.99 },
  { id: 'admin-banners', role: 'admin', similarity: 0.98 },
  { id: 'contractor-jobs', role: 'contractor', similarity: 0.9 },
  { id: 'lister-roster', role: 'lister', similarity: 0.8 },
  { id: 'all-offline', role: 'all', similarity: 0.7 },
  { id: 'contractor-time', role: 'contractor', similarity: 0.6 },
  { id: 'all-theme', role: 'all', similarity: 0.5 },
];

test('a non-admin never gets an admin article, and still gets five of the rest', async () => {
  const { rpc, calls } = fakeRpc(ROWS);
  const { matches } = await matchVisibleHelpArticles(rpc, VECTOR, { app: 'contractor', isAdmin: false, count: 5 });
  assert.equal(calls[0].fn, HELP_MATCH_FN);
  assert.ok(matches.every((m) => m.role !== ADMIN_HELP_ROLE), 'no admin rows');
  assert.deepEqual(
    matches.map((m) => m.id),
    ['contractor-jobs', 'lister-roster', 'all-offline', 'contractor-time', 'all-theme'],
  );
});

test('the admin account gets every article, admin ones included', async () => {
  const { rpc } = fakeRpc(ROWS);
  const { matches } = await matchVisibleHelpArticles(rpc, VECTOR, { app: 'contractor', isAdmin: true, count: 5 });
  assert.deepEqual(
    matches.map((m) => m.id),
    ['admin-campaigns', 'admin-banners', 'contractor-jobs', 'lister-roster', 'all-offline'],
  );
});

test('the search itself carries no role from the caller', async () => {
  const { rpc, calls } = fakeRpc(ROWS);
  await matchVisibleHelpArticles(rpc, VECTOR, { app: 'contractor', isAdmin: false });
  assert.equal(calls[0].args.role_filter, null);
  assert.equal(calls[0].args.app_filter, 'contractor');
});

test('the help chat route reads no role from the request body and asks requireAdmin instead', () => {
  const src = readFileSync(new URL('../app/api/help/chat/route.ts', import.meta.url), 'utf8');
  assert.match(src, /const \{ question \} = await request\.json\(\);/);
  assert.doesNotMatch(src, /\brole\b\s*[,}][^\n]*request\.json/, 'role is not taken from the body');
  assert.doesNotMatch(src, /role:\s*role/, 'no body role is passed to the search');
  assert.match(src, /isAdmin = \(await requireAdmin\(\)\)\.ok/);
  assert.match(src, /matchVisibleHelpArticles\(/);
});
