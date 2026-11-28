import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { createClient as createServerClient } from '@/lib/supabase/server';
import { createClient as createAdminClient } from '@supabase/supabase-js';
import { notifyGroupMembers } from '@/lib/notifications';

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ groupId: string }> }
) {
  try {
    const { groupId } = await context.params;
    if (!groupId) {
      return NextResponse.json({ error: 'Group ID is required.' }, { status: 400 });
    }

    const supabase = await createServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const [{ data: membership }, { data: groupRow }] = await Promise.all([
      supabase
        .from('group_members')
        .select('id, status, display_name')
        .eq('group_id', groupId)
        .eq('user_id', user.id)
        .maybeSingle(),
      supabase
        .from('groups')
        .select('id, name, created_by')
        .eq('id', groupId)
        .maybeSingle(),
    ]);

    const isCreator = groupRow?.created_by === user.id;
    const isActiveMember = membership?.status === 'ACTIVE';

    if (!isCreator && !isActiveMember) {
      return NextResponse.json(
        { error: 'You do not have permission to delete this group.' },
        { status: 403 }
      );
    }

    const actorName =
      membership?.display_name ||
      (user.user_metadata?.full_name as string) ||
      (user.email ? user.email.split('@')[0] : 'A member');
    const groupName = groupRow?.name || 'Group';

    // Notify all group members BEFORE deleting group_members and groups
    await notifyGroupMembers({
      groupId,
      groupName,
      actorUserId: user.id,
      actorEmail: user.email,
      actorName,
      eventType: 'GROUP_DELETED',
      title: 'Group Deleted: ' + groupName,
      message:
        actorName +
        ' permanently deleted the group "' +
        groupName +
        '" and cleared its ledger.',
      excludeActor: true,
    });

    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
    const db =
      serviceKey && supabaseUrl
        ? createAdminClient(supabaseUrl, serviceKey)
        : supabase;

    const { data: groupExpenses } = await db
      .from('expenses')
      .select('id')
      .eq('group_id', groupId);

    const expenseIds = (groupExpenses || []).map((e: any) => e.id);
    if (expenseIds.length > 0) {
      await db.from('expense_entries').delete().in('expense_id', expenseIds);
      await db.from('expenses').delete().eq('group_id', groupId);
    }

    await db.from('activity_logs').delete().eq('group_id', groupId);
    await db.from('group_members').delete().eq('group_id', groupId);

    const { data: deletedGroups, error: deleteErr } = await db
      .from('groups')
      .delete()
      .eq('id', groupId)
      .select('id');

    if (deleteErr) {
      return NextResponse.json(
        { error: deleteErr.message || 'Could not delete group.' },
        { status: 400 }
      );
    }

    if (!deletedGroups || deletedGroups.length === 0) {
      return NextResponse.json(
        {
          error:
            'Supabase RLS blocked deleting the group row. Add the DELETE policy in Supabase SQL Editor.',
        },
        { status: 403 }
      );
    }

    revalidatePath('/dashboard');
    revalidatePath('/dashboard/friends');
    revalidatePath('/dashboard/activity');

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Unexpected error deleting group.' },
      { status: 500 }
    );
  }
}
