import Link from 'next/link';
import { ArrowRight, Users } from 'lucide-react';
import { ensureVerifiedProfile } from '../actions';
import { CreateGroupDialog } from '../create-group-dialog';
import { Badge } from '@/components/ui/badge';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

import { PolishedGroupGrid } from '@/components/polished-group-grid';

export default async function DashboardGroupsPage() {
  const { supabase, user } = await ensureVerifiedProfile();
  const defaultCurrency =
    (user.user_metadata?.default_currency as string | undefined) || 'INR';

  const { data: memberships } = await supabase
    .from('group_members')
    .select('id, role, status, groups ( id, name, currency, invite_code, created_at )')
    .eq('user_id', user.id)
    .eq('status', 'ACTIVE');

  const groups = (memberships || [])
    .map((m: any) => ({
      role: m.role,
      ...(Array.isArray(m.groups) ? m.groups[0] : m.groups),
    }))
    .filter(
      (g: any) =>
        g &&
        g.id &&
        typeof g.invite_code === 'string' &&
        !g.invite_code.startsWith('dm_')
    );

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Groups
          </h1>
          <p className="text-sm text-slate-600">
            Multi-person trips, flatmates, and shared squads with circular debt elimination.
          </p>
        </div>
        <CreateGroupDialog defaultCurrency={defaultCurrency} />
      </div>
      {groups.length === 0 ? (
        <Card className="border-dashed py-10 text-center">
          <CardHeader>
            <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-700">
              <Users className="h-6 w-6" />
            </div>
            <CardTitle>No groups yet</CardTitle>
            <CardDescription>
              Create a group to invite friends and automatically cancel out circular debts.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex justify-center">
            <CreateGroupDialog defaultCurrency={defaultCurrency} />
          </CardContent>
        </Card>
      ) : (
        <PolishedGroupGrid groups={groups as any} />
      )}
    </main>
  );
}
