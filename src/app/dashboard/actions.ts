'use server';

import { notifyGroupMembers } from '@/lib/notifications';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { Resend } from 'resend';
import { createClient } from '@/lib/supabase/server';

const CreateGroupSchema = z.object({
  name: z.string().trim().min(2, 'Group name must be at least 2 characters').max(60),
  currency: z.enum(['INR', 'USD', 'EUR', 'GBP']).default('INR'),
});

const InviteMemberSchema = z.object({
  groupId: z.string().uuid(),
  email: z.string().trim().email('Enter a valid email address'),
  displayName: z.string().trim().min(1, 'Name is required').max(50),
});

const FriendSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  displayName: z.string().trim().min(1, 'Friend name is required').max(50),
  currency: z.enum(['INR', 'USD', 'EUR', 'GBP']).default('INR'),
});

const SaveExpenseSchema = z.object({
  groupId: z.string().uuid(),
  expenseId: z.string().uuid().optional(),
  title: z.string().trim().min(1, 'Description is required').max(100),
  totalCents: z.number().int().positive('Amount must be greater than 0'),
  splitType: z.enum(['EQUAL', 'RATIO', 'EXACT', 'SETTLEMENT']),
  entries: z
    .array(
      z.object({
        memberId: z.string().uuid(),
        paidCents: z.number().int().min(0),
        owedCents: z.number().int().min(0),
        ratioValue: z.number().min(0).default(1),
      })
    )
    .min(1),
});

export async function ensureVerifiedProfile() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !user.email) {
    redirect('/login');
  }

  const fullName =
    (user.user_metadata?.full_name as string | undefined)?.trim() ||
    user.email.split('@')[0];

  await supabase.from('profiles').upsert(
    {
      id: user.id,
      email: user.email,
      full_name: fullName,
    },
    { onConflict: 'id' }
  );

  await supabase
    .from('group_members')
    .update({ user_id: user.id, status: 'ACTIVE' })
    .ilike('invited_email', user.email)
    .is('user_id', null);

  return { supabase, user, fullName };
}

export async function createGroupAction(formData: FormData) {
  const parsed = CreateGroupSchema.safeParse({
    name: formData.get('name'),
    currency: formData.get('currency') || 'INR',
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message || 'Invalid group details' };
  }

  const { supabase, user, fullName } = await ensureVerifiedProfile();

  const { data: group, error: groupError } = await supabase
    .from('groups')
    .insert({
      name: parsed.data.name,
      currency: parsed.data.currency,
      created_by: user.id,
    })
    .select('id')
    .single();

  if (groupError || !group) {
    return { error: groupError?.message || 'Could not create group' };
  }

  const { error: memberError } = await supabase.from('group_members').insert({
    group_id: group.id,
    user_id: user.id,
    invited_email: user.email!,
    display_name: fullName,
    role: 'ADMIN',
    status: 'ACTIVE',
  });

  if (memberError) {
    return { error: memberError.message };
  }

  await supabase.from('activity_logs').insert({
    group_id: group.id,
    actor_id: user.id,
    action: 'CREATED',
    summary: fullName + ' created group "' + parsed.data.name + '"',
  });

  revalidatePath('/dashboard');
  redirect('/dashboard/groups/' + group.id);
}

export async function joinGroupByCodeAction(formData: FormData) {
  const code = String(formData.get('inviteCode') || '').trim();
  if (!code) {
    return { error: 'Enter an invite code.' };
  }

  const { supabase, user, fullName } = await ensureVerifiedProfile();

  const { data: group } = await supabase
    .from('groups')
    .select('id, name, invite_code')
    .eq('invite_code', code)
    .maybeSingle();

  if (!group || group.invite_code.startsWith('dm_')) {
    return { error: 'Invalid or expired group invite code.' };
  }

  const { data: existing } = await supabase
    .from('group_members')
    .select('id')
    .eq('group_id', group.id)
    .ilike('invited_email', user.email!)
    .maybeSingle();

  if (!existing) {
    const { error: joinErr } = await supabase.from('group_members').insert({
      group_id: group.id,
      user_id: user.id,
      invited_email: user.email!,
      display_name: fullName,
      role: 'MEMBER',
      status: 'ACTIVE',
    });
    if (joinErr) return { error: joinErr.message };

    await supabase.from('activity_logs').insert({
      group_id: group.id,
      actor_id: user.id,
      action: 'MEMBER_JOINED',
      summary: fullName + ' joined "' + group.name + '" via invite code',
    });
  }

  revalidatePath('/dashboard');
  redirect('/dashboard/groups/' + group.id);
}

