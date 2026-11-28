import { notFound } from 'next/navigation';
import { ensureVerifiedProfile } from '../../actions';
import { GroupLedgerClient } from './group-ledger-client';

export default async function GroupPage({
  params,
}: {
  params: Promise<{ groupId: string }>;
}) {
  const { groupId } = await params;
  const { supabase, user } = await ensureVerifiedProfile();

  const { data: group } = await supabase
    .from('groups')
    .select('id, name, currency, invite_code')
    .eq('id', groupId)
    .single();

  if (!group) {
    notFound();
  }

  const [{ data: members }, { data: expenses }, { data: logs }, { data: myGroups }] =
    await Promise.all([
      supabase
        .from('group_members')
        .select('id, user_id, invited_email, display_name, role, status')
        .eq('group_id', groupId)
        .order('joined_at', { ascending: true }),
      supabase
        .from('expenses')
        .select(
          'id, title, total_cents, split_type, is_deleted, created_at, expense_entries ( id, member_id, paid_cents, owed_cents, ratio_value )'
        )
        .eq('group_id', groupId)
        .order('created_at', { ascending: false }),
      supabase
        .from('activity_logs')
        .select('id, action, summary, created_at')
        .eq('group_id', groupId)
        .order('created_at', { ascending: false })
        .limit(50),
      supabase
        .from('group_members')
        .select('group_id')
        .eq('user_id', user.id),
    ]);

  let knownFriends: { email: string; display_name: string }[] = [];
  const allGroupIds = (myGroups || []).map((g) => g.group_id);
  if (allGroupIds.length > 0) {
    const { data: peers } = await supabase
      .from('group_members')
      .select('invited_email, display_name')
      .in('group_id', allGroupIds)
      .neq('invited_email', user.email!);

    const seen = new Set<string>();
    (peers || []).forEach((p) => {
      const lower = p.invited_email.toLowerCase();
      if (!seen.has(lower)) {
        seen.add(lower);
        knownFriends.push({ email: lower, display_name: p.display_name });
      }
    });
  }

  return (
    <GroupLedgerClient
      group={group}
      members={members || []}
      expenses={(expenses as any) || []}
      logs={logs || []}
      knownFriends={knownFriends}
      currentUserEmail={user.email || ''}
    />
  );
}
