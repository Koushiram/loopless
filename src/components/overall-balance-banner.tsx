'use client';

import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
  PieChart,
  RotateCw,
  ShieldCheck,
  Sparkles,
  Wallet,
  Wifi,
  X,
} from 'lucide-react';
import { formatCurrency } from '@/lib/finance/simplify-debts';
import { CurrencyGlobalGraph } from '@/lib/finance/global-debt-solver';
interface CurrencySpendSummary {
  currency: string;
  totalSpendCents?: number;
  totalGroupSpendCents: number;
  myTotalShareCents: number;
  expenseCount: number;
  categories: {
    category: string;
    totalCents: number;
    myShareCents: number;
    percentage: number;
    color: string;
    count?: number;
  }[];
}
import { LoopLessMark } from '@/components/loopless-logo';

const BLACK_METAL_SURFACE: CSSProperties = {
  backgroundColor: '#080a0e',
  backgroundImage: [
    'linear-gradient(135deg, rgba(255, 255, 255, 0.14) 0%, rgba(255, 255, 255, 0.03) 34%, rgba(0, 0, 0, 0.55) 68%, rgba(16, 185, 129, 0.16) 100%)',
    'repeating-linear-gradient(90deg, rgba(255, 255, 255, 0.032) 0px, rgba(255, 255, 255, 0.032) 1px, rgba(0, 0, 0, 0.24) 1px, rgba(0, 0, 0, 0.24) 3px)',
    'radial-gradient(circle at 20% 15%, rgba(255, 255, 255, 0.12), transparent 50%)',
  ].join(', '),
  boxShadow:
    '0 24px 48px -14px rgba(0, 0, 0, 0.85), inset 0 1px 0 0 rgba(255, 255, 255, 0.24), inset 0 -1px 0 0 rgba(255, 255, 255, 0.08)',
  borderColor: 'rgba(255, 255, 255, 0.18)',
  color: '#ffffff',
};

function formatLoopLessMemberId(rawId?: string): string {
  const cleaned = String(rawId || '')
    .replace(/^uid:/i, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();
  if (!cleaned) return 'LL-MEMBER';
  return 'LL-' + cleaned.slice(0, 8);
}

function TitaniumEmvChip({
  width = 44,
  height = 33,
  idSuffix = 'sm',
}: {
  width?: number;
  height?: number;
  idSuffix?: string;
}) {
  const gradId = 'titaniumChipGrad_' + idSuffix;
  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 46 34"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="rounded-md shadow-[inset_0_1px_1px_rgba(255,255,255,0.65),0_2px_6px_rgba(0,0,0,0.55)]"
    >
      <defs>
        <linearGradient
          id={gradId}
          x1="0"
          y1="0"
          x2="46"
          y2="34"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#F8FAFC" />
          <stop offset="45%" stopColor="#CBD5E1" />
          <stop offset="75%" stopColor="#94A3B8" />
          <stop offset="100%" stopColor="#E2E8F0" />
        </linearGradient>
      </defs>
      <rect width="46" height="34" rx="6" fill={'url(#' + gradId + ')'} />
      <path
        d="M15 0V34M31 0V34M0 11H15M31 11H46M0 23H15M31 23H46M15 17H31"
        stroke="#334155"
        strokeOpacity="0.55"
        strokeWidth="1.2"
      />
      <rect
        x="15"
        y="9"
        width="16"
        height="16"
        rx="3"
        stroke="#334155"
        strokeOpacity="0.65"
        strokeWidth="1.2"
      />
    </svg>
  );
}

