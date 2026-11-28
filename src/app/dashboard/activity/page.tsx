import Link from 'next/link';
import { Activity, ArrowUpRight } from 'lucide-react';
import { ensureVerifiedProfile } from '../actions';
import { AiSpendDigest } from '@/components/ai-spend-digest';
import { Badge } from '@/components/ui/badge';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

export default async function ActivityFeedPage() {
  const { supabase, user } = await ensureVerifiedProfile();

  const { data: memberships } = await supabase
    .from('group_members')
    .select('group_id, groups ( id, name, invite_code )')
    .eq('user_id', user.id);

  const groupMap: Record<string, { name: string; isDirect: boolean }> = {};
  (memberships || []).forEach((m: any) => {
    const g = Array.isArray(m.groups) ? m.groups[0] : m.groups;
    if (g && g.id) {
      groupMap[g.id] = {
        name: g.name,
        isDirect: typeof g.invite_code === 'string' && g.invite_code.startsWith('dm_'),
      };
    }
  });

  const groupIds = Object.keys(groupMap);
  const { data: logs } =
    groupIds.length > 0
      ? await supabase
          .from('activity_logs')
          .select('id, group_id, action, summary, created_at')
          .in('group_id', groupIds)
          .order('created_at', { ascending: false })
          .limit(60)
      : { data: [] };

  return (
    <main className="mx-auto max-w-4xl px-6 py-10">
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Activity Feed
        </h1>
        <p className="text-sm text-slate-600">
          Chronological audit log across all your groups and 1-on-1 friend splits.
        </p>
      </div>

      <div className="mb-8">
        <AiSpendDigest mode="MONTHLY" currency={(user.user_metadata?.default_currency as string | undefined) || 'INR'} />
      </div>

      {!logs || logs.length === 0 ? (
        <Card className="border-dashed py-10 text-center">
          <CardHeader>
            <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-700">
              <Activity className="h-6 w-6" />
            </div>
            <CardTitle>No activity recorded yet</CardTitle>
            <CardDescription>
              Create a group or add a friend expense to see live audit logs here.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <Card>
          <CardContent className="divide-y py-2">
            {logs.map((log: any) => {
              const info = groupMap[log.group_id];
              const href = info?.isDirect
                ? '/dashboard/friends/' + log.group_id
                : '/dashboard/groups/' + log.group_id;
              return (
                <div
                  key={log.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3.5"
                >
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-slate-900">
                      {log.summary}
                    </p>
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <Badge variant="secondary" className="text-[11px]">
                        {info?.isDirect ? '1-on-1: ' + info.name : info?.name || 'Group'}
                      </Badge>
                      <span>{new Date(log.created_at).toLocaleString()}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="text-xs">
                      {log.action}
                    </Badge>
                    <Link
                      href={href}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100"
                    >
                      <ArrowUpRight className="h-4 w-4" />
                    </Link>
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}
    </main>
  );
}
