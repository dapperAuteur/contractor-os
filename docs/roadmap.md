---
app: work
name: Work.WitUS
stage: live
url: https://work.witus.online
updated: 2026-12-14
---

## Live now
- Jobs with clients, locations, multi-day scheduling, crew and job documents
- Time tracking with clock in and out, overtime rules and auto-generated invoices
- Finance accounts, transactions, budgets and expected payments
- Equipment and depreciation, contacts and crew boards
- Travel and job mileage live in RideWitUS; the Travel link and each job's Mileage tab explain the move and link out (plan 18 Phase 1)
- Work.WitUS keeps only its own data: CentenarianOS panels and cross-module reads are gone (plan 18 Phase 1)
- Document scanner with AI classification. Scanning needs a connection: offline, the scanner says so instead of losing the photos with "Scan failed"; union document uploads made offline are saved on the device and sent when the connection returns (bug 2026-12-03, fixed 2026-12-14)
- Union hub: membership, dues and documents
- Sign in with WitUS beside email sign-in with two-factor
- Email sent through Mailgun under the Work.WitUS name
- Signed income and work-schedule events sent to CentenarianOS instead of shared database triggers
- Help-article knowledge sync paced under Google's free-tier embedding limit, re-embeds only changed articles, runs in chunks from /admin/sync with a short error list (2026-11-04)
- Embeddings moved from Gemini to Mistral `mistral-embed` (1024 dimensions, `embedding_v2` columns): help articles and union documents go in batched, paced requests, so the help sync no longer hits Gemini's 100-a-minute free-tier limit; chats degrade to "nothing found" until rows are re-embedded; /admin/sync gains Re-embed Union Documents; union uploads no longer hang on the last chunk. Needs migration 226 applied by hand and MISTRAL_API_KEY set (2026-11-05)
- One site-URL helper (`lib/site-url.ts`) with the work.witus.online default and a warning when the configured host is another app's (2026-11-04)
- Sign out leaves only this app; a second control signs out of WitUS everywhere
- Feedback copies to the WitUS Inbox keep to the Inbox's rules: every send is shaped first (an auth email the Inbox would refuse is left out, so the copy still arrives) and a refusal or failed send is logged with form type and status only (docs/integrations/witus-inbox-sender.md, 2026-12-09)

## In progress
- Feedback copies reaching the WitUS Inbox: `INBOX_SOURCE_SLUG` set in Production on 2026-12-10; confirmed once a test submission shows up in the Inbox (task 34)
- Close the direct database write paths left from the October security pass (union documents, venue change requests, blog like/save/event counts): SQL 240-242 written and tested on a local copy, waiting for BAM to run it; 242 also covers CentenarianOS (task 33)
- Separation from CentenarianOS (CentenarianOS plan 55): own repo, own deploy, own sign-in and signed events are done. The database is NOT separate yet: production still reads and writes CentenarianOS's Supabase project (verified 2026-10-30). A second database is attached in Vercel but no code uses it
- Own Neon database (plan 18): the Drizzle schema, migrations and migrate workflow are built and the schema is on the Neon dev branch (2026-10-30). Next the data access moves to Drizzle module by module, still on Supabase; then data copy, new sign-in, and the cutover

## Next
- Move the data access to Drizzle, module by module, while still on Supabase (plan 18 Phase 3)
- "Travel for this job" panel on job pages, read from a keyed, signed RideWitUS endpoint (plan 18 §8 answer 3)

## Backlog
- Drop the legacy Gemini embedding columns (`help_articles.embedding`, `union_document_chunks.embedding`, vector(768)) and `match_union_chunks` once CentenarianOS no longer uses `help_articles.embedding` / `match_help_articles`, or at the Neon cutover
- Move the remaining contractor tables and data, then retire them from CentenarianOS (plan 55, Phases 3 to 5)
- Branded login emails once Work.WitUS has its own auth project
- Decide whether City Guides stay (Work.WitUS-only feature; plan 18 lists their tables as cut with Travel, but CentenarianOS does not use them)

## Blocked on
- Links to the seven-course "Work.WitUS guides" series on Learn.WitUS (task 25): hidden until the courses are public, because the series and course pages answer 404 (checked 2026-12-10). `/academy` goes to the Learn.WitUS home until then; `npm run check:learn-guides` says when to set `LEARN_WITUS_GUIDES_PUBLIC` (plan 19 item 2; witus-learn task 379)
- The table move itself (plan 55 Phase 3); until it lands, Work.WitUS and CentenarianOS share one database and its safety rules
- Run migration 197 for job-document visibility (task 16)
- Login email templates and SMTP held until the database question is settled (task 18)
