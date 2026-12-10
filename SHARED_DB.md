# Shared Database: Work.WitUS + CentenarianOS

Both **Work.WitUS** (contractor-os) and **CentenarianOS** (centenarian-os) share the same Supabase database and `profiles` table. Migrations in either repo must not break the other app.

## Rules

1. **Always use `IF NOT EXISTS` / `IF EXISTS`** for additive or removal migrations.
2. **Never drop columns** that the other app relies on — check both repos first.
3. **Copy new migrations to both repos** so schema history stays in sync.
4. **Run the migration once** from whichever repo you're working in.

## Pending policy and function changes (2026-12-09, task 33; not applied yet)

Written in Work.WitUS, run by hand by BAM (docs/05-operations.md, section 4):

| File | Objects | Used by CentenarianOS? |
|---|---|---|
| `240_union_writes_through_api.sql` | policies on `union_documents`, `union_document_chunks`, `union_rag_submissions` | No (no reference in CentOS `origin/main` c0f3df52) |
| `241_venue_change_requests_insert_check.sql` | the insert policy on `venue_change_requests` | No |
| `242_blog_rpcs_check_visibility.sql` | `toggle_blog_like`, `toggle_blog_save`, `log_blog_event`; policies on `blog_likes`, `blog_saves`, `blog_events` | **Yes**: CentOS calls the same three functions from the same routes. Every current call keeps working; a like or save on a post the viewer cannot see is refused. Needs BAM's OK for CentOS before it runs |

Copy each file into CentenarianOS's `supabase/migrations/` after it is applied (rule 3).

## Columns added by Work.WitUS (not used by CentenarianOS)

| Table | Column | Type | Default | Migration | Notes |
|-------|--------|------|---------|-----------|-------|
| `profiles` | `clock_format` | `text` | `'12h'` | `120_add_clock_format.sql` | 12h/24h clock preference. CentOS can safely ignore. |
| `tasks` | `source_type` | `text` | `NULL` | `147_task_source_tracking.sql` | Origin of auto-synced tasks (e.g., `invoice_due`). CentOS reads this to style synced tasks. |
| `tasks` | `source_id` | `uuid` | `NULL` | `147_task_source_tracking.sql` | ID of the source record (e.g., invoice ID). Used with `source_type`. |
| `contractor_jobs` | `event_id` | `uuid` | `NULL` | `149_job_notes_events_multiuser.sql` | FK to `contractor_events`. Groups jobs under a shared event. CentOS can safely ignore. |
| `user_contacts` | `contact_subtype` | `text` | `NULL` | `150_contacts_system.sql` | `'person'` or `'company'`. CentOS can safely ignore. |
| `user_contacts` | `job_title` | `text` | `NULL` | `150_contacts_system.sql` | Contact's job title. CentOS can safely ignore. |
| `user_contacts` | `company_name` | `text` | `NULL` | `150_contacts_system.sql` | Denormalized company name from tags. CentOS can safely ignore. |
| `user_contacts` | `home_city` | `text` | `NULL` | `150_contacts_system.sql` | Contact home city. CentOS can safely ignore. |
| `user_contacts` | `home_state` | `text` | `NULL` | `150_contacts_system.sql` | Contact home state. CentOS can safely ignore. |
| `user_contacts` | `home_country` | `text` | `NULL` | `150_contacts_system.sql` | Contact home country. CentOS can safely ignore. |
| `user_contacts` | `last_worked_with` | `date` | `NULL` | `150_contacts_system.sql` | Last job start_date where contact was on crew. CentOS can safely ignore. |
| `user_contacts` | `total_jobs_together` | `int` | `0` | `150_contacts_system.sql` | Count of jobs worked together. CentOS can safely ignore. |
| `help_articles` | `embedding_v2` | `vector(1024)` | `NULL` | `226_mistral_embeddings_v2.sql` | mistral-embed vectors for Work.WitUS's rows (`app = 'contractor'`), read by `match_help_articles_v2`. CentOS keeps writing/reading the legacy `embedding` (768) column and `match_help_articles`; this column stays NULL on its rows. hnsw index `idx_help_articles_embedding_v2`. |
| `union_document_chunks` | `embedding_v2` | `vector(1024)` | `NULL` | `226_mistral_embeddings_v2.sql` | mistral-embed vectors for union RAG, read by `match_union_chunks_v2` (server-only: EXECUTE revoked from anon/authenticated). Work.WitUS no longer writes the legacy `embedding` (768). hnsw index `idx_union_chunks_embedding_v2`. |

**Functions added by Work.WitUS (226):** `match_help_articles_v2`, `match_union_chunks_v2`. The legacy
`match_help_articles` (used by CentOS) and `match_union_chunks` are unchanged; drop the legacy columns
and functions only in a later cleanup, after CentOS stops using `help_articles.embedding`.