export async function inviteMemberAction(formData: FormData) {
  const parsed = InviteMemberSchema.safeParse({
    groupId: formData.get('groupId'),
    email: formData.get('email'),
    displayName: formData.get('displayName'),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message || 'Invalid invite details' };
  }

  const { supabase, user, fullName } = await ensureVerifiedProfile();
  const normalizedEmail = parsed.data.email.toLowerCase();

  if (normalizedEmail === user.email!.toLowerCase()) {
    return { error: 'You are already in this group.' };
  }

  const { data: existingProfile } = await supabase
    .from('profiles')
    .select('id, full_name')
    .ilike('email', normalizedEmail)
    .maybeSingle();

  const { error: insertError } = await supabase.from('group_members').insert({
    group_id: parsed.data.groupId,
    user_id: existingProfile?.id || null,
    invited_email: normalizedEmail,
    display_name: parsed.data.displayName,
    role: 'MEMBER',
    status: existingProfile ? 'ACTIVE' : 'PENDING',
  });

  if (insertError) {
    if (insertError.code === '23505') {
      return { error: 'This person is already in the group.' };
    }
    return { error: insertError.message };
  }

  const { data: group } = await supabase
    .from('groups')
    .select('name, invite_code')
    .eq('id', parsed.data.groupId)
    .single();

  await supabase.from('activity_logs').insert({
    group_id: parsed.data.groupId,
    actor_id: user.id,
    action: 'MEMBER_INVITED',
    summary:
      fullName +
      ' invited ' +
      parsed.data.displayName +
      ' (' +
      normalizedEmail +
      ')',
  });

  const resendKey = process.env.RESEND_API_KEY;
  if (resendKey && !resendKey.includes('your_resend')) {
    try {
      const resend = new Resend(resendKey);
      const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
      await resend.emails.send({
        from: process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev',
        to: normalizedEmail,
        subject: fullName + ' invited you to "' + (group?.name || 'a group') + '" on LoopLess',
        html:
          '<div style="font-family:sans-serif;max-width:480px;margin:auto">' +
          '<h2>You have been invited to ' + (group?.name || 'LoopLess') + '</h2>' +
          '<p><strong>' + fullName + '</strong> added you to a shared expense group on LoopLess.</p>' +
          '<p>Sign up with <strong>' + normalizedEmail + '</strong> and verify your email to view and split expenses:</p>' +
          '<p><a href="' + siteUrl + '/signup" style="display:inline-block;padding:10px 18px;background:#0f172a;color:#fff;text-decoration:none;border-radius:6px">Open LoopLess</a></p>' +
          '</div>',
      });
    } catch {
    }
  }

  revalidatePath('/dashboard/groups/' + parsed.data.groupId);
  revalidatePath('/dashboard/friends');
  if (parsed.data.groupId) {
    await notifyGroupMembers({
      groupId: parsed.data.groupId,
      eventType: 'MEMBER_UPDATED',
      title: 'Group Members Updated',
      message: 'A new member was added to the group.',
    });
  }
  return { success: true };
}

