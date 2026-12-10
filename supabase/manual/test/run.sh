#!/bin/bash
# supabase/manual/test/run.sh: test 240-242 (apply, preview, rollback) on a throwaway LOCAL Postgres.
# Never touches the shared Supabase project. Needs initdb, pg_ctl and psql (Postgres 14+) on PATH.
#   bash supabase/manual/test/run.sh
# Steps: stub of the live objects -> the 2026-12-09 state (the three rollback files) -> probe that each
# gap is open -> apply twice -> previews -> behavior checks -> rollback twice -> exact comparison with
# the starting state and with the live catalog read on 2026-12-09 (live-2026-12-09-*.txt).
set -euo pipefail
export PGOPTIONS="-c client_min_messages=warning"
HERE="$(cd "$(dirname "$0")" && pwd)"
R="$(cd "$HERE/../.." && pwd)"
T="$(mktemp -d /tmp/wsql.XXXXXX)"   # short path: the Unix socket path must stay under ~100 characters
FILES=(240_union_writes_through_api 241_venue_change_requests_insert_check 242_blog_rpcs_check_visibility)
TABLES="'union_documents','union_document_chunks','union_rag_submissions','venue_change_requests','blog_likes','blog_saves','blog_events'"
mkdir -p "$T/sock"
initdb -D "$T/data" -U postgres --auth=trust >/dev/null
pg_ctl -D "$T/data" -l "$T/pg.log" -o "-p 55439 -k $T/sock -c listen_addresses=''" -w start >/dev/null
trap 'pg_ctl -D "$T/data" -m fast -w stop >/dev/null; rm -rf "$T"' EXIT
P=(psql -X -q -h "$T/sock" -p 55439 -U postgres -d postgres -v ON_ERROR_STOP=1)
fail() { echo "FAIL: $*"; exit 1; }
snapshot() { "${P[@]}" -At -c "SELECT kind||' :: '||item FROM public.t_snapshot ORDER BY 1"; }
expect_notice() { PGOPTIONS="-c client_min_messages=notice" "${P[@]}" -f "$1" 2>&1 | grep -q "$2" || fail "$1 did not report: $2"; echo "ok   $2"; }

"${P[@]}" -f "$HERE/stub.sql" >/dev/null
for f in "${FILES[@]}"; do "${P[@]}" -f "$R/manual/$f.rollback.sql" >/dev/null; done
"${P[@]}" -f "$HERE/helpers.sql" >/dev/null
snapshot > "$T/s0.txt"
expect_notice "$HERE/probe-before.sql" "PROBE OK"

for i in 1 2; do for f in "${FILES[@]}"; do "${P[@]}" -f "$R/migrations/$f.sql" >/dev/null || fail "apply $f (run $i)"; done; done
echo "ok   apply 240, 241, 242 twice"
for f in "${FILES[@]}"; do "${P[@]}" -f "$R/manual/$f.preview.sql" >/dev/null || fail "preview $f"; done
echo "ok   previews run (READ ONLY transactions)"
expect_notice "$HERE/behavior-after.sql" "AFTER OK"

for i in 1 2; do for f in 242_blog_rpcs_check_visibility 241_venue_change_requests_insert_check 240_union_writes_through_api; do
  "${P[@]}" -f "$R/manual/$f.rollback.sql" >/dev/null || fail "rollback $f (run $i)"; done; done
snapshot > "$T/s2.txt"
diff -q "$T/s0.txt" "$T/s2.txt" >/dev/null || { diff "$T/s0.txt" "$T/s2.txt"; fail "rollback did not restore the starting state"; }
echo "ok   rollback twice restores the starting state ($(wc -l < "$T/s0.txt" | tr -d ' ') policies, functions and grants)"
expect_notice "$HERE/probe-before.sql" "PROBE OK"

"${P[@]}" -At -c "SELECT tablename||' | '||policyname||' | '||permissive||' | '||roles::text||' | '||cmd||' | '||coalesce(qual,'-')||' | '||coalesce(with_check,'-') FROM pg_policies WHERE schemaname='public' AND tablename IN ($TABLES) ORDER BY tablename, policyname" > "$T/pol.txt"
diff <(tr -s ' \n' ' ' < "$T/pol.txt") <(tr -s ' \n' ' ' < "$HERE/live-2026-12-09-policies.txt") >/dev/null || fail "rolled-back policies differ from the live catalog of 2026-12-09"
echo "ok   rolled-back policies match the live catalog of 2026-12-09"
"${P[@]}" -At -c "SELECT pg_get_functiondef(p.oid) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN ('log_blog_event','toggle_blog_like','toggle_blog_save') ORDER BY p.proname" > "$T/fn.txt"
diff -q "$T/fn.txt" "$HERE/live-2026-12-09-functions.txt" >/dev/null || fail "rolled-back function bodies differ from the live catalog"
echo "ok   rolled-back function bodies match the live catalog byte for byte"
echo "ALL PASSED"
