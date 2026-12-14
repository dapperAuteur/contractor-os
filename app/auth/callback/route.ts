// app/auth/callback/route.ts
// Handles Supabase auth redirects (magic links, invite links, password resets).
// Exchanges the PKCE code for a session, then redirects to the intended destination.

import { NextRequest, NextResponse } from 'next/server';
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { safeRedirectPath } from '@/lib/auth/safe-redirect';

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get('code');
  // Default to /dashboard (middleware rewrites to the right subdomain path). Same-site paths only:
  // `next=//evil.com` or `next=https://evil.com` would otherwise send a just-signed-in user away.
  const next = safeRedirectPath(searchParams.get('next')) ?? '/dashboard';

  const type = searchParams.get('type');

  if (code) {
    const cookieStore = await cookies();
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          async get(name: string) {
            return cookieStore.get(name)?.value;
          },
          async set(name: string, value: string, options: CookieOptions) {
            cookieStore.set({ name, value, ...options });
          },
          async remove(name: string, options: CookieOptions) {
            cookieStore.set({ name, value: '', ...options });
          },
        },
      },
    );

    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      // Password reset flow — always send to the reset-password page
      if (type === 'recovery') {
        return NextResponse.redirect(new URL('/reset-password', request.url));
      }
      return NextResponse.redirect(new URL(next, request.url));
    }
  }

  // If code exchange fails or no code, redirect to login
  return NextResponse.redirect(new URL('/login?error=auth_callback_failed', request.url));
}
