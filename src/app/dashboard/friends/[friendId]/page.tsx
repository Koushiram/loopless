import { notFound } from 'next/navigation';
import { ensureVerifiedProfile } from '../../actions';
import { FriendLedgerClient } from './friend-ledger-client';

export default async function FriendLedgerPage({
  params,
}: {
  params: Promise<{ friendId: string }>;
}) {
  const { friendId } = await params;
  const { supabase, user } = await ensureVerifiedProfile();

  const { data: dmGroup } = await supabase
    .from('groups')
    .select('id, currency, invite_code')
    .eq('id', friendId)
    .single();

  if (!dmGroup || !dmGroup.invite_code.startsWith('dm_')) {
    notFound();
  }

  const [{ data: members }, { data: expenses }] = await Promise.all([
    supabase
      .from('group_members')
      .select('id, user_id, invited_email, display_name, status')
      .eq('group_id', friendId),
    supabase
      .from('expenses')
      .select(
        'id, title, total_cents, split_type, is_deleted, created_at, expense_entries ( id, member_id, paid_cents, owed_cents, ratio_value )'
      )
      .eq('group_id', friendId)
      .order('created_at', { ascending: false }),
  ]);

  const me = (members || []).find(
    (m) => m.invited_email.toLowerCase() === user.email!.toLowerCase()
  );
  const friend = (members || []).find(
    (m) => m.invited_email.toLowerCase() !== user.email!.toLowerCase()
  );

  if (!me || !friend) {
    notFound();
  }

  return (
    <FriendLedgerClient
      dmGroup={{ id: dmGroup.id, currency: dmGroup.currency }}
      me={me}
      friend={friend}
      expenses={(expenses as any) || []}
    />
  );
}