export function OverallBalanceBanner({
  scope = 'ALL',
  accountName = '',
  accountId = '',
}: {
  scope?: 'ALL' | 'GROUPS' | 'FRIENDS';
  accountName?: string;
  accountId?: string;
}) {
  const [graphs, setGraphs] = useState<CurrencyGlobalGraph[]>([]);
  const [spendSummaries, setSpendSummaries] = useState<CurrencySpendSummary[]>([]);
  const [selectedCurrency, setSelectedCurrency] = useState<string>('INR');
  const [userName, setUserName] = useState<string>(accountName);
  const [memberId, setMemberId] = useState<string>(
    accountId ? formatLoopLessMemberId(accountId) : 'LL-MEMBER'
  );

  useEffect(() => {
    if (accountName) setUserName(accountName);
  }, [accountName]);

  useEffect(() => {
    if (accountId) setMemberId(formatLoopLessMemberId(accountId));
  }, [accountId]);
  const [copiedId, setCopiedId] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);

  const [expanded, setExpanded] = useState<boolean>(false);
  const [flipped, setFlipped] = useState<boolean>(false);

  const loadBalances = useCallback(async (signal?: AbortSignal) => {
    try {
      const [debtsRes, spendRes] = await Promise.all([
        fetch('/api/global-debts', { cache: 'no-store', signal }),
        fetch('/api/category-spend', { cache: 'no-store', signal }),
      ]);

      if (debtsRes.ok) {
        const _raw_data = await debtsRes.text();
      let data: any = {};
      try {
        data = _raw_data ? JSON.parse(_raw_data) : {};
      } catch {
        throw new Error(
          debtsRes.ok
            ? 'Received an invalid format from the AI Digest service.'
            : 'AI Digest request failed (' + debtsRes.status + '): ' + ''
        );
      }
        const list: CurrencyGlobalGraph[] = data.graphs || [];
        setGraphs(list);
        if (data.currentUserName && !/^loopless member$/i.test(String(data.currentUserName).trim())) {
          setUserName(String(data.currentUserName));
        }
        if (data.currentUserId || data.currentUserKey) {
          setMemberId(
            formatLoopLessMemberId(data.currentUserId || data.currentUserKey)
          );
        }
        if (list.length > 0) {
          setSelectedCurrency((prev) =>
            list.some((g) => g.currency === prev) ? prev : list[0].currency
          );
        }
      }

      if (spendRes.ok) {
        const _raw_spendData = await spendRes.text();
      let spendData: any = {};
      try {
        spendData = _raw_spendData ? JSON.parse(_raw_spendData) : {};
      } catch {
        throw new Error(
          spendRes.ok
            ? 'Received an invalid format from the AI Digest service.'
            : 'AI Digest request failed (' + spendRes.status + '): ' + ''
        );
      }
        setSpendSummaries(spendData.summaries || []);
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        // Ignore transient network errors
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadBalances(controller.signal);
    const onFocus = () => loadBalances();
    window.addEventListener('focus', onFocus);
    return () => {
      controller.abort();
      window.removeEventListener('focus', onFocus);
    };
  }, [loadBalances]);

  useEffect(() => {
    if (!expanded) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setExpanded(false);
        setFlipped(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [expanded]);

  function handleCopyMemberId(e: React.MouseEvent) {
    e.stopPropagation();
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(memberId).catch(() => {});
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1800);
    }
  }

  function handleOpenExpandedAndFlip() {
    setExpanded(true);
    setTimeout(() => {
      setFlipped(true);
    }, 80);
  }

  function handleCloseExpanded() {
    setFlipped(false);
    setExpanded(false);
  }

  const activeGraph =
    graphs.find((g) => g.currency === selectedCurrency) || graphs[0] || null;
  const currency = activeGraph?.currency || 'INR';

  const activeSpend =
    spendSummaries.find((s) => s.currency === currency) ||
    spendSummaries[0] ||
    null;

  const me = activeGraph?.people.find((p) => p.isCurrentUser) || null;
  const positions = me?.groupPositions || [];

  const scopedPositions =
    scope === 'ALL'
      ? positions
      : positions.filter((gp) => (scope === 'GROUPS' ? !gp.isDm : gp.isDm));

  const scopedOweCents = scopedPositions
    .filter((gp) => gp.netCents < 0)
    .reduce((sum, gp) => sum + -gp.netCents, 0);

  const scopedReceiveCents = scopedPositions
    .filter((gp) => gp.netCents > 0)
    .reduce((sum, gp) => sum + gp.netCents, 0);

  const overallOweCents = positions
    .filter((gp) => gp.netCents < 0)
    .reduce((sum, gp) => sum + -gp.netCents, 0);

  const overallReceiveCents = positions
    .filter((gp) => gp.netCents > 0)
    .reduce((sum, gp) => sum + gp.netCents, 0);

  const overallNetCents = overallReceiveCents - overallOweCents;

  const cleanDisplayName = (
    accountName ||
    userName ||
    me?.displayName ||
    'Account Holder'
  )
    .replace(/\s*\(you\)\s*$/i, '')
    .trim();

  const cardHolderName = cleanDisplayName.toUpperCase();

  const primaryLabel =
    overallOweCents > 0
      ? 'OVERALL TO PAY'
      : overallReceiveCents > 0
      ? 'OVERALL OWED'
      : 'NET BALANCE';

  const primaryAmountCents =
    overallOweCents > 0
      ? overallOweCents
      : overallReceiveCents > 0
      ? overallReceiveCents
      : 0;

  return (
    <>
      <div className="mb-8 grid items-stretch gap-5 lg:grid-cols-12">
        {/* LEFT: Anodized Black Brushed-Metal LoopLess ATM Card */}
        <div
          role="button"
          tabIndex={0}
          onClick={handleOpenExpandedAndFlip}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              handleOpenExpandedAndFlip();
            }
          }}
          style={BLACK_METAL_SURFACE}
          title="Click card to expand and flip for category spend breakdown"
          className="group relative cursor-pointer overflow-hidden rounded-2xl border p-5 text-white transition-all duration-300 hover:-translate-y-0.5 lg:col-span-5"
        >
          {/* Ambient Emerald Rim Glow */}
          <div className="pointer-events-none absolute left-1/2 top-1/2 h-36 w-36 -translate-x-1/2 -translate-y-1/2 rounded-full bg-emerald-500/15 blur-2xl transition-opacity group-hover:bg-emerald-400/25" />

          <div className="relative flex h-full flex-col justify-between gap-4">
            {/* Top Row: Monochrome Corner Emblem + Tier Tag + Contactless Waves */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <LoopLessMark size={20} variant="mono" />
                <span className="rounded-full border border-white/15 bg-white/5 px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.2em] text-slate-300">
                  {scope === 'ALL'
                    ? 'Black Metal Ledger'
                    : scope === 'GROUPS'
                    ? 'Groups Card'
                    : 'Friends Card'}
                </span>
              </div>

              <div className="flex items-center gap-2">
                {graphs.length > 1 && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="flex rounded-lg border border-white/15 bg-white/5 p-0.5 backdrop-blur-xs"
                  >
                    {graphs.map((g) => (
                      <button
                        key={g.currency}
                        type="button"
                        onClick={() => setSelectedCurrency(g.currency)}
                        className={
                          'rounded-md px-2 py-0.5 text-[10px] font-bold transition ' +
                          (g.currency === currency
                            ? 'bg-emerald-400 text-slate-950'
                            : 'text-slate-300 hover:text-white')
                        }
                      >
                        {g.currency}
                      </button>
                    ))}
                  </div>
                )}
                <Wifi className="h-4 w-4 rotate-90 text-slate-400" />
              </div>
            </div>

            {/* Centerpiece: Silver EMV Chip (Left) + 3D Emerald LoopLess Emblem (Center) + Live Balance (Right) */}
            <div className="my-1 grid grid-cols-12 items-center gap-2">
              <div className="col-span-3 flex items-center justify-start">
                <TitaniumEmvChip width={44} height={33} idSuffix="cardSm" />
              </div>

              <div className="col-span-5 flex flex-col items-center justify-center text-center">
                <LoopLessMark
                  size={54}
                  variant="emerald"
                  className="transition-transform duration-300 group-hover:scale-105"
                />
                <span className="mt-1 text-base font-extrabold tracking-tight text-white">
                  Loop<span className="font-black text-emerald-300">Less</span>
                </span>
              </div>

              <div className="col-span-4 flex flex-col items-end text-right">
                <span className="text-[9px] font-bold uppercase tracking-[0.16em] text-slate-400">
                  {primaryLabel}
                </span>
                <span
                  className={
                    'mt-0.5 text-xl font-extrabold tracking-tight sm:text-2xl ' +
                    (overallOweCents > 0
                      ? 'text-rose-300'
                      : overallReceiveCents > 0
                      ? 'text-emerald-300'
                      : 'text-white')
                  }
                >
                  {loading ? '•••' : formatCurrency(primaryAmountCents, currency)}
                </span>
                {!loading && overallOweCents === 0 && overallReceiveCents === 0 ? (
                  <span className="mt-1 inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2 py-0.5 text-[9px] font-bold text-emerald-300">
                    <Sparkles className="h-2.5 w-2.5" /> Settled
                  </span>
                ) : (
                  <span className="mt-1 text-[10px] font-semibold text-slate-400">
                    {overallOweCents > 0
                      ? 'Owed: ' + formatCurrency(overallReceiveCents, currency)
                      : 'To Pay: ' + formatCurrency(overallOweCents, currency)}
                  </span>
                )}
              </div>
            </div>

            {/* Bottom Row: Embossed Member ID + Cardholder Name + Flip Hint */}
            <div className="flex items-end justify-between border-t border-white/10 pt-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-[9px] font-semibold uppercase tracking-[0.18em] text-slate-400">
                    Member ID
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyMemberId}
                    title="Copy LoopLess Member ID"
                    className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-white/5 px-2 py-0.5 font-mono text-[11px] font-bold tracking-widest text-slate-200 transition hover:bg-white/10"
                  >
                    <span>{loading && memberId === 'LL-MEMBER' ? 'LL-••••••••' : memberId}</span>
                    {copiedId ? (
                      <Check className="h-3 w-3 text-emerald-400" />
                    ) : (
                      <Copy className="h-3 w-3 text-slate-400" />
                    )}
                  </button>
                </div>
                <p className="text-[11px] font-bold tracking-[0.18em] text-slate-200">
                  {cardHolderName}
                </p>
              </div>

              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-1 text-[10px] font-bold text-emerald-300 transition group-hover:bg-emerald-400 group-hover:text-slate-950">
                <RotateCw className="h-2.5 w-2.5" /> Tap to flip
              </span>
            </div>
          </div>
        </div>

        {/* RIGHT: Compact FinTech Command Deck */}
        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              <span>
                {scope === 'ALL'
                  ? 'Live Global & Ledger Position'
                  : scope === 'GROUPS'
                  ? 'Live Group & Global Position'
                  : 'Live Friend & Global Position'}
              </span>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
              <span
                className={
                  'h-1.5 w-1.5 rounded-full ' +
                  (overallOweCents > 0 ? 'bg-rose-500' : 'bg-emerald-500')
                }
              />
              {overallOweCents > 0 || overallReceiveCents > 0
                ? 'Active balance across ledgers'
                : 'All ledgers balanced'}
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-rose-200/70 bg-gradient-to-b from-rose-50/70 to-white p-3.5">
              <div className="flex items-center justify-between text-xs font-semibold text-rose-800">
                <span>You Owe / To Pay</span>
                <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-rose-100 text-rose-600">
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </span>
              </div>
              <p className="mt-1.5 text-2xl font-extrabold tracking-tight text-rose-700">
                {formatCurrency(overallOweCents, currency)}
              </p>
              <p className="mt-0.5 text-[11px] text-rose-700/80">
                {scope === 'ALL'
                  ? 'Across all groups & friends'
                  : scope === 'GROUPS'
                  ? 'In Groups: ' + formatCurrency(scopedOweCents, currency)
                  : 'With Friends: ' + formatCurrency(scopedOweCents, currency)}
              </p>
            </div>

            <div className="rounded-xl border border-emerald-200/70 bg-gradient-to-b from-emerald-50/70 to-white p-3.5">
              <div className="flex items-center justify-between text-xs font-semibold text-emerald-800">
                <span>Owed to You</span>
                <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-100 text-emerald-600">
                  <ArrowDownLeft className="h-3.5 w-3.5" />
                </span>
              </div>
              <p className="mt-1.5 text-2xl font-extrabold tracking-tight text-emerald-700">
                {formatCurrency(overallReceiveCents, currency)}
              </p>
              <p className="mt-0.5 text-[11px] text-emerald-700/80">
                {scope === 'ALL'
                  ? 'Across all groups & friends'
                  : scope === 'GROUPS'
                  ? 'In Groups: ' + formatCurrency(scopedReceiveCents, currency)
                  : 'From Friends: ' + formatCurrency(scopedReceiveCents, currency)}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200/90 bg-gradient-to-b from-slate-50/90 to-white p-3.5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                <span>Net Position</span>
                <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-slate-200/70 text-slate-700">
                  <Wallet className="h-3.5 w-3.5" />
                </span>
              </div>
              <p
                className={
                  'mt-1.5 text-2xl font-extrabold tracking-tight ' +
                  (overallNetCents > 0
                    ? 'text-emerald-700'
                    : overallNetCents < 0
                    ? 'text-rose-700'
                    : 'text-slate-900')
                }
              >
                {overallNetCents > 0 ? '+' : ''}
                {formatCurrency(overallNetCents, currency)}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {overallNetCents < 0
                  ? 'Net payable'
                  : overallNetCents > 0
                  ? 'Net receivable'
                  : 'Zero net debt'}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5">
            {scopedPositions.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  {scope === 'ALL'
                    ? 'Active Ledgers:'
                    : scope === 'GROUPS'
                    ? 'Jump to Group:'
                    : 'Jump to Friend:'}
                </span>
                {scopedPositions.map((gp) => {
                  const href = gp.isDm
                    ? '/dashboard/friends'
                    : '/dashboard/groups/' + gp.groupId;
                  const youOwe = gp.netCents < 0;
                  return (
                    <Link
                      key={gp.groupId}
                      href={href}
                      className={
                        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition hover:shadow-2xs ' +
                        (youOwe
                          ? 'border-rose-200 bg-white text-rose-900 hover:bg-rose-50'
                          : 'border-emerald-200 bg-white text-emerald-900 hover:bg-emerald-50')
                      }
                    >
                      <span>{gp.groupName}</span>
                      <span
                        className={
                          'rounded-full px-1.5 py-0.5 text-[10px] font-bold text-white ' +
                          (youOwe ? 'bg-rose-600' : 'bg-emerald-600')
                        }
                      >
                        {youOwe
                          ? 'Pay ' + formatCurrency(-gp.netCents, currency)
                          : '+' + formatCurrency(gp.netCents, currency)}
                      </span>
                      <ChevronRight className="h-3 w-3 opacity-60" />
                    </Link>
                  );
                })}
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-1.5 font-medium text-slate-600">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  {scope === 'ALL'
                    ? 'All group & friend balances are settled. Click the ATM card for category spending.'
                    : scope === 'GROUPS'
                    ? 'All shared group balances are settled. Click the ATM card for category spending.'
                    : 'All 1-on-1 friend balances are settled. Click the ATM card for category spending.'}
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handleOpenExpandedAndFlip}
                    className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:text-emerald-900"
                  >
                    <PieChart className="h-3.5 w-3.5" /> Category Spend
                  </button>
                  <Link
                    href="/dashboard/activity"
                    className="inline-flex items-center gap-1 font-semibold text-slate-700 hover:text-slate-950"
                  >
                    <Activity className="h-3.5 w-3.5" /> AI Digest
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* EXPANDED 3D FLIPPING BLACK-METAL ATM CARD MODAL */}
      {expanded && (
        <div
          onClick={handleCloseExpanded}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-md transition-opacity"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl"
          >
            {/* Top Modal Controls */}
            <div className="mb-3 flex items-center justify-between text-white">
              <div className="flex items-center gap-2">
                <span className="rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-300">
                  {flipped
                    ? 'Card Back • All-Category Spend'
                    : 'Card Front • LoopLess Black Metal Card'}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setFlipped((f) => !f)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-white/20"
                >
                  <RotateCw className="h-3.5 w-3.5 text-emerald-300" />
                  {flipped ? 'Flip to Front' : 'Flip to Back'}
                </button>
                <button
                  type="button"
                  onClick={handleCloseExpanded}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white transition hover:bg-rose-500/80"
                  title="Close (Esc)"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* 3D Perspective Stage */}
            <div style={{ perspective: '1400px' }}>
              <div
                style={{
                  transformStyle: 'preserve-3d',
                  transition: 'transform 0.7s cubic-bezier(0.22, 1, 0.36, 1)',
                  transform: flipped ? 'rotateY(180deg)' : 'rotateY(0deg)',
                }}
                className="relative min-h-[420px] w-full"
              >
                {/* ==================== ENLARGED FRONT FACE ==================== */}
                <div
                  style={{
                    ...BLACK_METAL_SURFACE,
                    backfaceVisibility: 'hidden',
                    WebkitBackfaceVisibility: 'hidden',
                  }}
                  onClick={() => setFlipped(true)}
                  className="absolute inset-0 flex cursor-pointer flex-col justify-between overflow-hidden rounded-3xl border p-7 text-white"
                >
                  <div className="pointer-events-none absolute left-1/2 top-1/2 h-56 w-56 -translate-x-1/2 -translate-y-1/2 rounded-full bg-emerald-500/15 blur-3xl" />

                  <div className="relative flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <LoopLessMark size={26} variant="mono" />
                      <span className="rounded-full border border-white/15 bg-white/5 px-3 py-0.5 text-xs font-bold uppercase tracking-[0.22em] text-slate-300">
                        Black Metal Ledger
                      </span>
                    </div>
                    <Wifi className="h-6 w-6 rotate-90 text-slate-400" />
                  </div>

                  {/* Centerpiece */}
                  <div className="relative my-2 grid grid-cols-12 items-center gap-4">
                    <div className="col-span-3 flex items-center justify-start">
                      <TitaniumEmvChip width={60} height={44} idSuffix="cardLg" />
                    </div>

                    <div className="col-span-5 flex flex-col items-center justify-center text-center">
                      <LoopLessMark size={84} variant="emerald" />
                      <span className="mt-2 text-2xl font-extrabold tracking-tight text-white">
                        Loop<span className="font-black text-emerald-300">Less</span>
                      </span>
                    </div>

                    <div className="col-span-4 flex flex-col items-end text-right">
                      <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-slate-400">
                        {primaryLabel}
                      </span>
                      <span
                        className={
                          'mt-1 text-4xl font-extrabold tracking-tight ' +
                          (overallOweCents > 0
                            ? 'text-rose-300'
                            : overallReceiveCents > 0
                            ? 'text-emerald-300'
                            : 'text-white')
                        }
                      >
                        {formatCurrency(primaryAmountCents, currency)}
                      </span>
                      <div className="mt-2 space-y-1 text-xs">
                        <p className="font-semibold text-rose-200">
                          To Pay: {formatCurrency(overallOweCents, currency)}
                        </p>
                        <p className="font-semibold text-emerald-200">
                          Owed: {formatCurrency(overallReceiveCents, currency)}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="relative flex items-end justify-between border-t border-white/10 pt-4">
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-400">
                          LoopLess Member ID
                        </span>
                        <span className="rounded-md border border-white/15 bg-white/5 px-2.5 py-0.5 font-mono text-xs font-bold tracking-widest text-slate-200">
                          {memberId}
                        </span>
                      </div>
                      <p className="text-sm font-bold tracking-[0.2em] text-slate-100">
                        {cardHolderName}
                      </p>
                    </div>

                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400 px-3.5 py-1.5 text-xs font-extrabold text-slate-950">
                      <RotateCw className="h-3.5 w-3.5" /> Flip to Category Spend
                    </span>
                  </div>
                </div>

                {/* ==================== ENLARGED BACK FACE (CATEGORY SPEND) ==================== */}
                <div
                  style={{
                    ...BLACK_METAL_SURFACE,
                    backfaceVisibility: 'hidden',
                    WebkitBackfaceVisibility: 'hidden',
                    transform: 'rotateY(180deg)',
                  }}
                  className="flex min-h-[420px] flex-col justify-between overflow-hidden rounded-3xl border text-white"
                >
                  {/* Magnetic Stripe */}
                  <div className="pt-5">
                    <div className="flex h-9 w-full items-center justify-between border-y border-white/10 bg-black/95 px-6">
                      <span className="font-mono text-[10px] tracking-[0.25em] text-slate-400">
                        LOOPLESS BLACK METAL LEDGER • {memberId}
                      </span>
                      <span className="text-[10px] font-bold text-emerald-400">
                        ALL-CATEGORY SPEND
                      </span>
                    </div>
                  </div>

                  {/* Category Spend Summary & Breakdown */}
                  <div className="flex-1 space-y-4 px-6 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">
                          Total Group & Shared Spend
                        </p>
                        <p className="mt-0.5 text-2xl font-extrabold text-white">
                          {formatCurrency(
                            activeSpend?.totalGroupSpendCents || 0,
                            currency
                          )}
                        </p>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-right">
                          <p className="text-[10px] uppercase tracking-wider text-slate-400">
                            Your Total Share
                          </p>
                          <p className="text-sm font-extrabold text-emerald-300">
                            {formatCurrency(
                              activeSpend?.myTotalShareCents || 0,
                              currency
                            )}
                          </p>
                        </div>
                        <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-right">
                          <p className="text-[10px] uppercase tracking-wider text-slate-400">
                            Bills Logged
                          </p>
                          <p className="text-sm font-extrabold text-sky-300">
                            {activeSpend?.expenseCount || 0}
                          </p>
                        </div>
                      </div>
                    </div>

                    {activeSpend && activeSpend.categories.length > 0 ? (
                      <>
                        <div className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full bg-white/10 p-0.5">
                          {activeSpend.categories.map((cat) => (
                            <div
                              key={cat.category}
                              style={{
                                width: Math.max(4, cat.percentage) + '%',
                                backgroundColor: cat.color,
                              }}
                              title={
                                cat.category +
                                ': ' +
                                formatCurrency(cat.totalCents, currency) +
                                ' (' +
                                cat.percentage +
                                '%)'
                              }
                              className="h-full rounded-full transition-all"
                            />
                          ))}
                        </div>

                        <div className="max-h-48 space-y-2 overflow-y-auto pr-1">
                          {activeSpend.categories.map((cat) => (
                            <div
                              key={cat.category}
                              className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5"
                            >
                              <div className="flex min-w-0 items-center gap-2.5">
                                <span
                                  style={{ backgroundColor: cat.color }}
                                  className="h-3 w-3 shrink-0 rounded-full"
                                />
                                <div className="min-w-0">
                                  <p className="truncate text-xs font-bold text-white">
                                    {cat.category}
                                  </p>
                                  <p className="text-[11px] text-slate-400">
                                    {cat.count} {cat.count === 1 ? 'bill' : 'bills'} • Your share:{' '}
                                    <span className="font-semibold text-slate-200">
                                      {formatCurrency(cat.myShareCents, currency)}
                                    </span>
                                  </p>
                                </div>
                              </div>

                              <div className="shrink-0 text-right">
                                <p className="text-xs font-extrabold text-white">
                                  {formatCurrency(cat.totalCents, currency)}
                                </p>
                                <p className="text-[10px] font-semibold text-emerald-300">
                                  {cat.percentage}%
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>
                      </>
                    ) : (
                      <div className="flex flex-col items-center justify-center rounded-2xl border border-white/10 bg-white/[0.03] py-8 text-center shadow-[0_2px_12px_-3px_rgba(15,23,42,0.06),0_1px_3px_rgba(15,23,42,0.03)]">
                        <PieChart className="h-7 w-7 text-emerald-400/80" />
                        <p className="mt-2 text-sm font-bold text-white">
                          No categorized expenses logged yet
                        </p>
                        <p className="mt-1 max-w-md text-xs text-slate-400">
                          Add or scan bills in any group or friend ledger—LoopLess automatically categorizes Food, Travel, Stay, Shopping, and Bills here.
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Back Card Footer */}
                  <div className="flex items-center justify-between border-t border-white/10 bg-black/40 px-6 py-3.5 text-xs">
                    <span className="font-mono text-[11px] text-slate-400">
                      AUTHORIZED HOLDER:{' '}
                      <strong className="text-slate-200">{cardHolderName}</strong>
                    </span>

                    <button
                      type="button"
                      onClick={() => setFlipped(false)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-300 transition hover:bg-emerald-500 hover:text-slate-950"
                    >
                      <RotateCw className="h-3 w-3" /> Flip to Front
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
