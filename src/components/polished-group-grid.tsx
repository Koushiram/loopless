'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Check,
  Copy,
  Sparkles,
} from 'lucide-react';
import { formatCurrency } from '@/lib/finance/simplify-debts';
import { CurrencyGlobalGraph } from '@/lib/finance/global-debt-solver';

interface GroupItem {
  id: string;
  name: string;
  currency: string;
  invite_code?: string | null;
  role?: string;
  memberRole?: string;
}

const AVATAR_GRADIENTS = [
  'from-emerald-500 to-teal-700',
  'from-indigo-500 to-slate-800',
  'from-sky-500 to-blue-700',
  'from-amber-500 to-orange-700',
  'from-purple-500 to-indigo-800',
];

function getInitials(name: string): string {
  const parts = String(name || 'GR').trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return String(name || 'GR').slice(0, 2).toUpperCase();
}

export function PolishedGroupGrid({ groups }: { groups: GroupItem[] }) {
  const [netByGroup, setNetByGroup] = useState<Record<string, number>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/global-debts', { cache: 'no-store', signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data?.graphs) return;
        const map: Record<string, number> = {};
        (data.graphs as CurrencyGlobalGraph[]).forEach((g) => {
          const me = g.people.find((p) => p.isCurrentUser);
          (me?.groupPositions || []).forEach((gp) => {
            map[gp.groupId] = gp.netCents;
          });
        });
        setNetByGroup(map);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  function copyInviteCode(e: React.MouseEvent, groupId: string, code: string) {
    e.preventDefault();
    e.stopPropagation();
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(code).catch(() => {});
      setCopiedId(groupId);
      setTimeout(() => setCopiedId(null), 1600);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
      {groups.map((group, idx) => {
        const netCents = netByGroup[group.id] ?? 0;
        const gradient = AVATAR_GRADIENTS[idx % AVATAR_GRADIENTS.length];
        const roleLabel = (group.role || group.memberRole || 'MEMBER').toUpperCase();

        return (
          <Link
            key={group.id}
            href={'/dashboard/groups/' + group.id}
            className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-lg"
          >
            {/* Subtle top accent bar */}
            <div
              className={
                'absolute inset-x-0 top-0 h-1 bg-gradient-to-r opacity-85 transition-opacity group-hover:opacity-100 ' +
                gradient
              }
            />

            <div>
              {/* Top Row: Currency & Role Badges + Live Group Balance Pill */}
              <div className="mb-4 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-bold tracking-wide text-slate-700">
                    {group.currency}
                  </span>
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    {roleLabel}
                  </span>
                </div>

                {netCents < 0 ? (
                  <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-bold text-rose-700 border border-rose-200">
                    You owe {formatCurrency(-netCents, group.currency)}
                  </span>
                ) : netCents > 0 ? (
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 border border-emerald-200">
                    Owed {formatCurrency(netCents, group.currency)}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-500 border border-slate-200/80">
                    <Sparkles className="h-2.5 w-2.5 text-emerald-600" /> Settled
                  </span>
                )}
              </div>

              {/* Group Avatar + Title + Copyable Invite Code */}
              <div className="flex items-start gap-3.5">
                <div
                  className={
                    'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-sm font-extrabold text-white shadow-xs ' +
                    gradient
                  }
                >
                  {getInitials(group.name)}
                </div>

                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-base font-bold text-slate-900 group-hover:text-emerald-700 transition-colors">
                    {group.name}
                  </h3>

                  {group.invite_code && (
                    <div className="mt-1 flex items-center gap-1.5">
                      <span className="font-mono text-xs text-slate-500">
                        Code: {group.invite_code}
                      </span>
                      <button
                        type="button"
                        onClick={(e) =>
                          copyInviteCode(e, group.id, group.invite_code!)
                        }
                        title="Copy Invite Code"
                        className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      >
                        {copiedId === group.id ? (
                          <Check className="h-3 w-3 text-emerald-600" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Bottom Action Footer */}
            <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-3.5 text-xs font-bold text-emerald-700">
              <span>Open Group Ledger</span>
              <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
            </div>
          </Link>
        );
      })}
    </div>
  );
}
