import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const email = (user.email || '').trim().toLowerCase();
    const filter = email
      ? 'recipient_user_id.eq.' + user.id + ',recipient_email.ilike.' + email
      : 'recipient_user_id.eq.' + user.id;

    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .or(filter)
      .order('created_at', { ascending: false })
      .limit(40);

    if (error) {
      return NextResponse.json({
        notifications: [],
        unreadCount: 0,
        warning: error.message,
      });
    }

    const notifications = data || [];
    const unreadCount = notifications.filter((n: any) => !n.is_read).length;

    return NextResponse.json({ notifications, unreadCount });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load notifications.' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const email = (user.email || '').trim().toLowerCase();
    const filter = email
      ? 'recipient_user_id.eq.' + user.id + ',recipient_email.ilike.' + email
      : 'recipient_user_id.eq.' + user.id;

    if (body.markAll) {
      await supabase
        .from('notifications')
        .update({ is_read: true })
        .or(filter)
        .eq('is_read', false);
    } else if (body.id) {
      await supabase
        .from('notifications')
        .update({ is_read: true })
        .eq('id', String(body.id));
    }

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to update notification.' },
      { status: 500 }
    );
  }
}
