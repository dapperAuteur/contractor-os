import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { checkCoachingApplication } from '@/lib/coaching/application';

function getServiceClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

export async function POST(req: NextRequest) {
  try {
    // Name, email (the WitUS Inbox's email rule), priorities and length caps: lib/coaching/application.ts.
    const checked = checkCoachingApplication(await req.json());
    if (!checked.ok) {
      return NextResponse.json({ error: checked.error }, { status: 400 });
    }
    const application = checked.application;

    const supabase = getServiceClient();

    // Rate limit: 1 application per email per 24 hours
    const yesterday = new Date(Date.now() - 86_400_000).toISOString();
    const { count } = await supabase
      .from('coaching_applications')
      .select('id', { count: 'exact', head: true })
      .eq('email', application.email)
      .gte('created_at', yesterday);

    if ((count ?? 0) > 0) {
      return NextResponse.json(
        { error: 'You have already submitted an application recently. Please try again later.' },
        { status: 429 }
      );
    }

    const { error } = await supabase.from('coaching_applications').insert(application);

    if (error) throw error;

    return NextResponse.json({ success: true });
  } catch (err) {
    // The error code only: a Supabase constraint error's `details` can quote the failing row,
    // email included.
    console.error('Coaching application error:', { code: (err as { code?: unknown } | null)?.code ?? null });
    return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 });
  }
}
