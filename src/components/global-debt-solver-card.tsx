'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FlaskConical,
  Ghost,
  GitMerge,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import { formatCurrency } from '@/lib/finance/simplify-debts';
import {
  CurrencyGlobalGraph,
  GhostNettingLoop,
  GlobalTransfer,
} from '@/lib/finance/global-debt-solver';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

async function parseJsonSafe(res: Response) {
  const raw = await res.text();
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    return { error: raw || `Request failed (${res.status})` };
  }
}

const DEMO_SIMULATION_GRAPH: CurrencyGlobalGraph = {
  currency: 'INR',
  rawTransferCount: 3,
  simplifiedTransferCount: 0,
  transfersEliminated: 3,
  totalVolumeCents: 0,
  ghostDissolvableCents: 450000,
  ghostLoops: [
    {
      id: 'sim-tri-1',
      type: 'TRIANGULAR_CYCLE',
      dissolvableCents: 150000,
      currency: 'INR',
      involvesCurrentUser: true,
      hops: [
        {
          groupId: 'sim-g1',
          groupName: 'Goa Trip',
          fromKey: 'you',
          fromName: 'Koushi (You)',
          toKey: 'rahul',
          toName: 'Rahul',
          edgeCents: 150000,
        },
        {
          groupId: 'sim-g2',
          groupName: 'Office Lunch',
          fromKey: 'rahul',
          fromName: 'Rahul',
          toKey: 'priya',
          toName: 'Priya',
          edgeCents: 150000,
        },
        {
          groupId: 'sim-g3',
          groupName: 'Flatmates',
          fromKey: 'priya',
          fromName: 'Priya',
          toKey: 'you',
          toName: 'Koushi (You)',
          edgeCents: 150000,
        },
      ],
    },
  ],
  transfers: [],
  people: [],
};

