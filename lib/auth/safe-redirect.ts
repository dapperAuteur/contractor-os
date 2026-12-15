// File: lib/auth/safe-redirect.ts
// The only redirect targets this app hands back to a browser from a request value: a path on this
// same site, or nothing.
//
// WHY `startsWith('/')` IS NOT ENOUGH. `//evil.com/x` starts with a slash and is a protocol-relative
// URL: the browser keeps the scheme and goes to evil.com. Browsers also read a backslash as a slash
// in http(s) URLs (`/\evil.com`), and drop tabs and newlines (`/\t/evil.com`). So the value is
// resolved the way a browser resolves it, against a placeholder origin, and kept only if it is still
// on that origin. What comes back is the resolved path, so the string the browser navigates to is the
// one that was checked. (plans/bugs/01-authorization-gaps-2026-10-05.md, "Demo login".)
//
// WHY THE RESOLVED PATH IS CHECKED AGAIN. Resolving removes dot segments: `/.//evil.com`,
// `/..//evil.com` and `/%2e//evil.com` all resolve on the placeholder origin to the path
// `//evil.com`. That path is the string handed back, and a browser reads it as protocol-relative and
// leaves for evil.com. So a resolved path that starts with two slashes is refused too.
//
// Pure: no Next imports, so the node test runner can load it.

const PLACEHOLDER_ORIGIN = 'https://same-origin.invalid';

/** A same-site path (`/dashboard/x?y=1#z`) or null when the value could leave the site. */
export function safeRedirectPath(value: unknown): string | null {
  if (typeof value !== 'string' || !value.startsWith('/')) return null;
  let url: URL;
  try {
    url = new URL(value, PLACEHOLDER_ORIGIN);
  } catch {
    return null;
  }
  if (url.origin !== PLACEHOLDER_ORIGIN) return null;
  // `/.//evil.com` resolves to the path `//evil.com`, which would leave the site once handed back.
  if (url.pathname.startsWith('//')) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}