export async function createOrOpenFriendAction(formData: FormData) {
  const parsed = FriendSchema.safeParse({
    email: formData.get('email'),
    displayName: formData.get('displayName'),
    currency: formData.get('currency') || 'INR',
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message || 'Invalid friend details' };
  }

  const { supabase, user, fullName } = await ensureVerifiedProfile();
  const friendEmail = parsed.data.email.toLowerCase();

  if (friendEmail === user.email!.toLowerCase()) {
    return { error: 'You cannot add yourself as a friend.' };
  }

  // Check if a 1-on-1 direct ledger (dm_*) already exists with this friend
  const { data: myMemberships } = await supabase
    .from('group_members')
    .select('group_id, groups!inner ( id, invite_code )')
    .eq('user_id', user.id);

  const dmGroupIds = (myMemberships || [])
    .map((m: any) => (Array.isArray(m.groups) ? m.groups[0] : m.groups))
    .filter((g: any) => g && typeof g.invite_code === 'string' && g.invite_code.startsWith('dm_'))
    .map((g: any) => g.id);

  if (dmGroupIds.length > 0) {
    const { data: existingDmMember } = await supabase
      .from('group_members')
      .select('group_id')
      .in('group_id', dmGroupIds)
      .ilike('invited_email', friendEmail)
      .maybeSingle();

    if (existingDmMember?.group_id) {
      redirect('/dashboard/friends/' + existingDmMember.group_id);
    }
  }

  const dmCode = 'dm_' + crypto.randomUUID().replace(/-/g, '').slice(0, 16);

  const { data: dmGroup, error: dmErr } = await supabase
    .from('groups')
    .insert({
      name: parsed.data.displayName,
      currency: parsed.data.currency,
      invite_code: dmCode,
      created_by: user.id,
    })
    .select('id')
    .single();

  if (dmErr || !dmGroup) {
    return { error: dmErr?.message || 'Could not create 1-on-1 friend ledger' };
  }

  const { data: friendProfile } = await supabase
    .from('profiles')
    .select('id')
    .ilike('email', friendEmail)
    .maybeSingle();

  const { error: membersErr } = await supabase.from('group_members').insert([
    {
      group_id: dmGroup.id,
      user_id: user.id,
      invited_email: user.email!,
      display_name: fullName,
      role: 'ADMIN',
      status: 'ACTIVE',
    },
    {
      group_id: dmGroup.id,
      user_id: friendProfile?.id || null,
      invited_email: friendEmail,
      display_name: parsed.data.displayName,
      role: 'MEMBER',
      status: friendProfile ? 'ACTIVE' : 'PENDING',
    },
  ]);

  if (membersErr) {
    return { error: membersErr.message };
  }

  await supabase.from('activity_logs').insert({
    group_id: dmGroup.id,
    actor_id: user.id,
    action: 'FRIEND_ADDED',
    summary: fullName + ' started a 1-on-1 ledger with ' + parsed.data.displayName,
  });

  revalidatePath('/dashboard/friends');
  redirect('/dashboard/friends/' + dmGroup.id);
}

