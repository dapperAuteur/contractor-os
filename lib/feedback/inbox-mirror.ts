import { deliverToInbox } from '../inbox-deliver.ts'

/**
 * Mirror an in-app feedback submission into the WitUS Inbox so BAM triages
 * every product's help/feedback/bug from one place (inbox.witus.online →
 * Triage agent). Supabase `user_feedback` stays the system of record; this is
 * a non-blocking side-channel. Never throws — a down/unconfigured Inbox must
 * not break the user's submission. Call via `after()`.
 */

// user_feedback.category → Inbox form_type (aligns with the Triage agent's
// taxonomy: bug_report / feature_request / support_question).
const FORM_TYPE_BY_CATEGORY: Record<string, string> = {
  bug: 'work-bug-report',
  feature: 'work-feature-request',
  general: 'work-feedback',
}

interface MirrorArgs {
  /** user_feedback.category: 'bug' | 'feature' | 'general' */
  category: string
  /** Initial message, or the reply body for kind:'reply'. */
  message: string
  /** user_feedback row id (the feedback "thread"). */
  feedbackId: string
  kind?: 'new' | 'reply'
  submitterEmail?: string | null
}

export async function mirrorFeedbackToInbox(args: MirrorArgs): Promise<void> {
  const formType = FORM_TYPE_BY_CATEGORY[args.category] ?? 'work-feedback'

  // deliverToInbox skips quietly when the Inbox is unconfigured, shapes the submission to the
  // Inbox's rules (an auth email the Inbox would refuse is left out, so the mirror still
  // arrives; feedback_id links it back to the user) and logs a refusal or a failed send with
  // form_type and HTTP status only.
  await deliverToInbox(
    {
      form_type: formType,
      priority: args.category === 'bug' ? 'high' : 'normal',
      ...(args.submitterEmail ? { submitter_email: args.submitterEmail } : {}),
      payload: {
        kind: args.kind ?? 'new',
        category: args.category,
        message: args.message,
        feedback_id: args.feedbackId,
        app: 'work-witus',
        url: `https://work.witus.online/admin/feedback`,
      },
    },
    { tag: 'inbox-mirror' },
  )
}
