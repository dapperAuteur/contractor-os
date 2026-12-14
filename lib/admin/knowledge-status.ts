// File: lib/admin/knowledge-status.ts
// The answer of GET /api/admin/knowledge/status, shared by the route and the /admin/sync page so the
// two cannot drift apart again. They had: the route sent `lastSyncedAt` while the page read `value`
// and `lastSynced`, so "Last knowledge sync" said "Never synced" after every reload, however many
// syncs had run (BAM, 2026-11-13; plans/bugs/2026-11-13-admin-sync-never-synced.md).
//
// Pure, no imports: loaded by the route, the client page and the node test runner.

export interface KnowledgeStatus {
  /** ISO time of the last completed knowledge sync (platform_settings.knowledge_last_synced_at). */
  lastSyncedAt: string | null;
}

/** The last sync time from the status answer, or null when there is none or the answer is odd. */
export function lastSyncedFromStatus(body: unknown): string | null {
  if (!body || typeof body !== 'object') return null;
  const value = (body as Partial<KnowledgeStatus>).lastSyncedAt;
  return typeof value === 'string' && value ? value : null;
}