export function GlobalDebtSolverCard() {
  const router = useRouter();
  const [graphs, setGraphs] = useState<CurrencyGlobalGraph[]>([]);
  const [selectedCurrency, setSelectedCurrency] = useState<string>('INR');
  const [loading, setLoading] = useState<boolean>(true);
  const [settlingId, setSettlingId] = useState<string | null>(null);
  const [dissolvingLoopId, setDissolvingLoopId] = useState<string | null>(null);
  const [showBreakdown, setShowBreakdown] = useState<boolean>(false);
  const [isSimulating, setIsSimulating] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const fetchGlobalGraph = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/global-debts', { cache: 'no-store' });
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        throw new Error(data?.error || 'Could not load global debt graph.');
      }
      const list: CurrencyGlobalGraph[] = data.graphs || [];
      setGraphs(list);
      if (list.length > 0 && !list.some((g) => g.currency === selectedCurrency)) {
        setSelectedCurrency(list[0].currency);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load Ghost Netting engine.');
    } finally {
      setLoading(false);
    }
  }, [selectedCurrency]);

  useEffect(() => {
    fetchGlobalGraph();
  }, [fetchGlobalGraph]);

  async function handleDissolveLoops(loop?: GhostNettingLoop) {
    if (isSimulating) {
      setDissolvingLoopId(loop ? loop.id : 'ALL');
      setTimeout(() => {
        setDissolvingLoopId(null);
        setIsSimulating(false);
        setSuccessMsg(
          'Simulated Ghost Loop dissolved! ₹4,500.00 across Goa Trip, Office Lunch & Flatmates canceled with ₹0 bank transfers.'
        );
      }, 450);
      return;
    }

    if (!activeGraph) return;
    setError(null);
    setSuccessMsg(null);
    setDissolvingLoopId(loop ? loop.id : 'ALL');

    try {
      const res = await fetch('/api/global-debts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'DISSOLVE_GHOST_LOOPS',
          currency: activeGraph.currency,
          loopId: loop?.id,
        }),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        throw new Error(data?.error || 'Failed to dissolve ghost loops.');
      }
      setSuccessMsg(
        loop
          ? `Ghost Loop dissolved! ${formatCurrency(loop.dissolvableCents, loop.currency)} canceled across ${loop.hops.length} ledgers with ₹0 bank transfers.`
          : `Dissolved ${data.dissolvedCount || activeGraph.ghostLoops.length} cross-ledger Ghost Loop(s) with zero cash transfers.`
      );
      await fetchGlobalGraph();
      router.refresh();
    } catch (err: any) {
      setError(err?.message || 'Could not dissolve ghost loops.');
    } finally {
      setDissolvingLoopId(null);
    }
  }

  async function handleGlobalSettle(transfer: GlobalTransfer) {
    setError(null);
    setSuccessMsg(null);
    setSettlingId(transfer.id);

    try {
      const res = await fetch('/api/global-debts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fromKey: transfer.fromKey,
          toKey: transfer.toKey,
          amountCents: transfer.amountCents,
          currency: transfer.currency,
        }),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        throw new Error(data?.error || 'Global settlement failed.');
      }
      setSuccessMsg(
        'Settled ' +
          formatCurrency(transfer.amountCents, transfer.currency) +
          ' between ' +
          transfer.fromName +
          ' and ' +
          transfer.toName +
          ' across all shared ledgers.'
      );
      await fetchGlobalGraph();
      router.refresh();
    } catch (err: any) {
      setError(err?.message || 'Could not complete global settlement.');
    } finally {
      setSettlingId(null);
    }
  }

  const liveGraph =
    graphs.find((g) => g.currency === selectedCurrency) || graphs[0] || null;
  const activeGraph = isSimulating ? DEMO_SIMULATION_GRAPH : liveGraph;
  const hasGhostLoops = Boolean(activeGraph && activeGraph.ghostLoops.length > 0);

  return (
    <Card className="mb-8 overflow-hidden rounded-3xl border border-slate-200/80 bg-white/95 shadow-[0_8px_30px_-6px_rgba(15,23,42,0.08),0_1px_3px_rgba(15,23,42,0.04)] backdrop-blur-md">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-5">
        <div>
          <div className="mb-1.5 flex flex-wrap items-center gap-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900 text-emerald-400">
              <Ghost className="h-4 w-4" />
            </span>
            <CardTitle className="text-lg font-bold tracking-tight text-slate-900">
              Predictive Cross-Ledger Ghost Netting
            </CardTitle>
            {isSimulating ? (
              <Badge className="gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 border border-amber-300">
                <FlaskConical className="h-3 w-3" />
                Simulation Preview
              </Badge>
            ) : hasGhostLoops ? (
              <Badge className="gap-1 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                <Zap className="h-3 w-3" />
                {activeGraph!.ghostLoops.length} Ghost Loop
                {activeGraph!.ghostLoops.length === 1 ? '' : 's'} Detected
              </Badge>
            ) : (
              <Badge className="gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                <ShieldCheck className="h-3 w-3" />
                Graph Engine Active
              </Badge>
            )}
          </div>
          <CardDescription className="text-xs text-slate-500 sm:text-sm">
            Continuously scans across all groups &amp; 1-on-1 friend ledgers to detect closed debt triangles and cancel them with ₹0 bank transfers.
          </CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isSimulating && graphs.length > 1 && (
            <div className="flex rounded-xl border border-slate-200 bg-slate-50 p-0.5">
              {graphs.map((g) => (
                <button
                  key={g.currency}
                  type="button"
                  onClick={() => setSelectedCurrency(g.currency)}
                  className={
                    'rounded-lg px-2.5 py-1 text-xs font-semibold transition ' +
                    (g.currency === activeGraph?.currency
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900')
                  }
                >
                  {g.currency}
                </button>
              ))}
            </div>
          )}

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setSuccessMsg(null);
              setError(null);
              setIsSimulating((v) => !v);
            }}
            className="gap-1.5 rounded-xl border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            <FlaskConical className="h-3.5 w-3.5 text-emerald-600" />
            {isSimulating ? 'Exit Simulation' : 'Simulate Ghost Loop'}
          </Button>

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setIsSimulating(false);
              fetchGlobalGraph();
            }}
            disabled={loading}
            className="gap-1.5 rounded-xl border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={'h-3.5 w-3.5 ' + (loading ? 'animate-spin' : '')} />
            Scan Ledgers
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-5 pt-5">
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
            {error}
          </div>
        )}

        {successMsg && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-900">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>{successMsg}</span>
          </div>
        )}

        {loading && !activeGraph ? (
          <div className="flex items-center justify-center gap-2 py-6 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
            Running multi-ledger cycle detection...
          </div>
        ) : !activeGraph || (activeGraph.people.length === 0 && !isSimulating) ? (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200/80 bg-slate-50/70 px-5 py-4">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-700">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-900">
                  All Cross-Group Graphs Clear (0 Open Cycles)
                </p>
                <p className="text-xs text-slate-500">
                  As soon as overlapping debts form across two or more groups or friends, Ghost Netting will surface them here for ₹0 auto-clearing.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsSimulating(true)}
              className="rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800"
            >
              Preview 3-Group Triangle →
            </button>
          </div>
        ) : (
          <>
            {/* Telemetry Strip */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 px-4 py-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Isolated Group Transfers
                </p>
                <p className="mt-1 text-xl font-extrabold text-slate-800">
                  {activeGraph.rawTransferCount}
                </p>
              </div>
              <div className="rounded-2xl border border-emerald-200/90 bg-emerald-50/60 px-4 py-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-800">
                  Ghost-Netted Transfers
                </p>
                <p className="mt-1 text-xl font-extrabold text-emerald-950">
                  {activeGraph.simplifiedTransferCount}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-slate-900 px-4 py-3 text-white">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Zero-Cash Loop Volume
                </p>
                <p className="mt-1 text-xl font-extrabold text-emerald-400">
                  {formatCurrency(activeGraph.ghostDissolvableCents, activeGraph.currency)}
                </p>
              </div>
            </div>

            {/* Active Cross-Ledger Ghost Loops Banner */}
            {hasGhostLoops && (
              <div
                style={{
                  background:
                    'radial-gradient(circle at 92% 15%, rgba(16, 185, 129, 0.22) 0%, transparent 50%), linear-gradient(135deg, #090D16 0%, #111827 60%, #070B12 100%)',
                }}
                className="rounded-2xl border border-slate-800 p-4 text-white shadow-md sm:p-5"
              >
                <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                      Closed Debt Loop Ready to Dissolve
                    </p>
                    <p className="mt-0.5 text-xs text-slate-300">
                      These cross-group debts cancel each other out completely—no UPI or bank payment needed.
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    disabled={dissolvingLoopId !== null}
                    onClick={() => handleDissolveLoops()}
                    className="gap-1.5 rounded-xl bg-emerald-500 font-bold text-slate-950 hover:bg-emerald-400"
                  >
                    {dissolvingLoopId === 'ALL' ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Dissolving...
                      </>
                    ) : (
                      <>
                        <Zap className="h-3.5 w-3.5" /> Auto-Dissolve All (₹0 Cash)
                      </>
                    )}
                  </Button>
                </div>

                <div className="space-y-2.5">
                  {activeGraph.ghostLoops.map((loop) => (
                    <div
                      key={loop.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5"
                    >
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        {loop.hops.map((hop, idx) => (
                          <span key={idx} className="inline-flex items-center gap-1.5">
                            <span className="font-bold text-white">{hop.fromName}</span>
                            <span className="text-slate-400">→</span>
                            <span className="font-bold text-emerald-300">{hop.toName}</span>
                            <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-slate-300">
                              {hop.groupName}
                            </span>
                            {idx < loop.hops.length - 1 && (
                              <span className="mx-1 text-slate-500">•</span>
                            )}
                          </span>
                        ))}
                      </div>

                      <div className="flex items-center gap-2.5">
                        <span className="text-xs font-extrabold text-emerald-400">
                          {formatCurrency(loop.dissolvableCents, loop.currency)}/leg
                        </span>
                        <button
                          type="button"
                          disabled={dissolvingLoopId !== null}
                          onClick={() => handleDissolveLoops(loop)}
                          className="rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-300 transition hover:bg-emerald-500/25 disabled:opacity-50"
                        >
                          {dissolvingLoopId === loop.id ? 'Clearing...' : 'Dissolve Loop'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Residual Simplified Global Transfers */}
            {activeGraph.transfers.length === 0 ? (
              <div className="flex items-center justify-center gap-2 rounded-2xl border border-emerald-200/80 bg-emerald-50/50 py-3.5 text-xs font-semibold text-emerald-900">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Zero residual transfers remaining across all groups &amp; friends.
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Minimum Residual Settlement Vectors
                </p>
                {activeGraph.transfers.map((t) => (
                  <div
                    key={t.id}
                    className={
                      'flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 transition ' +
                      (t.direction === 'YOU_PAY'
                        ? 'border-rose-200/90 bg-rose-50/40'
                        : t.direction === 'YOU_RECEIVE'
                        ? 'border-emerald-200/90 bg-emerald-50/40'
                        : 'border-slate-200 bg-white')
                    }
                  >
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-bold text-slate-900">
                        {t.direction === 'YOU_PAY' ? 'You' : t.fromName}
                      </span>
                      <span className="text-xs text-slate-500">pays</span>
                      <span className="font-bold text-slate-900">
                        {t.direction === 'YOU_RECEIVE' ? 'You' : t.toName}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                      <span className="text-base font-extrabold text-slate-950">
                        {formatCurrency(t.amountCents, t.currency)}
                      </span>
                    </div>

                    {t.involvesCurrentUser ? (
                      <Button
                        type="button"
                        size="sm"
                        disabled={settlingId === t.id}
                        onClick={() => handleGlobalSettle(t)}
                        className="gap-1.5 rounded-xl bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800"
                      >
                        {settlingId === t.id ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Settling...
                          </>
                        ) : (
                          <>
                            <GitMerge className="h-3.5 w-3.5 text-emerald-400" /> Settle Globally
                          </>
                        )}
                      </Button>
                    ) : (
                      <Badge variant="outline" className="text-xs text-slate-500">
                        Peer Vector
                      </Badge>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Toggle Cross-Group Position Breakdown */}
            {activeGraph.people.length > 0 && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setShowBreakdown((v) => !v)}
                  className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 transition hover:text-slate-950"
                >
                  {showBreakdown ? (
                    <>
                      <ChevronUp className="h-3.5 w-3.5" /> Hide Cross-Ledger Node Positions
                    </>
                  ) : (
                    <>
                      <ChevronDown className="h-3.5 w-3.5" /> Inspect Cross-Ledger Node Positions (
                      {activeGraph.people.length} members)
                    </>
                  )}
                </button>

                {showBreakdown && (
                  <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                    {activeGraph.people.map((person) => (
                      <div
                        key={person.personKey}
                        className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3.5 text-xs"
                      >
                        <div className="mb-2 flex items-center justify-between border-b border-slate-200/70 pb-1.5">
                          <span className="font-bold text-slate-900">
                            {person.isCurrentUser ? person.displayName + ' (You)' : person.displayName}
                          </span>
                          <span
                            className={
                              'font-extrabold ' +
                              (person.netCents > 0
                                ? 'text-emerald-600'
                                : person.netCents < 0
                                ? 'text-rose-600'
                                : 'text-slate-500')
                            }
                          >
                            {person.netCents > 0 ? '+' : ''}
                            {formatCurrency(person.netCents, activeGraph.currency)}
                          </span>
                        </div>
                        <div className="space-y-1">
                          {person.groupPositions.map((gp) => (
                            <div
                              key={gp.groupId}
                              className="flex items-center justify-between text-[11px] text-slate-600"
                            >
                              <span className="truncate pr-2">{gp.groupName}</span>
                              <span
                                className={
                                  'font-semibold ' +
                                  (gp.netCents > 0 ? 'text-emerald-700' : 'text-rose-700')
                                }
                              >
                                {gp.netCents > 0 ? '+' : ''}
                                {formatCurrency(gp.netCents, activeGraph.currency)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