**Known cross-app hazard (found 2026-11-04, not changed here):** CentOS's help ingest
(`lib/admin/syncKnowledge.ts` `syncHelpArticles`, `app/api/admin/help/ingest`) deletes EVERY
`help_articles` row (`.neq('id', zero-uuid)`), Work.WitUS's `app = 'contractor'` rows included. Work.WitUS's
nightly Knowledge Sync re-embeds them, so the help chat is empty for at most a day after a CentOS ingest.
The fix belongs in CentOS (filter the delete by `app`).

## Columns added by CentenarianOS (not used by Work.WitUS)

_None currently tracked. Add entries here when CentOS adds columns that Work.WitUS doesn't use._

## Tables added by Work.WitUS (not used by CentenarianOS)

| Table | Migration | Notes |
|-------|-----------|-------|
| `job_notes` | `149_job_notes_events_multiuser.sql` | Per-user private/public notes on contractor jobs. |
| `contractor_events` | `149_job_notes_events_multiuser.sql` | Event grouping for contractor jobs. Reduces field duplication when creating many jobs for the same event. |
| `contact_phones` | `150_contacts_system.sql` | Multiple phone numbers per contact (label, is_primary). |
| `contact_emails` | `150_contacts_system.sql` | Multiple email addresses per contact (label, is_primary). |
| `contact_tags` | `150_contacts_system.sql` | Flexible tagging for contacts (company, role, skill, group, custom). |
| `contact_job_roles` | `150_contacts_system.sql` | Many-to-many linking contacts to jobs with crew roles (POC, coordinator, tech lead, etc.). |
| `contact_shares` | `150_contacts_system.sql` | Contact sharing between users with pending/accepted/declined status. |

| `email_campaigns` | `161_email_campaigns.sql` | Email marketing campaigns. Uses `app` column: `'contractor'` for Work.WitUS, `'centenarian'` for CentOS. Each app only reads/writes its own campaigns. |
| `email_sends` | `161_email_campaigns.sql` | Per-recipient send tracking for campaigns. Linked to `email_campaigns` via `campaign_id`. |
| `marketing_banners` | `162_marketing_banners.sql` | In-app upgrade banners. Uses `app` column: `'contractor'` for Work.WitUS, `'centenarian'` for CentOS. Admin creates banners targeted to subscription tiers with optional date ranges. |
| `referral_reward_tiers` | `163_referral_rewards.sql` | Reward tier definitions (Bronze/Silver/Gold). Uses `app` column. Seeded with WitUS defaults — CentOS should insert its own tiers with `app='centenarian'`. |
| `referral_rewards` | `163_referral_rewards.sql` | Tracks which rewards have been applied to which users. Unique constraint on `(user_id, tier_id)` prevents duplicates. |

## Columns added by Work.WitUS (shared tables)

| Table | Column | Type | Default | Migration | Notes |
|-------|--------|------|---------|-----------|-------|
| `profiles` | `dashboard_widgets` | JSONB | `'[]'` | `165_dashboard_widgets.sql` | Widget visibility and order. Format: `[{id, visible, order}]`. Empty = default widgets. CentOS can use same column with different widget IDs. |

## Columns added to shared tables (notification preferences)

| Table | Column(s) | Type | Migration | Notes |
|-------|-----------|------|-----------|-------|
| `notification_preferences` | `email_marketing` | BOOL | `164_notification_preferences_expand.sql` | Email campaign opt-out. Checked by campaign send API. Default `true`. |
| `notification_preferences` | `email_weekly_digest` | BOOL | `164_notification_preferences_expand.sql` | Weekly digest opt-out. Default `true`. |
| `notification_preferences` | `invoice_status_reminder` | BOOL | `164_notification_preferences_expand.sql` | Push notification for invoice status changes. |
| `notification_preferences` | `assignment_update` | BOOL | `164_notification_preferences_expand.sql` | Push notification for assignment grading/feedback. |
| `notification_preferences` | `course_update` | BOOL | `164_notification_preferences_expand.sql` | Push notification for new lessons/announcements. |

| `paychecks` | `168_paycheck_reconciliation.sql` | Groups invoices into paychecks with tax tracking and deposit splits. Work.WitUS only. |
| `paycheck_invoices` | `168_paycheck_reconciliation.sql` | Join table linking paychecks to invoices. |
| `paycheck_taxes` | `168_paycheck_reconciliation.sql` | Per-line tax withholding tracking with expected vs actual. |
| `paycheck_deposits` | `168_paycheck_reconciliation.sql` | Multi-account deposit splits with linked financial transactions. |

## Tables added by CentenarianOS (used by both)

