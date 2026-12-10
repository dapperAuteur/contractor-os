# Work.WitUS to the WitUS Inbox: what we send and what the Inbox accepts

**Status:** current as of 2026-12-09. When the Inbox's ingest schema or a sender here changes, change
this file in the same branch as the code.

Work.WitUS forwards a copy of in-app feedback to the WitUS Inbox so BAM triages every app from one
queue. The copy needs all three of `INBOX_INGEST_URL`, `INBOX_SOURCE_SLUG` (`work-witus`) and
`INBOX_INGEST_SECRET` (`.env.example`); with any of them missing, nothing is sent and nothing is
logged. The `user_feedback` table is always the record; the Inbox copy is a side channel.

## What the Inbox accepts

From the Inbox's ingest schema (witus-inbox `app/api/ingest/route.ts`, read on `origin/main` `9cd4df2`,
2026-12-09):

| Field | Rule |
| --- | --- |
| `form_type` | text, 1 to 120 characters |
| `submitter_email` | optional; when present, zod 4 `z.string().email().max(255)` |
| `submitter_name` | optional; when present, 1 to 255 characters (an empty string is refused) |
| `priority` | `normal` or `high` |
| `payload` | an object (not checked inside) |

One bad field and the Inbox answers 400 to the whole submission, so the copy is lost.

## How this app keeps to it

- **One door.** Every send goes through `deliverToInbox` (`lib/inbox-deliver.ts`). A test fails if
  any other file imports or calls `sendToInbox` (`lib/inbox-sender.ts`, the signer).
- **Shaping.** `toInboxContract` (`lib/inbox-contract.ts`) runs before every send: it trims, leaves
  out a blank name or an email the Inbox would refuse (the submission still arrives without it), caps
  `form_type` at 120 and a name at 255, and drops an unknown `priority`.
- **The email rule.** `isInboxEmail` is the Inbox's own rule, built from this repo's zod. A pin test
  checks that this repo's zod email pattern is the same as the Inbox's (zod 4.2.1 here, 4.3.6 there,
  same pattern on 2026-12-09) and that `isInboxEmail` agrees with `z.string().email().max(255)` on
  tricky addresses (`a@b.c`, `first&last@example.com`, a trailing newline, 255 and 256 characters).
- **Logging.** A refusal is logged as `[inbox-mirror] Inbox refused the submission` with `form_type`
  and `http_status`; a send that throws before the Inbox answers is logged as `[inbox-mirror] Inbox
  send failed with no response` with `form_type` and `http_status: null`. Nothing else: never the
  email, a name, the payload, the source slug, the Inbox's response body, the thrown error or its
  class, an IP address or a user agent.

## Senders

| Sender | form_type | Email sent |
| --- | --- | --- |
| `mirrorFeedbackToInbox` (`lib/feedback/inbox-mirror.ts`), from `POST /api/feedback` and a user's reply at `POST /api/feedback/[id]/replies` (admin replies are not mirrored) | `work-bug-report` (priority `high`), `work-feature-request`, `work-feedback` | the Supabase auth email, left out by the shaping if the Inbox would refuse it (`feedback_id` in the payload links the copy back to the user) |

The coaching application endpoint (`POST /api/coaching`) is not an Inbox sender (it saves to
`coaching_applications`), but it checks the address with the same `isInboxEmail` rule
(`checkCoachingApplication`, `lib/coaching/application.ts`), so it no longer accepts addresses no mail
reaches, such as `a@b.c`. A refused address gets a 400 with "Invalid email address."

**Tests:** `npm run test:inbox` (`tests/inbox-contract.test.ts`, `tests/coaching-application.test.ts`).

Background: witus `plans/46-inbox-sender-check-2026-12-09.md` and this repo's
`plans/19-open-issues-2026-12-09.md` item 1 (both gitignored). Ported from CentenarianOS branch
`fix/inbox-contract-2026-12-09` (CentOS task 108).
