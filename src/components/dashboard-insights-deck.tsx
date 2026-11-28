'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  Award,
  BarChart3,
  CheckCircle2,
  Flame,
  RotateCw,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react';
import { formatCurrency } from '@/lib/finance/simplify-debts';
import type {
  CurrencyInsights,
  MonthlyTrendPoint,
} from '@/app/api/dashboard-insights/route';

function buildFallbackMonths(): MonthlyTrendPoint[] {
  const list: MonthlyTrendPoint[] = [];
  const now = new Date();
  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key =
      d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
    const label = d.toLocaleString('en-US', { month: 'short' });
    list.push({
      key,
      label,
      groupSpendCents: 0,
      myShareCents: 0,
      myPaidCents: 0,
      billCount: 0,
    });
  }
  return list;
}

export function DashboardInsightsDeck() {
  const [insights, setInsights] = useState<CurrencyInsights[]>([]);
  const [selectedCurrency, setSelectedCurrency] = useState<string>('INR');
  const [selectedMonthIdx, setSelectedMonthIdx] = useState<number>(5);
  const [trendFlipped, setTrendFlipped] = useState<boolean>(false);
  const [contribTab, setContribTab] = useState<'PAID' | 'CONSUMED'>('PAID');
  const [loading, setLoading] = useState<boolean>(true);

  const fallbackMonths = useMemo(() => buildFallbackMonths(), []);

  const loadInsights = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await fetch('/api/dashboard-insights', {
        cache: 'no-store',
        signal,
      });
      if (!res.ok) return;
      const _raw_data = await res.text();
      let data: any = {};
      try {
        data = _raw_data ? JSON.parse(_raw_data) : {};
      } catch {
        throw new Error(
          res.ok
            ? 'Received an invalid format from the AI Digest service.'
            : 'AI Digest request failed (' + res.status + '): ' + _raw_data.slice(0, 140)
        );
      }
      const list: CurrencyInsights[] = data.insights || [];
      setInsights(list);
      if (list.length > 0) {
        setSelectedCurrency((prev) =>
          list.some((i) => i.currency === prev) ? prev : list[0].currency
        );
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        // Ignore transient network interruption
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadInsights(controller.signal);
    const onFocus = () => loadInsights();
    window.addEventListener('focus', onFocus);
    return () => {
      controller.abort();
      window.removeEventListener('focus', onFocus);
    };
  }, [loadInsights]);

  const active =
    insights.find((i) => i.currency === selectedCurrency) ||
    insights[0] ||
    null;

  const currency = active?.currency || 'INR';
  const trend =
    active?.monthlyTrend && active.monthlyTrend.length > 0
      ? active.monthlyTrend
      : fallbackMonths;

  const maxBarCents = Math.max(
    1,
    ...trend.map((t) => Math.max(t.groupSpendCents, t.myShareCents))
  );
  const focusedMonth = trend[selectedMonthIdx] || trend[trend.length - 1] || null;

  const sortedContributors = [...(active?.contributors || [])].sort((a, b) =>
    contribTab === 'PAID'
      ? b.totalPaidCents - a.totalPaidCents
      : b.totalOwedCents - a.totalOwedCents
  );

  const maxContribCents = Math.max(
    1,
    ...sortedContributors.map((c) =>
      contribTab === 'PAID' ? c.totalPaidCents : c.totalOwedCents
    )
  );

  const healthScore = active?.healthScore ?? 92;
  const circumference = 2 * Math.PI * 36;
  const strokeDashoffset =
    circumference - (Math.min(100, Math.max(0, healthScore)) / 100) * circumference;

  return (
    <section className="mt-8 space-y-4">
      {/* Section Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-emerald-400">
              <BarChart3 className="h-3.5 w-3.5" />
            </span>
            <h2 className="text-base font-extrabold tracking-tight text-slate-900">
              Spend Velocity & Contribution Intelligence
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Interactive 6-month spend telemetry, top contributors, and your LoopLess FinTech standing.
          </p>
        </div>

        {insights.length > 1 && (
          <div className="flex shrink-0 rounded-lg border border-slate-200 bg-white p-0.5 shadow-2xs">
            {insights.map((item) => (
              <button
                key={item.currency}
                type="button"
                onClick={() => setSelectedCurrency(item.currency)}
                className={
                  'rounded-md px-2.5 py-1 text-xs font-bold transition ' +
                  (item.currency === currency
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-950')
                }
              >
                {item.currency}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Equal 3-Column Bento Grid */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
        {/* ==================== CARD 1: 3D FLIPPING SPEND VELOCITY ==================== */}
        <div style={{ perspective: '1400px' }} className="min-w-0 w-full">
          <div
            style={{
              transformStyle: 'preserve-3d',
              transition: 'transform 0.65s cubic-bezier(0.22, 1, 0.36, 1)',
              transform: trendFlipped ? 'rotateY(180deg)' : 'rotateY(0deg)',
            }}
            className="relative min-h-[340px] w-full"
          >
            {/* FRONT FACE */}
            <div
              style={{
                backfaceVisibility: 'hidden',
                WebkitBackfaceVisibility: 'hidden',
              }}
              className="flex h-full min-h-[340px] w-full flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <TrendingUp className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    <span className="truncate">6-Month Spend Velocity</span>
                  </span>
                  <p className="mt-1.5 text-2xl font-extrabold tracking-tight text-slate-950">
                    {loading
                      ? '•••'
                      : formatCurrency(
                          focusedMonth?.groupSpendCents || 0,
                          currency
                        )}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-slate-500">
                    {focusedMonth
                      ? focusedMonth.label +
                        ' • Your share: ' +
                        formatCurrency(focusedMonth.myShareCents, currency)
                      : 'Hover a month bar to inspect'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setTrendFlipped(true)}
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800"
                >
                  <RotateCw className="h-3 w-3 text-emerald-600" />
                  <span>Flip Ratio</span>
                </button>
              </div>

              {/* Fixed-Height 6-Month Bar Chart Stage */}
              <div className="my-3 flex h-36 min-h-[144px] w-full items-end justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/80 px-3 pt-4 pb-2.5">
                {trend.map((pt, idx) => {
                  const groupHeightPct =
                    pt.groupSpendCents > 0
                      ? Math.max(
                          14,
                          Math.round((pt.groupSpendCents / maxBarCents) * 100)
                        )
                      : 10;
                  const myHeightPct =
                    pt.myShareCents > 0
                      ? Math.max(
                          10,
                          Math.round((pt.myShareCents / maxBarCents) * 100)
                        )
                      : 8;
                  const isSelected = idx === selectedMonthIdx;

                  return (
                    <button
                      key={pt.key}
                      type="button"
                      onClick={() => setSelectedMonthIdx(idx)}
                      onMouseEnter={() => setSelectedMonthIdx(idx)}
                      className="group flex h-full flex-1 flex-col items-center justify-end gap-1.5 focus:outline-none"
                    >
                      <div className="flex h-24 w-full items-end justify-center gap-1">
                        <div
                          style={{ height: groupHeightPct + '%' }}
                          className={
                            'w-2.5 rounded-t-md transition-all duration-300 ' +
                            (isSelected
                              ? 'bg-slate-900 shadow-xs'
                              : 'bg-slate-300 group-hover:bg-slate-500')
                          }
                        />
                        <div
                          style={{ height: myHeightPct + '%' }}
                          className={
                            'w-2.5 rounded-t-md transition-all duration-300 ' +
                            (isSelected
                              ? 'bg-emerald-500 shadow-xs'
                              : 'bg-emerald-300/80 group-hover:bg-emerald-400')
                          }
                        />
                      </div>
                      <span
                        className={
                          'text-[11px] font-bold ' +
                          (isSelected ? 'text-slate-950' : 'text-slate-400')
                        }
                      >
                        {pt.label}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Legend Footer */}
              <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
                <div className="flex items-center gap-3">
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap font-medium">
                    <span className="h-2.5 w-2.5 rounded-xs bg-slate-900" />
                    Total Group
                  </span>
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap font-medium">
                    <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" />
                    Your Share
                  </span>
                </div>
                <span className="whitespace-nowrap font-semibold text-slate-700">
                  {active?.expenseCount || 0} bills
                </span>
              </div>
            </div>

            {/* BACK FACE */}
            <div
              style={{
                backfaceVisibility: 'hidden',
                WebkitBackfaceVisibility: 'hidden',
                transform: 'rotateY(180deg)',
              }}
              className="absolute inset-0 flex h-full min-h-[340px] w-full flex-col justify-between rounded-2xl border border-slate-800 bg-gradient-to-br from-[#070d17] via-[#0c1a2b] to-[#062822] p-5 text-white shadow-lg"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-emerald-300">
                  <Sparkles className="h-3.5 w-3.5 shrink-0" />
                  <span>Fronting vs. Share</span>
                </span>
                <button
                  type="button"
                  onClick={() => setTrendFlipped(false)}
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-semibold text-white hover:bg-white/20"
                >
                  <RotateCw className="h-3 w-3 text-emerald-300" />
                  <span>Chart Front</span>
                </button>
              </div>

              <div className="space-y-3">
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-slate-400">
                    Your Fronting Power
                  </p>
                  <p className="mt-1 text-3xl font-extrabold text-white">
                    {active?.frontingRatioPercent ?? 100}%
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">
                    {(active?.frontingRatioPercent ?? 100) >= 100
                      ? 'You front equal or more than you consume across groups.'
                      : 'Friends have fronted slightly more than your share.'}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div className="rounded-xl border border-white/10 bg-white/5 p-3">
                    <p className="text-[10px] uppercase tracking-wider text-slate-400">
                      You Paid Out
                    </p>
                    <p className="mt-1 text-base font-extrabold text-emerald-300">
                      {formatCurrency(active?.myTotalPaidCents || 0, currency)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-white/5 p-3">
                    <p className="text-[10px] uppercase tracking-wider text-slate-400">
                      Your Share
                    </p>
                    <p className="mt-1 text-base font-extrabold text-sky-300">
                      {formatCurrency(active?.myTotalShareCents || 0, currency)}
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-white/10 pt-3 text-xs text-slate-400">
                <span>Settlements: {active?.settlementCount || 0}</span>
                <span className="font-semibold text-emerald-300">
                  LoopLess Telemetry
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* ==================== CARD 2: SQUAD CONTRIBUTIONS ==================== */}
        <div className="flex min-h-[340px] min-w-0 w-full flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs">
          <div className="flex flex-1 flex-col">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex min-w-0 items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <Award className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                <span className="truncate">Squad Contributions</span>
              </span>

              <div className="flex shrink-0 rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setContribTab('PAID')}
                  className={
                    'whitespace-nowrap rounded-md px-2.5 py-1 transition ' +
                    (contribTab === 'PAID'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900')
                  }
                >
                  Paid Out
                </button>
                <button
                  type="button"
                  onClick={() => setContribTab('CONSUMED')}
                  className={
                    'whitespace-nowrap rounded-md px-2.5 py-1 transition ' +
                    (contribTab === 'CONSUMED'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900')
                  }
                >
                  Share
                </button>
              </div>
            </div>

            {sortedContributors.length > 0 ? (
              <div className="mt-4 space-y-3.5">
                {sortedContributors.slice(0, 4).map((person, idx) => {
                  const valCents =
                    contribTab === 'PAID'
                      ? person.totalPaidCents
                      : person.totalOwedCents;
                  const widthPct = Math.max(
                    6,
                    Math.round((valCents / maxContribCents) * 100)
                  );

                  return (
                    <div key={person.personKey} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className={
                              'flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-extrabold ' +
                              (idx === 0
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-slate-100 text-slate-600')
                            }
                          >
                            {idx + 1}
                          </span>
                          <span className="truncate font-bold text-slate-900">
                            {person.displayName}
                          </span>
                        </div>
                        <span className="shrink-0 font-extrabold text-slate-800">
                          {formatCurrency(valCents, currency)}
                        </span>
                      </div>

                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          style={{ width: widthPct + '%' }}
                          className={
                            'h-full rounded-full transition-all duration-500 ' +
                            (person.isMe
                              ? 'bg-gradient-to-r from-emerald-500 to-teal-600'
                              : 'bg-slate-800')
                          }
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="my-4 flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-5 py-6 text-center">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white shadow-2xs">
                  <Users className="h-5 w-5 text-slate-400" />
                </div>
                <p className="mt-3 text-xs font-bold text-slate-800">
                  No contributor rankings yet
                </p>
                <p className="mt-1 max-w-[230px] text-[11px] leading-relaxed text-slate-500">
                  Log expenses in any group to see who fronts the most bills across your squads.
                </p>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
            <span className="whitespace-nowrap">
              {sortedContributors.length} active participants
            </span>
            <Link
              href="/dashboard/activity"
              className="whitespace-nowrap font-bold text-emerald-700 hover:text-emerald-900"
            >
              AI Spend Digest →
            </Link>
          </div>
        </div>

        {/* ==================== CARD 3: FINTECH HEALTH GAUGE ==================== */}
        <div className="relative flex min-h-[340px] min-w-0 w-full flex-col justify-between overflow-hidden rounded-2xl border border-slate-800 bg-gradient-to-b from-[#08101c] via-[#0c1929] to-[#072620] p-5 text-white shadow-md md:col-span-2 xl:col-span-1">
          <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-emerald-500/20 blur-2xl" />

          <div className="relative flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-300">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>FinTech Health</span>
            </span>
            <Flame className="h-4 w-4 shrink-0 text-amber-400" />
          </div>

          {/* Centered Radial Score Ring */}
          <div className="relative my-2 flex flex-col items-center justify-center text-center">
            <div className="relative flex h-24 w-24 items-center justify-center">
              <svg className="h-24 w-24 -rotate-90" viewBox="0 0 84 84">
                <circle
                  cx="42"
                  cy="42"
                  r="36"
                  fill="none"
                  stroke="rgba(255,255,255,0.1)"
                  strokeWidth="7"
                />
                <circle
                  cx="42"
                  cy="42"
                  r="36"
                  fill="none"
                  stroke="#34d399"
                  strokeWidth="7"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeDashoffset}
                  className="transition-all duration-700"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-2xl font-extrabold text-white">
                  {loading ? '••' : healthScore}
                </span>
                <span className="text-[9px] font-semibold uppercase tracking-widest text-emerald-300">
                  / 100
                </span>
              </div>
            </div>

            <p className="mt-2.5 text-sm font-extrabold text-white">
              {active?.healthLabel || 'Prime Standing'}
            </p>
            <p className="mt-1 max-w-[220px] text-[11px] leading-relaxed text-slate-400">
              Based on debt-to-share ratio & settlement velocity
            </p>
          </div>

          <div className="relative space-y-2.5 border-t border-white/10 pt-3">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 text-slate-300">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                <span>Settlements</span>
              </span>
              <span className="font-bold text-white">
                {active?.settlementCount || 0} recorded
              </span>
            </div>
            <Link
              href="/dashboard/activity"
              className="flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-emerald-400 px-3 py-2.5 text-xs font-extrabold text-slate-950 transition hover:bg-emerald-300"
            >
              <Activity className="h-3.5 w-3.5 shrink-0" />
              <span>Open AI Financial Pulse</span>
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
