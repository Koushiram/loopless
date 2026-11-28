import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { formatCurrency } from '@/lib/finance/simplify-debts';
import { notifyGroupMembers } from '@/lib/notifications';

function simplifyMemberDebts(netByMember: Record<string, number>) {
  const debtors = Object.entries(netByMember)
    .filter(([, net]) => net < 0)
    .map(([memberId, net]) => ({ memberId, remaining: -net }))
    .sort((a, b) => b.remaining - a.remaining);

  const creditors = Object.entries(netByMember)
    .filter(([, net]) => net > 0)
    .map(([memberId, net]) => ({ memberId, remaining: net }))
    .sort((a, b) => b.remaining - a.remaining);

  const transfers: {
    fromMemberId: string;
    toMemberId: string;
    amountCents: number;
  }[] = [];

  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const amountCents = Math.min(debtors[i].remaining, creditors[j].remaining);
    if (amountCents > 0) {
      transfers.push({
        fromMemberId: debtors[i].memberId,
        toMemberId: creditors[j].memberId,
        amountCents,
      });
    }
    debtors[i].remaining -= amountCents;
    creditors[j].remaining -= amountCents;
    if (debtors[i].remaining === 0) i += 1;
    if (creditors[j].remaining === 0) j += 1;
  }

  return transfers;
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const groupId = String(searchParams.get('groupId') || '').trim();

    if (!groupId) {
      return NextResponse.json({ error: 'groupId is required.' }, { status: 400 });
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const [
      { data: group },
      { data: members },
      { data: expenses },
      { data: reminders },
    ] = await Promise.all([
      supabase
        .from('groups')
        .select('id, name, currency')
        .eq('id', groupId)
        .single(),
      supabase
        .from('group_members')
        .select('id, user_id, invited_email, display_name, status')
        .eq('group_id', groupId)
        .neq('status', 'REMOVED'),
      supabase
        .from('expenses')
        .select('id, is_deleted, expense_entries ( member_id, paid_cents, owed_cents )')
        .eq('group_id', groupId)
        .eq('is_deleted', false),
      supabase
        .from('payment_reminders')
        .select('*')
        .eq('group_id', groupId)
        .order('created_at', { ascending: false })
        .limit(30),
    ]);

    if (!group) {
      return NextResponse.json({ error: 'Group not found.' }, { status: 404 });
    }

    const netByMember: Record<string, number> = {};
    (members || []).forEach((m: any) => {
      netByMember[m.id] = 0;
    });

    (expenses || []).forEach((exp: any) => {
      (exp.expense_entries || []).forEach((ent: any) => {
        if (netByMember[ent.member_id] !== undefined) {
          netByMember[ent.member_id] +=
            Math.round(Number(ent.paid_cents || 0)) -
            Math.round(Number(ent.owed_cents || 0));
        }
      });
    });

    const simplified = simplifyMemberDebts(netByMember);

    return NextResponse.json({
      currency: group.currency || 'INR',
      debts: simplified,
      reminders: reminders || [],
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load settlements & reminders.' },
      { status: 500 }
    );
  }
}

async function dispatchSingleMemberReminder(
  supabase: any,
  params: {
    recipientUserId: string | null;
    recipientEmail: string;
    senderName: string;
    groupId: string;
    groupName: string;
    title: string;
    message: string;
  }
) {
  const email = params.recipientEmail.trim().toLowerCase();
  if (!email) return;

  await supabase.from('notifications').insert({
    recipient_user_id: params.recipientUserId || null,
    recipient_email: email,
    actor_name: params.senderName,
    group_id: params.groupId,
    group_name: params.groupName,
    event_type: 'SETTLEMENT_RECORDED',
    title: params.title,
    message: params.message,
    is_read: false,
  });

  const resendKey = process.env.RESEND_API_KEY?.trim();
  const fromEmail =
    process.env.RESEND_FROM_EMAIL?.trim() || 'LoopLess <onboarding@resend.dev>';

  if (resendKey && !resendKey.includes('PASTE_')) {
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + resendKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [email],
        subject: '[LoopLess Reminder • ' + params.groupName + '] ' + params.title,
        html:
          '<div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:20px;border:1px solid #e2e8f0;border-radius:12px;">' +
          '<p style="font-size:12px;color:#059669;font-weight:700;margin:0 0 6px;">PAYMENT REMINDER • ' +
          params.groupName.toUpperCase() +
          '</p>' +
          '<h2 style="font-size:18px;color:#0f172a;margin:0 0 10px;">' +
          params.title +
          '</h2>' +
          '<p style="font-size:14px;color:#334155;line-height:1.5;margin:0 0 16px;">' +
          params.message +
          '</p>' +
          '<p style="font-size:12px;color:#64748b;margin:0;">Sent via LoopLess by ' +
          params.senderName +
          '</p>' +
          '</div>',
      }),
    }).catch(() => {});
  }
}

