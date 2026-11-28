import Link from 'next/link';
import { ArrowRight, CheckCircle2, Clock, UserCheck } from 'lucide-react';
import { formatCurrency } from '@/lib/finance/simplify-debts';
import { createOrOpenFriendAction, ensureVerifiedProfile } from '../actions';
import { AddFriendDialog } from './add-friend-dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';


export default async function FriendsDirectoryPage() {
  const { supabase, user } = await ensureVerifiedProfile();
  const defaultCurrency =
    (user.user_metadata?.default_currency as string | undefined) || 'INR';

  const { data: myMemberships } = await supabase
    .from('group_members')
    .select('id, group_id, groups ( id, name, currency, invite_code )')
    .eq('user_id', user.id)
    .eq('status', 'ACTIVE');

  const allGroups = (myMemberships || [])
    .map((m: any) => ({
      myMemberId: m.id,
      ...(Array.isArray(m.groups) ? m.groups[0] : m.groups),
    }))
    .filter((g: any) => g && g.id);

  const dmGroups = allGroups.filter(
    (g: any) => typeof g.invite_code === 'string' && g.invite_code.startsWith('dm_')
  );
  const regularGroupIds = allGroups
    .filter(
      (g: any) => typeof g.invite_code === 'string' && !g.invite_code.startsWith('dm_')
    )
    .map((g: any) => g.id);

  const dmGroupIds = dmGroups.map((g: any) => g.id);

  const [{ data: dmMembers }, { data: dmExpenses }, { data: groupPeers }] =
    await Promise.all([
      dmGroupIds.length > 0
        ? supabase
            .from('group_members')
            .select('id, group_id, invited_email, display_name, status, user_id')
            .in('group_id', dmGroupIds)
        : Promise.resolve({ data: [] }),
      dmGroupIds.length > 0
        ? supabase
            .from('expenses')
            .select(
              'id, group_id, is_deleted, expense_entries ( member_id, paid_cents, owed_cents )'
            )
            .in('group_id', dmGroupIds)
            .eq('is_deleted', false)
        : Promise.resolve({ data: [] }),
      regularGroupIds.length > 0
        ? supabase
            .from('group_members')
            .select('invited_email, display_name, status')
            .in('group_id', regularGroupIds)
            .neq('invited_email', user.email!)
        : Promise.resolve({ data: [] }),
    ]);

  const directFriendCards = dmGroups
    .map((dm: any) => {
      const otherMember = (dmMembers || []).find(
        (m: any) =>
          m.group_id === dm.id &&
          m.invited_email.toLowerCase() !== user.email!.toLowerCase()
      );
      if (!otherMember) return null;

      let myNetCents = 0;
      (dmExpenses || [])
        .filter((e: any) => e.group_id === dm.id && !e.is_deleted)
        .forEach((e: any) => {
          (e.expense_entries || []).forEach((entry: any) => {
            if (entry.member_id === dm.myMemberId) {
              myNetCents += Number(entry.paid_cents) - Number(entry.owed_cents);
            }
          });
        });

      return {
        dmGroupId: dm.id,
        currency: dm.currency,
        displayName: otherMember.display_name,
        email: otherMember.invited_email,
        status: otherMember.status,
        myNetCents,
      };
    })
    .filter(Boolean);

  const existingDmEmails = new Set(
    directFriendCards.map((f: any) => f.email.toLowerCase())
  );

  const groupContactsMap = new Map<
    string,
    { email: string; displayName: string; status: string }
  >();
  (groupPeers || []).forEach((p: any) => {
    const lower = p.invited_email.toLowerCase();
    if (!existingDmEmails.has(lower) && !groupContactsMap.has(lower)) {
      groupContactsMap.set(lower, {
        email: lower,
        displayName: p.display_name,
        status: p.status,
      });
    }
  });
  const groupOnlyFriends = Array.from(groupContactsMap.values());

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Friends (1-on-1 Splits)
          </h1>
          <p className="text-sm text-slate-600">
            Click any friend to view and split individual expenses between the two of you alone.
          </p>
        </div>
        <AddFriendDialog defaultCurrency={defaultCurrency} />
      </div>
      {directFriendCards.length === 0 && groupOnlyFriends.length === 0 ? (
        <Card className="border-dashed py-10 text-center">
          <CardHeader>
            <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-700">
              <UserCheck className="h-6 w-6" />
            </div>
            <CardTitle>No friends added yet</CardTitle>
            <CardDescription>
              Add a friend by email to track direct 1-on-1 expenses outside of groups.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex justify-center">
            <AddFriendDialog defaultCurrency={defaultCurrency} />
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-8">
          {directFriendCards.length > 0 && (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
              {directFriendCards.map((friend: any) => (
                <Link
                  key={friend.dmGroupId}
                  href={'/dashboard/friends/' + friend.dmGroupId}
                >
                  <Card className="h-full transition hover:border-slate-400 hover:shadow-sm">
                    <CardHeader className="pb-3">
                      <div className="flex items-center justify-between">
                        {friend.status === 'ACTIVE' ? (
                          <Badge className="gap-1 bg-emerald-100 text-emerald-800 hover:bg-emerald-100">
                            <CheckCircle2 className="h-3 w-3" /> Verified
                          </Badge>
                        ) : (
                          <Badge variant="secondary" className="gap-1">
                            <Clock className="h-3 w-3" /> Pending
                          </Badge>
                        )}
                        <span className="text-xs font-medium text-slate-500">
                          {friend.currency}
                        </span>
                      </div>
                      <CardTitle className="pt-2 text-lg">
                        {friend.displayName}
                      </CardTitle>
                      <CardDescription className="truncate text-xs">
                        {friend.email}
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <div className="rounded-md bg-slate-50 px-3 py-2 text-sm">
                        {friend.myNetCents > 0 ? (
                          <span className="font-semibold text-emerald-700">
                            Owes you{' '}
                            {formatCurrency(friend.myNetCents, friend.currency)}
                          </span>
                        ) : friend.myNetCents < 0 ? (
                          <span className="font-semibold text-rose-600">
                            You owe{' '}
                            {formatCurrency(-friend.myNetCents, friend.currency)}
                          </span>
                        ) : (
                          <span className="text-slate-500">Settled up</span>
                        )}
                      </div>
                      <div className="flex items-center justify-between text-xs font-medium text-slate-700">
                        <span>Open 1-on-1 Ledger</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </div>
                    </CardContent>
                  </Card>
                </Link>
              ))}
            </div>
          )}

          {groupOnlyFriends.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-sm font-semibold text-slate-600">
                People from Your Groups (Start a 1-on-1 Ledger)
              </h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {groupOnlyFriends.map((person) => (
                  <Card key={person.email}>
                    <CardContent className="flex items-center justify-between gap-3 py-4">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900">
                          {person.displayName}
                        </p>
                        <p className="truncate text-xs text-slate-500">
                          {person.email}
                        </p>
                      </div>
                      <form action={async (fd: FormData) => { 'use server'; await createOrOpenFriendAction(fd); }}>
                        <input
                          type="hidden"
                          name="displayName"
                          value={person.displayName}
                        />
                        <input type="hidden" name="email" value={person.email} />
                        <input
                          type="hidden"
                          name="currency"
                          value={defaultCurrency}
                        />
                        <Button type="submit" size="sm" variant="outline">
                          Split 1-on-1
                        </Button>
                      </form>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </main>
  );
}