| Table | Migration | Notes |
|-------|-----------|-------|
| `equipment_media` | `119_equipment_media.sql` | Multi-media gallery for equipment items. Used by both apps. |
| `witus_identities` | CentOS `20260630120000_witus_identities.sql`, copied here as `196_witus_identities.sql` | Maps a WitUS OIDC `sub` (accounts.witus.online) to a Supabase user. Written by each app's "Sign in with WitUS" callback. RLS on with no policies — service role only. Both copies are `create table if not exists`, so whichever app runs first wins and the other is a no-op. |

## ⚠️ Corrections found 2026-08-28 (this doc was incomplete)

While sizing the database split (`centenarian-os/plans/55-stage2-db-split.md`) two couplings were
measured that this document did not list. Both dominate the migration effort, and the split was
under-estimated because the plan was written from this file.

| Coupling | Reality | Why it matters |
|---|---|---|
| `financial_transactions` | **CentOS-owned** (`051_financial_dashboard.sql`). Work.WitUS **WRITES** to it from 8+ routes (invoices, paychecks, deposits, transfers, transactions, job costs, activity-links) and it carries `job_id`. | "Personal finance" and "business finance" are the same table today. Splitting it is the second-hardest part of the DB split, after identity. |
| `invoices` | **CentOS-owned** (`058_invoices.sql`), with full CRUD **and UI in BOTH apps** (`/dashboard/finance/invoices` exists in each). | Moving invoices to Work.WitUS is an **ownership transfer**, not a table move. BAM confirmed 2026-08-27 that CentOS raises no personal invoices, so CentOS's authoring routes are removed in Phase 4. |
| `profiles` | Read by **88 files** in Work.WitUS and 83 in CentOS. | This is identity, and it is the blocker. Chosen approach: Route B — Work.WitUS gets its own `profiles` seeded from a snapshot; SSO is a later, separate project. |

## New: income_events projection (Phase 2, in progress)

CentOS added `income_events` (migration `196_income_events.sql`) — a **local projection** of
business income that Work.WitUS pushes to via a signed webhook at `POST /api/events/income`.
It mirrors the `expected_payments` view column-for-column so consumers change one table name.

CentOS's forecast and planner now read the projection through `lib/finance/income-source.ts`,
falling back to the `expected_payments` view while the projection is empty. **The view and both
sync triggers below stay in place until the projection is proven live** — nothing here is removed
yet, so both apps keep working during the transition.

## Views (cross-app)

| View | Migration | Notes |
|------|-----------|-------|
| `expected_payments` | `153_expected_payments_view.sql` | Unions expected incoming money from `contractor_jobs.est_pay_date` (completed/invoiced jobs) and `invoices.due_date` (sent/overdue receivables). Returns `user_id, source_type, source_id, expected_date, label, reference_number, expected_amount, status, start_date, end_date, brand_id, created_at`. Both apps can `SELECT * FROM expected_payments WHERE user_id = ?`. |

## Triggers (cross-app)

| Trigger | Table | Migration | Notes |
|---------|-------|-----------|-------|
| `trg_invoice_due_to_task` | `invoices` | `148_invoice_task_sync_trigger.sql` | When a receivable invoice is sent, creates a CentOS planner task on the due date. Marks task completed on payment, archives on cancellation. Auto-creates "Work.WitUS Sync > Finances > Invoice Due Dates" milestone hierarchy. |
| `trg_pay_date_to_task` | `contractor_jobs` | `154_pay_date_task_sync_trigger.sql` | When a completed/invoiced job has `est_pay_date`, creates a CentOS planner task on that date. Marks task completed when job status → paid, archives on cancellation. Uses `source_type = 'expected_payment'`. Auto-creates "Work.WitUS Sync > Finances > Expected Payments" milestone. |

## Edge Functions (shared)

| Function | Location | Notes |
|----------|----------|-------|
| `unified-schedule` | `supabase/functions/unified-schedule/` | Merges CentOS tasks + Work.WitUS jobs + invoice due dates + expected payments into a single feed. Supports `feed`, `availability`, and `ics` actions. The `feed` and `ics` actions include `expected_payment` items from the `expected_payments` VIEW. Both apps can call this. |

## Shared columns (used by both)

- `profiles.dashboard_home` — user's preferred home page (different defaults per app)
- `profiles.scan_auto_save_images` — scan preference
- `profiles.likes_public` — social privacy setting
- `profiles.show_done_counts` — activity count visibility
- `profiles.fiscal_year_start_month` — fiscal year start month (INT, 1-12, default 1). Migration `155_fiscal_calendar.sql`.
- `profiles.fiscal_year_start_day` — fiscal year start day (INT, 1-28, default 1). Migration `155_fiscal_calendar.sql`.
- `profiles.theme` — user theme preference: `'light'`, `'dark'`, or `'system'` (TEXT, default `'light'`). Migration `166_theme_preference.sql`. Both apps share this column.
