'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Check,
  Globe,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import {
  calculateEqualSplit,
  formatCurrency,
} from '@/lib/finance/simplify-debts';
import { saveExpenseAction } from '@/app/dashboard/actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

interface Member {
  id: string;
  invited_email: string;
  display_name: string;
}

const CURRENCIES = [
  { code: 'USD', label: 'USD ($) — US Dollar' },
  { code: 'EUR', label: 'EUR (€) — Euro' },
  { code: 'GBP', label: 'GBP (£) — British Pound' },
  { code: 'THB', label: 'THB (฿) — Thai Baht' },
  { code: 'AED', label: 'AED — UAE Dirham' },
  { code: 'SGD', label: 'SGD (S$) — Singapore Dollar' },
  { code: 'JPY', label: 'JPY (¥) — Japanese Yen' },
  { code: 'AUD', label: 'AUD (A$) — Australian Dollar' },
  { code: 'CAD', label: 'CAD (C$) — Canadian Dollar' },
  { code: 'CHF', label: 'CHF — Swiss Franc' },
  { code: 'MYR', label: 'MYR — Malaysian Ringgit' },
  { code: 'INR', label: 'INR (₹) — Indian Rupee' },
];

export function FxExpenseDialog({
  groupId,
  baseCurrency,
  members,
}: {
  groupId: string;
  baseCurrency: string;
  members: Member[];
}) {
  const normalizedBase = (baseCurrency || 'INR').toUpperCase();
  const defaultForeign = normalizedBase === 'USD' ? 'EUR' : 'USD';

  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [foreignCurrency, setForeignCurrency] = useState(defaultForeign);
  const [foreignAmountStr, setForeignAmountStr] = useState('');
  const [rateStr, setRateStr] = useState('');
  const [rateSource, setRateSource] = useState<string>('');
  const [fetchingRate, setFetchingRate] = useState(false);

  const [paidByMemberId, setPaidByMemberId] = useState(members[0]?.id || '');
  const [splitMode, setSplitMode] = useState<'EQUAL' | 'CUSTOM'>('EQUAL');
  const [includedMemberIds, setIncludedMemberIds] = useState<string[]>(() =>
    members.map((m) => m.id)
  );
  const [customForeignShares, setCustomForeignShares] = useState<
    Record<string, string>
  >({});

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchLiveRate = useCallback(
    async (fromCurr: string) => {
      setFetchingRate(true);
      try {
        const res = await fetch(
          '/api/fx-rates?from=' +
            encodeURIComponent(fromCurr) +
            '&to=' +
            encodeURIComponent(normalizedBase),
          { cache: 'no-store' }
        );
        const data = await res.json();
        if (res.ok && data?.rate) {
          setRateStr(String(data.rate));
          setRateSource(data.source || 'live');
        }
      } catch {
      } finally {
        setFetchingRate(false);
      }
    },
    [normalizedBase]
  );

  useEffect(() => {
    if (open) {
      fetchLiveRate(foreignCurrency);
    }
  }, [open, foreignCurrency, fetchLiveRate]);

  function resetForm() {
    setTitle('');
    setForeignCurrency(defaultForeign);
    setForeignAmountStr('');
    setPaidByMemberId(members[0]?.id || '');
    setSplitMode('EQUAL');
    setIncludedMemberIds(members.map((m) => m.id));
    setCustomForeignShares({});
    setError(null);
  }

  function toggleMember(memberId: string) {
    setIncludedMemberIds((prev) =>
      prev.includes(memberId)
        ? prev.filter((id) => id !== memberId)
        : [...prev, memberId]
    );
  }

  const conversion = useMemo(() => {
    const rate = Math.max(0, parseFloat(rateStr) || 0);
    const foreignTotal =
      splitMode === 'EQUAL'
        ? Math.max(0, parseFloat(foreignAmountStr) || 0)
        : members.reduce(
            (sum, m) =>
              sum + Math.max(0, parseFloat(customForeignShares[m.id] || '0') || 0),
            0
          );

    const totalBaseCents = Math.round(foreignTotal * rate * 100);
    const baseOwedByMember: Record<string, number> = {};
    members.forEach((m) => (baseOwedByMember[m.id] = 0));

    if (totalBaseCents > 0) {
      if (splitMode === 'EQUAL') {
        if (includedMemberIds.length > 0) {
          const equalMap = calculateEqualSplit(totalBaseCents, includedMemberIds);
          Object.entries(equalMap).forEach(([mId, cents]) => {
            baseOwedByMember[mId] = cents;
          });
        }
      } else {
        let allocatedCents = 0;
        let firstActiveId: string | null = null;
        members.forEach((m) => {
          const fShare = Math.max(
            0,
            parseFloat(customForeignShares[m.id] || '0') || 0
          );
          const bCents = Math.round(fShare * rate * 100);
          baseOwedByMember[m.id] = bCents;
          allocatedCents += bCents;
          if (bCents > 0 && !firstActiveId) {
            firstActiveId = m.id;
          }
        });

        // Reconcile any 1-2 cent FX rounding drift so sum matches totalBaseCents
        const diff = totalBaseCents - allocatedCents;
        if (diff !== 0 && firstActiveId) {
          baseOwedByMember[firstActiveId] = Math.max(
            0,
            (baseOwedByMember[firstActiveId] || 0) + diff
          );
        }
      }
    }

    return {
      rate,
      foreignTotal,
      totalBaseCents,
      baseOwedByMember,
    };
  }, [
    rateStr,
    splitMode,
    foreignAmountStr,
    customForeignShares,
    includedMemberIds,
    members,
  ]);

  async function handleSaveFxExpense() {
    setError(null);

    if (!title.trim()) {
      setError('Enter a description for this international expense.');
      return;
    }

    if (conversion.rate <= 0) {
      setError('Exchange rate must be greater than 0.');
      return;
    }

    if (conversion.totalBaseCents <= 0) {
      setError('Enter a valid amount greater than 0.');
      return;
    }

    if (splitMode === 'EQUAL' && includedMemberIds.length === 0) {
      setError('Select at least one group member to split with.');
      return;
    }

    const fxTag =
      foreignCurrency !== normalizedBase
        ? ' (' +
          conversion.foreignTotal.toFixed(2) +
          ' ' +
          foreignCurrency +
          ' @ ' +
          conversion.rate +
          ')'
        : '';

    const fullTitle = (title.trim() + fxTag).slice(0, 100);

    const entries = members.map((m) => ({
      memberId: m.id,
      paidCents: m.id === paidByMemberId ? conversion.totalBaseCents : 0,
      owedCents: conversion.baseOwedByMember[m.id] || 0,
      ratioValue: 1,
    }));

    setSaving(true);
    const res = await saveExpenseAction({
      groupId,
      title: fullTitle,
      totalCents: conversion.totalBaseCents,
      splitType: 'EXACT',
      entries,
    });
    setSaving(false);

    if (res?.error) {
      setError(res.error);
      return;
    }

    setOpen(false);
    resetForm();
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        onClick={() => {
          resetForm();
          setOpen(true);
        }}
        className="gap-2 border-sky-200 bg-sky-50/70 text-sky-950 hover:bg-sky-100"
      >
        <Globe className="h-4 w-4 text-sky-600" /> FX Currency Split
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ArrowRightLeft className="h-5 w-5 text-sky-600" />
              Multi-Currency Live FX Expense
            </DialogTitle>
            <DialogDescription>
              Log a bill in any international currency—LoopLess converts it into{' '}
              <strong>{normalizedBase}</strong> at live FX rates for the debt solver.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {error && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {error}
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="fxTitle">Expense Description</Label>
                <Input
                  id="fxTitle"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Bangkok Hotel / Airport Taxi"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="fxPaidBy">Paid By</Label>
                <select
                  id="fxPaidBy"
                  value={paidByMemberId}
                  onChange={(e) => setPaidByMemberId(e.target.value)}
                  className="flex h-10 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
                >
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.display_name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Currency, Foreign Amount & Live Exchange Rate */}
            <div className="space-y-3 rounded-xl border border-sky-100 bg-sky-50/40 p-3.5">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <Label htmlFor="fxCurrency" className="text-xs">
                    Bill Currency
                  </Label>
                  <select
                    id="fxCurrency"
                    value={foreignCurrency}
                    onChange={(e) => setForeignCurrency(e.target.value)}
                    className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-2.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-sky-600"
                  >
                    {CURRENCIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="fxAmount" className="text-xs">
                    Amount ({foreignCurrency})
                  </Label>
                  <Input
                    id="fxAmount"
                    type="number"
                    step="0.01"
                    min="0"
                    disabled={splitMode === 'CUSTOM'}
                    value={
                      splitMode === 'CUSTOM'
                        ? conversion.foreignTotal.toFixed(2)
                        : foreignAmountStr
                    }
                    onChange={(e) => setForeignAmountStr(e.target.value)}
                    placeholder="0.00"
                    className="h-9 bg-white text-sm font-bold"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="fxRate" className="text-xs">
                      1 {foreignCurrency} = {normalizedBase}
                    </Label>
                    <button
                      type="button"
                      onClick={() => fetchLiveRate(foreignCurrency)}
                      disabled={fetchingRate}
                      className="text-[11px] font-semibold text-sky-700 hover:text-sky-950"
                      title="Refresh Live FX Rate"
                    >
                      <RefreshCw
                        className={
                          'h-3 w-3 ' + (fetchingRate ? 'animate-spin' : '')
                        }
                      />
                    </button>
                  </div>
                  <Input
                    id="fxRate"
                    type="number"
                    step="0.0001"
                    min="0"
                    value={rateStr}
                    onChange={(e) => {
                      setRateStr(e.target.value);
                      setRateSource('custom');
                    }}
                    className="h-9 bg-white text-sm font-semibold"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-sky-200/70 pt-2 text-xs">
                <div className="flex items-center gap-1.5 text-sky-900">
                  <Badge
                    variant="secondary"
                    className="bg-white text-[10px] font-semibold text-sky-800"
                  >
                    {fetchingRate
                      ? 'Fetching rate...'
                      : rateSource === 'live'
                      ? 'Live Market FX'
                      : rateSource === 'custom'
                      ? 'Custom Card FX'
                      : 'Reference FX'}
                  </Badge>
                  <span>
                    {conversion.foreignTotal.toFixed(2)} {foreignCurrency} ×{' '}
                    {conversion.rate || 0}
                  </span>
                </div>

                <div className="text-sm font-extrabold text-slate-950">
                  = {formatCurrency(conversion.totalBaseCents, normalizedBase)}
                </div>
              </div>
            </div>

            {/* Split Mode Toggle */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Split Among Members
                </Label>
                <div className="flex rounded-lg border bg-slate-100 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setSplitMode('EQUAL')}
                    className={
                      'rounded-md px-2.5 py-1 font-semibold transition ' +
                      (splitMode === 'EQUAL'
                        ? 'bg-white text-slate-950 shadow-2xs'
                        : 'text-slate-600')
                    }
                  >
                    Equal Split
                  </button>
                  <button
                    type="button"
                    onClick={() => setSplitMode('CUSTOM')}
                    className={
                      'rounded-md px-2.5 py-1 font-semibold transition ' +
                      (splitMode === 'CUSTOM'
                        ? 'bg-white text-slate-950 shadow-2xs'
                        : 'text-slate-600')
                    }
                  >
                    Exact ({foreignCurrency})
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                {members.map((m) => {
                  const isIncluded = includedMemberIds.includes(m.id);
                  const convertedCents = conversion.baseOwedByMember[m.id] || 0;

                  if (splitMode === 'EQUAL') {
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => toggleMember(m.id)}
                        className={
                          'flex w-full items-center justify-between rounded-lg border px-3.5 py-2.5 text-left transition ' +
                          (isIncluded
                            ? 'border-slate-900 bg-slate-900 text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50')
                        }
                      >
                        <div className="flex items-center gap-2.5">
                          <div
                            className={
                              'flex h-4 w-4 items-center justify-center rounded border ' +
                              (isIncluded
                                ? 'border-emerald-400 bg-emerald-500 text-white'
                                : 'border-slate-300')
                            }
                          >
                            {isIncluded && <Check className="h-3 w-3" />}
                          </div>
                          <span className="text-sm font-semibold">
                            {m.display_name}
                          </span>
                        </div>

                        <span className="text-xs font-bold">
                          {formatCurrency(convertedCents, normalizedBase)}
                        </span>
                      </button>
                    );
                  }

                  return (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-3 rounded-lg border bg-slate-50 px-3 py-2"
                    >
                      <span className="text-sm font-semibold text-slate-900">
                        {m.display_name}
                      </span>
                      <div className="flex items-center gap-2">
                        <Input
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder={'0.00 ' + foreignCurrency}
                          value={customForeignShares[m.id] || ''}
                          onChange={(e) =>
                            setCustomForeignShares((prev) => ({
                              ...prev,
                              [m.id]: e.target.value,
                            }))
                          }
                          className="h-8 w-28 bg-white text-right text-xs font-semibold"
                        />
                        <span className="w-24 text-right text-xs font-bold text-slate-700">
                          {formatCurrency(convertedCents, normalizedBase)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              className="w-full"
              disabled={saving || conversion.totalBaseCents <= 0}
              onClick={handleSaveFxExpense}
            >
              {saving ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Saving Converted Expense...
                </>
              ) : (
                'Save FX Split (' +
                formatCurrency(conversion.totalBaseCents, normalizedBase) +
                ')'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
