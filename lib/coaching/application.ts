// lib/coaching/application.ts
// The checks for a coaching application (POST /api/coaching). Pure, so tests/coaching-application.test.ts
// can run them without Next.js or Supabase.
//
// The email check is the WitUS Inbox's own rule (isInboxEmail, lib/inbox-contract.ts), which the
// ecosystem adopted on 2026-12-09 in place of the loose /^[^\s@]+@[^\s@]+\.[^\s@]+$/ pattern. The loose
// pattern accepted addresses no mail reaches, such as a@b.c (plan 19 item 5). The route's messages
// and the 200/254/5000-character caps are unchanged.

import { isInboxEmail } from '../inbox-contract.ts';

export const COACHING_NAME_MAX = 200;
export const COACHING_EMAIL_MAX = 254;
export const COACHING_MESSAGE_MAX = 5000;

export const COACHING_MESSAGES = {
  required: 'Name and email are required.',
  tooLong: 'Input too long.',
  invalidEmail: 'Invalid email address.',
  noPriorities: 'Please select at least one priority.',
  messageTooLong: `Message too long (max ${COACHING_MESSAGE_MAX} characters).`,
} as const;

export interface CoachingApplication {
  name: string;
  /** Trimmed and lowercased; the form the table stores and the rate limit compares. */
  email: string;
  role: string | null;
  priorities: unknown[];
  message: string | null;
}

export type CoachingCheck = { ok: true; application: CoachingApplication } | { ok: false; error: string };

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/** Check a request body. A non-text name or email counts as missing (a 400, not a 500). */
export function checkCoachingApplication(body: unknown): CoachingCheck {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const name = text(b.name);
  const email = text(b.email);

  if (!name || !email) return { ok: false, error: COACHING_MESSAGES.required };
  if (name.length > COACHING_NAME_MAX || email.length > COACHING_EMAIL_MAX) {
    return { ok: false, error: COACHING_MESSAGES.tooLong };
  }
  if (!isInboxEmail(email)) return { ok: false, error: COACHING_MESSAGES.invalidEmail };

  if (!Array.isArray(b.priorities) || b.priorities.length === 0) {
    return { ok: false, error: COACHING_MESSAGES.noPriorities };
  }

  const message = text(b.message);
  if (message.length > COACHING_MESSAGE_MAX) return { ok: false, error: COACHING_MESSAGES.messageTooLong };

  return {
    ok: true,
    application: {
      name,
      email: email.toLowerCase(),
      role: text(b.role) || null,
      priorities: b.priorities,
      message: message || null,
    },
  };
}
