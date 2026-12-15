// File: lib/auth/witus-claims.ts
// What the "Sign in with WitUS" callback (app/api/auth/witus/callback/route.ts) requires of the
// identity provider's claims before it signs anyone in.
//
// THE CALLBACK SIGNS IN BY EMAIL. It finds or creates the Supabase user whose email matches the
// IdP's `email` claim and mints a session for that user. So the email has to be one the person has
// proved they own: an unverified address would sign the caller into whatever account already holds
// it here (bug 01, 2026-10-05: "links accounts by the IdP email without checking email_verified").
// OpenID Connect Core 1.0 section 5.1 defines `email_verified` as a boolean; only `true` counts.
//
// The WitUS IdP (better-auth's oidcProvider) sends `email_verified` from the user's emailVerified
// flag whenever the `email` scope is granted, and this app asks for it ('openid email profile').
// Its sign-in is a magic link, which verifies the address, so verified accounts keep signing in.
//
// Pure, no imports: loaded by the route and by the node test runner.

/** The `?error=` code the callback sends to /login when the email is not verified. */
export const WITUS_EMAIL_UNVERIFIED_ERROR = 'witus_email_unverified';

/** What /login says for that code. */
export const WITUS_EMAIL_UNVERIFIED_MESSAGE =
  'We could not sign you in with WitUS because your WitUS account has not confirmed its email ' +
  'address. Use your email and password below.';

/** May the callback sign this person in by their `email` claim? Only when the IdP verified it. */
export function witusEmailVerified(claims: { email_verified?: unknown } | null | undefined): boolean {
  return claims?.email_verified === true;
}
