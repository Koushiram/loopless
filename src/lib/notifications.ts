import { createClient as createServerClient } from '@/lib/supabase/server';
import { createClient as createAdminClient } from '@supabase/supabase-js';

export type GroupEventType =
  | 'GROUP_DELETED'
  | 'EXPENSE_ADDED'
  | 'EXPENSE_UPDATED'
  | 'EXPENSE_DELETED'
  | 'SETTLEMENT_RECORDED'
  | 'MEMBER_UPDATED'
  | 'GROUP_UPDATED';

export interface NotifyGroupParams {
  groupId: string;
  groupName?: string;
  actorUserId?: string | null;
  actorEmail?: string | null;
  actorName?: string | null;
  eventType: GroupEventType;
  title: string;
  message: string;
  excludeActor?: boolean;
}

export async function notifyGroupMembers(params: NotifyGroupParams) {
  try {
    const serverSupabase = await createServerClient();
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();

    const db =
      serviceKey && supabaseUrl
        ? createAdminClient(supabaseUrl, serviceKey)
        : serverSupabase;

    let resolvedActorName = (params.actorName || '').trim();
    let resolvedActorEmail = (params.actorEmail || '').trim().toLowerCase();
    let resolvedActorId = params.actorUserId || null;

    if (!resolvedActorId || !resolvedActorEmail || !resolvedActorName) {
      const {
        data: { user },
      } = await serverSupabase.auth.getUser();

      if (user) {
        resolvedActorId = resolvedActorId || user.id;
        resolvedActorEmail =
          resolvedActorEmail || (user.email || '').trim().toLowerCase();
        resolvedActorName =
          resolvedActorName ||
          (user.user_metadata?.full_name as string) ||
          (user.email ? user.email.split('@')[0] : 'A group member');
      }
    }

    if (!resolvedActorName) {
      resolvedActorName = 'A group member';
    }

    let resolvedGroupName = (params.groupName || '').trim();
    if (!resolvedGroupName) {
      const { data: grp } = await db
        .from('groups')
        .select('name')
        .eq('id', params.groupId)
        .maybeSingle();
      resolvedGroupName = grp?.name || 'Group';
    }

    const { data: members, error: memErr } = await db
      .from('group_members')
      .select('id, user_id, invited_email, display_name, status')
      .eq('group_id', params.groupId)
      .neq('status', 'REMOVED');

    if (memErr || !members || members.length === 0) {
      return;
    }

    const shouldExcludeActor = params.excludeActor !== false;
    const seenEmails = new Set<string>();

    const recipients = members.filter((m: any) => {
      const email = String(m.invited_email || '').trim().toLowerCase();
      if (!email || seenEmails.has(email)) return false;

      if (shouldExcludeActor) {
        if (resolvedActorId && m.user_id === resolvedActorId) return false;
        if (resolvedActorEmail && email === resolvedActorEmail) return false;
      }

      seenEmails.add(email);
      return true;
    });

    if (recipients.length === 0) {
      return;
    }

    const rows = recipients.map((m: any) => ({
      recipient_user_id: m.user_id || null,
      recipient_email: String(m.invited_email || '').trim().toLowerCase(),
      actor_name: resolvedActorName,
      group_id: params.eventType === 'GROUP_DELETED' ? null : params.groupId,
      group_name: resolvedGroupName,
      event_type: params.eventType,
      title: params.title,
      message: params.message,
      is_read: false,
    }));

    const { error: insertErr } = await db.from('notifications').insert(rows);
    if (insertErr) {
      console.warn('[notifications] In-app insert skipped:', insertErr.message);
    }

    // Optional Resend email delivery when RESEND_API_KEY is configured
    const resendKey = process.env.RESEND_API_KEY?.trim();
    const fromEmail =
      process.env.RESEND_FROM_EMAIL?.trim() || 'LoopLess <onboarding@resend.dev>';

    if (resendKey && !resendKey.includes('PASTE_')) {
      await Promise.allSettled(
        rows.map((row) =>
          fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              Authorization: 'Bearer ' + resendKey,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              from: fromEmail,
              to: [row.recipient_email],
              subject: '[LoopLess • ' + resolvedGroupName + '] ' + params.title,
              html:
                '<div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:20px;border:1px solid #e2e8f0;border-radius:12px;">' +
                '<p style="font-size:12px;color:#059669;font-weight:700;margin:0 0 6px;">LOOPLESS GROUP UPDATE • ' +
                resolvedGroupName.toUpperCase() +
                '</p>' +
                '<h2 style="font-size:18px;color:#0f172a;margin:0 0 10px;">' +
                params.title +
                '</h2>' +
                '<p style="font-size:14px;color:#334155;line-height:1.5;margin:0 0 16px;">' +
                params.message +
                '</p>' +
                '<p style="font-size:12px;color:#64748b;margin:0;">Updated by ' +
                resolvedActorName +
                '</p>' +
                '</div>',
            }),
          })
        )
      );
    }
  } catch (err) {
    console.warn('[notifications] Non-blocking notification error:', err);
  }
}