export async function saveExpenseAction(input: z.infer<typeof SaveExpenseSchema>) {
  const _notifySaveMeta = {
    groupId: String(input?.groupId || ''),
    title: String(input?.title || 'Expense'),
    totalCents: Number(input?.totalCents || 0),
    splitType: String(input?.splitType || 'EQUAL'),
    isEdit: Boolean(input?.expenseId),
  };
  const parsed = SaveExpenseSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message || 'Invalid expense data' };
  }

  const { groupId, expenseId, title, totalCents, splitType, entries } = parsed.data;
  const totalPaid = entries.reduce((s, e) => s + e.paidCents, 0);
  const totalOwed = entries.reduce((s, e) => s + e.owedCents, 0);

  if (totalPaid !== totalCents || totalOwed !== totalCents) {
    return {
      error:
        'Split mismatch: Paid (' +
        (totalPaid / 100).toFixed(2) +
        ') and Owed (' +
        (totalOwed / 100).toFixed(2) +
        ') must equal Total (' +
        (totalCents / 100).toFixed(2) +
        ').',
    };
  }

  const { supabase, user, fullName } = await ensureVerifiedProfile();

  let targetExpenseId = expenseId;

  if (expenseId) {
    const { error: updateErr } = await supabase
      .from('expenses')
      .update({
        title,
        total_cents: totalCents,
        split_type: splitType,
        updated_at: new Date().toISOString(),
      })
      .eq('id', expenseId)
      .eq('group_id', groupId);

    if (updateErr) return { error: updateErr.message };

    await supabase.from('expense_entries').delete().eq('expense_id', expenseId);
  } else {
    const { data: created, error: insertErr } = await supabase
      .from('expenses')
      .insert({
        group_id: groupId,
        title,
        total_cents: totalCents,
        split_type: splitType,
        created_by: user.id,
      })
      .select('id')
      .single();

    if (insertErr || !created) {
      return { error: insertErr?.message || 'Could not save expense' };
    }
    targetExpenseId = created.id;
  }

  const activeEntries = entries
    .filter((e) => e.paidCents > 0 || e.owedCents > 0)
    .map((e) => ({
      expense_id: targetExpenseId!,
      member_id: e.memberId,
      paid_cents: e.paidCents,
      owed_cents: e.owedCents,
      ratio_value: e.ratioValue,
    }));

  const { error: entriesErr } = await supabase
    .from('expense_entries')
    .insert(activeEntries);

  if (entriesErr) return { error: entriesErr.message };

  await supabase.from('activity_logs').insert({
    group_id: groupId,
    actor_id: user.id,
    action: splitType === 'SETTLEMENT' ? 'SETTLED' : expenseId ? 'UPDATED' : 'CREATED',
    summary:
      splitType === 'SETTLEMENT'
        ? fullName + ' recorded settlement "' + title + '"'
        : fullName + (expenseId ? ' updated "' : ' added "') + title + '"',
  });

  revalidatePath('/dashboard/groups/' + groupId);
  revalidatePath('/dashboard/friends/' + groupId);
  revalidatePath('/dashboard/friends');
  revalidatePath('/dashboard/activity');
  if (_notifySaveMeta.groupId) {
    const formattedAmt = (_notifySaveMeta.totalCents / 100).toFixed(2);
    const isSettlement = _notifySaveMeta.splitType === 'SETTLEMENT';
    await notifyGroupMembers({
      groupId: _notifySaveMeta.groupId,
      eventType: isSettlement
        ? 'SETTLEMENT_RECORDED'
        : _notifySaveMeta.isEdit
        ? 'EXPENSE_UPDATED'
        : 'EXPENSE_ADDED',
      title: isSettlement
        ? 'Settlement Recorded'
        : _notifySaveMeta.isEdit
        ? 'Expense Updated: ' + _notifySaveMeta.title
        : 'New Expense Added: ' + _notifySaveMeta.title,
      message: isSettlement
        ? 'Recorded a settlement of ' + formattedAmt + ' (' + _notifySaveMeta.title + ').'
        : (_notifySaveMeta.isEdit ? 'Updated "' : 'Added "') +
          _notifySaveMeta.title +
          '" for ' +
          formattedAmt +
          '.',
    });
  }
  return { success: true };
}

export async function toggleDeleteExpenseAction(
  groupId: string,
  expenseId: string,
  title: string,
  shouldDelete: boolean
) {
  const { supabase, user, fullName } = await ensureVerifiedProfile();

  const { error } = await supabase
    .from('expenses')
    .update({ is_deleted: shouldDelete, updated_at: new Date().toISOString() })
    .eq('id', expenseId)
    .eq('group_id', groupId);

  if (error) return { error: error.message };

  await supabase.from('activity_logs').insert({
    group_id: groupId,
    actor_id: user.id,
    action: shouldDelete ? 'DELETED' : 'RESTORED',
    summary: fullName + (shouldDelete ? ' deleted "' : ' restored "') + title + '"',
  });

  revalidatePath('/dashboard/groups/' + groupId);
  revalidatePath('/dashboard/friends/' + groupId);
  revalidatePath('/dashboard/friends');
  revalidatePath('/dashboard/activity');
  return { success: true };
}

export async function updateSettingsAction(formData: FormData) {
  const fullName = String(formData.get('fullName') || '').trim();
  const upiId = String(formData.get('upiId') || '').trim();
  const defaultCurrency = String(formData.get('defaultCurrency') || 'INR').trim();

  if (fullName.length < 2) {
    return { error: 'Full name must be at least 2 characters.' };
  }

  const { supabase, user } = await ensureVerifiedProfile();

  const { error: authErr } = await supabase.auth.updateUser({
    data: {
      full_name: fullName,
      upi_id: upiId,
      default_currency: defaultCurrency,
    },
  });

  if (authErr) {
    return { error: authErr.message };
  }

  await supabase
    .from('profiles')
    .update({ full_name: fullName })
    .eq('id', user.id);

  await supabase
    .from('group_members')
    .update({ display_name: fullName })
    .eq('user_id', user.id);

  revalidatePath('/dashboard');
  revalidatePath('/dashboard/settings');
  return { success: true };
}
