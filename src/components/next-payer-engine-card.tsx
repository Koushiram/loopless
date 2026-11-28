'use client';

import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crown,
  Flame,
  Scale,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { formatCurrency } from '@/lib/finance/simplify-debts';
import {
  computeNextPayerFairness,
  FairnessMemberInput,
} from '@/lib/finance/next-payer-engine';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export function NextPayerEngineCard({
  members,
  netBalances,
  expenses,
  currency,
  onLogBillForPayer,
}: {
  members: FairnessMemberInput[];
  netBalances: Record<string, number>;
  expenses: {
    is_deleted: boolean;
    split_type: string;
    expense_entries: { member_id: string; paid_cents: number; owed_cents: number }[];
  }[];
  currency: string;
  onLogBillForPayer: (payerMemberId: string, suggestedAmount?: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [simulatedBillStr, setSimulatedBillStr] = useState('');

  const fairness = useMemo(
    () => computeNextPayerFairness(members, netBalances, expenses),
    [members, netBalances, expenses]
  );

  const recommended = fairness.recommendedPayer;

  // Live impact preview if user types an upcoming bill amount
  const impactPreview = useMemo(() => {
    if (!recommended || fairness.activeMemberCount < 2) return null;
    const parsed = parseFloat(simulatedBillStr);
    if (isNaN(parsed) || parsed <= 0) return null;

    const billCents = Math.round(parsed * 100);
    const n = fairness.activeMemberCount;
    const equalShare = Math.round(billCents / n);

    let newVariance = 0;
    fairness.standings.forEach((s) => {
      const delta = s.memberId === recommended.memberId ? billCents - equalShare : -equalShare;
      newVariance += Math.abs(s.netCents + delta);
    });

    const reductionCents = Math.max(
      0,
      fairness.totalGroupDebtVarianceCents - newVariance
    );
    const newRecommendedNet =
      recommended.netCents + (billCents - equalShare);

    return {
      billCents,
      reductionCents,
      newRecommendedNet,
    };
  }, [simulatedBillStr, recommended, fairness]);

  if (!recommended || fairness.activeMemberCount < 2) {
    return null;
  }

  const optimalAmountStr =
    recommended.zeroOutBillCents > 0
      ? (recommended.zeroOutBillCents / 100).toFixed(2)
      : '';

  return (
    <section
      style={{
        background:
          'radial-gradient(circle at 90% 18%, rgba(16, 185, 129, 0.22) 0%, transparent 48%), linear-gradient(135deg, #090D16 0%, #111827 56%, #070B12 100%)',
        border: '1px solid rgba(51, 65, 85, 0.78)',
        boxShadow:
          '0 18px 38px -12px rgba(9, 13, 22, 0.36), inset 0 1px 0 0 rgba(255, 255, 255, 0.08)',
        color: '#FFFFFF',
      }}
      className="relative mb-8 overflow-hidden rounded-3xl p-5 sm:p-6"
    >
      <div className="relative flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
        {/* Left: Optimal Next Payer Callout */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span
              style={{
                backgroundColor: 'rgba(16, 185, 129, 0.16)',
                border: '1px solid rgba(52, 211, 153, 0.35)',
                color: '#6EE7B7',
              }}
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-widest"
            >
              <Scale className="h-3 w-3" />
              Zero-Transfer Fairness Engine
            </span>

            {fairness.isBalanced ? (
              <Badge className="border border-white/15 bg-white/10 text-[11px] font-semibold text-slate-200">
                All Members Tied • Any Payer Fair
              </Badge>
            ) : (
              <Badge className="border border-emerald-400/30 bg-emerald-500/15 text-[11px] font-semibold text-emerald-300">
                <Sparkles className="mr-1 h-3 w-3" />
                Avoids Bank Transfers
              </Badge>
            )}
          </div>

          <div className="flex flex-wrap items-baseline gap-2.5">
            <h2
              style={{ color: '#FFFFFF' }}
              className="text-xl font-extrabold tracking-tight sm:text-2xl"
            >
              Next Tab:{' '}
              <span style={{ color: '#34D399' }}>{recommended.displayName}</span>
            </h2>

            {recommended.netCents < 0 && (
              <span
                style={{ color: '#94A3B8' }}
                className="text-xs font-medium sm:text-sm"
              >
                (Currently {formatCurrency(recommended.netCents, currency)} behind group average)
              </span>
            )}
          </div>

          <p
            style={{ color: '#CBD5E1' }}
            className="max-w-2xl text-xs leading-relaxed sm:text-sm"
          >
            {fairness.isBalanced ? (
              <>
                Everyone in this squad is currently even at{' '}
                <strong className="text-white">{formatCurrency(0, currency)}</strong>.{' '}
                <strong className="text-emerald-300">{recommended.displayName}</strong> is up next in rotation.
              </>
            ) : (
              <>
                Have <strong className="text-white">{recommended.displayName}</strong> pay the next shared bill up to{' '}
                <strong className="text-emerald-300">
                  {formatCurrency(recommended.zeroOutBillCents, currency)}
                </strong>{' '}
                to automatically neutralize group IOUs back toward{' '}
                <strong className="text-white">{formatCurrency(0, currency)}</strong> without any UPI transfers.
              </>
            )}
          </p>
        </div>

        {/* Right: 1-Tap Action & Rotation Drawer Toggle */}
        <div className="flex flex-wrap items-center gap-2.5 lg:shrink-0">
          <Button
            type="button"
            onClick={() =>
              onLogBillForPayer(
                recommended.memberId,
                simulatedBillStr || optimalAmountStr
              )
            }
            style={{
              backgroundColor: '#10B981',
              color: '#052E16',
            }}
            className="gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold shadow-md transition hover:opacity-95 sm:text-sm"
          >
            <Wallet className="h-4 w-4" />
            Log Bill as {recommended.displayName}
            <ArrowUpRight className="h-4 w-4" />
          </Button>

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            style={{
              backgroundColor: 'rgba(255, 255, 255, 0.06)',
              border: '1px solid rgba(255, 255, 255, 0.14)',
              color: '#E2E8F0',
            }}
            className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition hover:bg-white/10"
          >
            {expanded ? (
              <>
                Hide Queue <ChevronUp className="h-3.5 w-3.5" />
              </>
            ) : (
              <>
                Rotation Queue ({fairness.standings.length}){' '}
                <ChevronDown className="h-3.5 w-3.5" />
              </>
            )}
          </button>
        </div>
      </div>

      {/* Expandable Turn-Based Queue & Upcoming Bill Impact Simulator */}
      {expanded && (
        <div
          style={{ borderTop: '1px solid rgba(255, 255, 255, 0.1)' }}
          className="mt-5 grid gap-5 pt-5 lg:grid-cols-12"
        >
          {/* Left 7 Cols: Ranked Rotation Queue */}
          <div className="space-y-2.5 lg:col-span-7">
            <p
              style={{ color: '#94A3B8' }}
              className="text-[10px] font-bold uppercase tracking-widest"
            >
              Live Turn-Based Fairness Queue (Most Overdue First)
            </p>
            <div className="space-y-2">
              {fairness.standings.map((s) => {
                const isFirst = s.rank === 1;
                return (
                  <div
                    key={s.memberId}
                    style={{
                      backgroundColor: isFirst
                        ? 'rgba(16, 185, 129, 0.12)'
                        : 'rgba(255, 255, 255, 0.04)',
                      border: isFirst
                        ? '1px solid rgba(52, 211, 153, 0.35)'
                        : '1px solid rgba(255, 255, 255, 0.08)',
                    }}
                    className="flex items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        style={{
                          backgroundColor: isFirst ? '#10B981' : 'rgba(255,255,255,0.1)',
                          color: isFirst ? '#052E16' : '#CBD5E1',
                        }}
                        className="flex h-6 w-6 items-center justify-center rounded-lg text-[11px] font-extrabold"
                      >
                        {isFirst ? <Crown className="h-3.5 w-3.5" /> : `#${s.rank}`}
                      </span>
                      <div>
                        <p className="font-bold text-white">
                          {s.displayName}{' '}
                          {isFirst && (
                            <span className="ml-1.5 text-[10px] font-bold uppercase text-emerald-400">
                              • Optimal Next Payer
                            </span>
                          )}
                        </p>
                        <p style={{ color: '#94A3B8' }} className="text-[11px]">
                          Paid {formatCurrency(s.paidCents, currency)} • Share{' '}
                          {formatCurrency(s.consumedCents, currency)}
                        </p>
                      </div>
                    </div>

                    <div className="text-right">
                      <p
                        className={
                          'font-extrabold ' +
                          (s.netCents > 0
                            ? 'text-emerald-400'
                            : s.netCents < 0
                            ? 'text-rose-400'
                            : 'text-slate-300')
                        }
                      >
                        {s.netCents > 0 ? '+' : ''}
                        {formatCurrency(s.netCents, currency)}
                      </p>
                      {s.zeroOutBillCents > 0 && (
                        <p style={{ color: '#6EE7B7' }} className="text-[10px]">
                          Zero-out tab: {formatCurrency(s.zeroOutBillCents, currency)}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right 5 Cols: Upcoming Bill Zero-Transfer Simulator */}
          <div
            style={{
              backgroundColor: 'rgba(255, 255, 255, 0.04)',
              border: '1px solid rgba(255, 255, 255, 0.09)',
            }}
            className="flex flex-col justify-between rounded-2xl p-4 lg:col-span-5"
          >
            <div className="space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-300">
                <Flame className="h-3.5 w-3.5" />
                Test Upcoming Bill Impact
              </div>
              <p style={{ color: '#94A3B8' }} className="text-xs">
                Enter an upcoming meal, cab, or ticket amount to preview how much group debt dissolves if{' '}
                <strong className="text-white">{recommended.displayName}</strong> pays:
              </p>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder={optimalAmountStr || '500.00'}
                  value={simulatedBillStr}
                  onChange={(e) => setSimulatedBillStr(e.target.value)}
                  style={{
                    backgroundColor: 'rgba(9, 13, 22, 0.8)',
                    border: '1px solid rgba(148, 163, 184, 0.3)',
                    color: '#FFFFFF',
                  }}
                  className="h-9 w-full rounded-xl px-3 text-sm font-semibold focus:outline-none"
                />
                {optimalAmountStr && (
                  <button
                    type="button"
                    onClick={() => setSimulatedBillStr(optimalAmountStr)}
                    style={{
                      backgroundColor: 'rgba(16, 185, 129, 0.16)',
                      border: '1px solid rgba(52, 211, 153, 0.3)',
                      color: '#6EE7B7',
                    }}
                    className="shrink-0 rounded-xl px-2.5 py-2 text-[11px] font-bold hover:bg-emerald-500/25"
                  >
                    Optimal ({formatCurrency(recommended.zeroOutBillCents, currency)})
                  </button>
                )}
              </div>
            </div>

            {impactPreview ? (
              <div
                style={{
                  backgroundColor: 'rgba(16, 185, 129, 0.12)',
                  border: '1px solid rgba(52, 211, 153, 0.28)',
                }}
                className="mt-4 rounded-xl p-3 text-xs"
              >
                <div className="flex items-center gap-1.5 font-bold text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Dissolves {formatCurrency(impactPreview.reductionCents, currency)} in group IOUs
                </div>
                <p style={{ color: '#CBD5E1' }} className="mt-1 text-[11px]">
                  {recommended.displayName}&apos;s new net position becomes{' '}
                  <strong className="text-white">
                    {impactPreview.newRecommendedNet > 0 ? '+' : ''}
                    {formatCurrency(impactPreview.newRecommendedNet, currency)}
                  </strong>
                  .
                </p>
              </div>
            ) : (
              <p style={{ color: '#64748B' }} className="mt-4 text-[11px]">
                Tip: Clicking &ldquo;Log Bill as {recommended.displayName}&rdquo; pre-fills the expense form automatically.
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