export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const action = String(body.action || '');
    const groupId = String(body.groupId || '').trim();

    if (!groupId) {
      return NextResponse.json({ error: 'groupId is required.' }, { status: 400 });
    }

    const [{ data: group }, { data: members }] = await Promise.all([
      supabase
        .from('groups')
        .select('id, name, currency')
        .eq('id', groupId)
        .single(),
      supabase
        .from('group_members')
        .select('id, user_id, invited_email, display_name')
        .eq('group_id', groupId)
        .neq('status', 'REMOVED'),
    ]);

    if (!group) {
      return NextResponse.json({ error: 'Group not found.' }, { status: 404 });
    }

    const currency = group.currency || 'INR';
    const memberMap: Record<string, any> = {};
    (members || []).forEach((m: any) => {
      memberMap[m.id] = m;
    });

    const actorMember = (members || []).find(
      (m: any) =>
        m.user_id === user.id ||
        (Boolean(user.email) &&
          String(m.invited_email || '').toLowerCase() ===
            user.email!.toLowerCase())
    );
    const actorName =
      actorMember?.display_name ||
      (user.user_metadata?.full_name as string) ||
      (user.email ? user.email.split('@')[0] : 'Member');

    // ACTION 1: PARTIAL OR FULL SETTLEMENT
    if (action === 'PARTIAL_SETTLE') {
      const fromMemberId = String(body.fromMemberId || '');
      const toMemberId = String(body.toMemberId || '');
      const amountCents = Math.round(Number(body.amountCents || 0));
      const fullBalanceCents = Math.round(Number(body.fullBalanceCents || 0));
      const note = String(body.note || '').trim();

      const fromMember = memberMap[fromMemberId];
      const toMember = memberMap[toMemberId];

      if (!fromMember || !toMember || amountCents <= 0) {
        return NextResponse.json(
          { error: 'Valid payer, receiver, and positive amount are required.' },
          { status: 400 }
        );
      }

      const isPartial = fullBalanceCents > 0 && amountCents < fullBalanceCents;
      const baseTitle = isPartial
        ? 'Partial Settlement: ' + fromMember.display_name + ' → ' + toMember.display_name
        : 'Settlement: ' + fromMember.display_name + ' → ' + toMember.display_name;
      const fullTitle = (note ? baseTitle + ' (' + note + ')' : baseTitle).slice(0, 100);

      const { data: exp, error: expErr } = await supabase
        .from('expenses')
        .insert({
          group_id: groupId,
          title: fullTitle,
          total_cents: amountCents,
          split_type: 'SETTLEMENT',
          created_by: user.id,
        })
        .select('id')
        .single();

      if (expErr || !exp) {
        return NextResponse.json(
          { error: expErr?.message || 'Could not record settlement.' },
          { status: 400 }
        );
      }

      const { error: entErr } = await supabase.from('expense_entries').insert([
        {
          expense_id: exp.id,
          member_id: fromMemberId,
          paid_cents: amountCents,
          owed_cents: 0,
          ratio_value: 1,
        },
        {
          expense_id: exp.id,
          member_id: toMemberId,
          paid_cents: 0,
          owed_cents: amountCents,
          ratio_value: 1,
        },
      ]);

      if (entErr) {
        return NextResponse.json({ error: entErr.message }, { status: 400 });
      }

      // Auto-complete any scheduled reminder if the full balance was cleared
      if (!isPartial) {
        await supabase
          .from('payment_reminders')
          .update({ status: 'COMPLETED' })
          .eq('group_id', groupId)
          .eq('from_member_id', fromMemberId)
          .eq('to_member_id', toMemberId)
          .in('status', ['SCHEDULED', 'SENT']);
      }

      const remainingCents = Math.max(0, fullBalanceCents - amountCents);
      await notifyGroupMembers({
        groupId,
        groupName: group.name,
        actorUserId: user.id,
        actorEmail: user.email,
        actorName,
        eventType: 'SETTLEMENT_RECORDED',
        title: isPartial ? 'Partial Settlement Recorded' : 'Balance Settled',
        message:
          fromMember.display_name +
          ' paid ' +
          formatCurrency(amountCents, currency) +
          ' to ' +
          toMember.display_name +
          (isPartial
            ? ' (' + formatCurrency(remainingCents, currency) + ' remaining).'
            : ' (fully settled).'),
      });

      revalidatePath('/dashboard');
      revalidatePath('/dashboard/friends');
      revalidatePath('/dashboard/activity');
      revalidatePath('/dashboard/groups/' + groupId);

      return NextResponse.json({ ok: true, remainingCents });
    }

    // ACTION 2: SCHEDULE PAYMENT REMINDER
    if (action === 'CREATE_REMINDER') {
      const fromMemberId = String(body.fromMemberId || '');
      const toMemberId = String(body.toMemberId || '');
      const amountCents = Math.round(Number(body.amountCents || 0));
      const dueDate = body.dueDate ? String(body.dueDate) : null;
      const note = String(body.note || '').trim();
      const sendNow = Boolean(body.sendNow);

      const debtor = memberMap[fromMemberId];
      const creditor = memberMap[toMemberId];

      if (!debtor || !creditor || amountCents <= 0) {
        return NextResponse.json(
          { error: 'Valid debtor, creditor, and positive amount are required.' },
          { status: 400 }
        );
      }

      const todayStr = new Date().toISOString().slice(0, 10);
      const isDueTodayOrNow = sendNow || (Boolean(dueDate) && dueDate! <= todayStr);
      const initialStatus = isDueTodayOrNow ? 'SENT' : 'SCHEDULED';

      const { data: created, error: remErr } = await supabase
        .from('payment_reminders')
        .insert({
          group_id: groupId,
          from_member_id: fromMemberId,
          to_member_id: toMemberId,
          recipient_email: debtor.invited_email,
          recipient_name: debtor.display_name,
          sender_name: creditor.display_name,
          amount_cents: amountCents,
          currency,
          due_date: dueDate || null,
          note: note || null,
          status: initialStatus,
          created_by: user.id,
        })
        .select('*')
        .single();

      if (remErr) {
        return NextResponse.json({ error: remErr.message }, { status: 400 });
      }

      if (isDueTodayOrNow) {
        const formattedAmt = formatCurrency(amountCents, currency);
        await dispatchSingleMemberReminder(supabase, {
          recipientUserId: debtor.user_id || null,
          recipientEmail: debtor.invited_email,
          senderName: creditor.display_name,
          groupId,
          groupName: group.name,
          title: 'Payment Reminder: ' + formattedAmt + ' due to ' + creditor.display_name,
          message:
            creditor.display_name +
            ' sent a payment reminder for ' +
            formattedAmt +
            (dueDate ? ' (due ' + dueDate + ')' : '') +
            (note ? ' — "' + note + '"' : '.'),
        });
      }

      return NextResponse.json({ ok: true, reminder: created });
    }

    return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to process request.' },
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
    const reminderId = String(body.reminderId || '').trim();
    const op = String(body.op || '').trim();

    if (!reminderId || !op) {
      return NextResponse.json(
        { error: 'reminderId and op are required.' },
        { status: 400 }
      );
    }

    const { data: rem } = await supabase
      .from('payment_reminders')
      .select('*, groups ( name )')
      .eq('id', reminderId)
      .single();

    if (!rem) {
      return NextResponse.json({ error: 'Reminder not found.' }, { status: 404 });
    }

    if (op === 'SEND_NOW') {
      const { data: debtorMember } = await supabase
        .from('group_members')
        .select('user_id')
        .eq('id', rem.from_member_id)
        .maybeSingle();

      const grpObj = Array.isArray(rem.groups) ? rem.groups[0] : rem.groups;
      const groupName = grpObj?.name || 'Group';
      const formattedAmt = formatCurrency(Number(rem.amount_cents || 0), rem.currency);

      await dispatchSingleMemberReminder(supabase, {
        recipientUserId: debtorMember?.user_id || null,
        recipientEmail: rem.recipient_email,
        senderName: rem.sender_name,
        groupId: rem.group_id,
        groupName,
        title: 'Payment Reminder: ' + formattedAmt + ' due to ' + rem.sender_name,
        message:
          rem.sender_name +
          ' nudged you to settle ' +
          formattedAmt +
          (rem.due_date ? ' (due ' + rem.due_date + ')' : '') +
          (rem.note ? ' — "' + rem.note + '"' : '.'),
      });

      await supabase
        .from('payment_reminders')
        .update({ status: 'SENT' })
        .eq('id', reminderId);

      return NextResponse.json({ ok: true });
    }

    if (op === 'COMPLETE' || op === 'CANCEL') {
      await supabase
        .from('payment_reminders')
        .update({ status: op === 'COMPLETE' ? 'COMPLETED' : 'CANCELLED' })
        .eq('id', reminderId);

      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: 'Unknown operation.' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to update reminder.' },
      { status: 500 }
    );
  }
}
