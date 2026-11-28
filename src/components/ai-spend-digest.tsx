'use client';

import { useState } from 'react';
import {
  BarChart3,
  Loader2,
  PieChart,
  RefreshCw,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { formatCurrency } from '@/lib/finance/simplify-debts';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

interface DigestCategory {
  category: string;
  totalAmount: number;
  percentage: number;
  itemCount: number;
}

interface CategorizedExpense {
  title: string;
  amount: number;
  category: string;
  paidBy: string;
}

interface DigestResult {
  empty?: boolean;
  message?: string;
  expenseCount: number;
  totalSpendCents: number;
  currency: string;
  headline: string;
  categories: DigestCategory[];
  insights: string[];
  categorizedExpenses: CategorizedExpense[];
}

const CATEGORY_COLORS: Record<string, string> = {
  'Food & Dining': 'bg-emerald-500',
  'Transport & Cab': 'bg-sky-500',
  'Stay & Travel': 'bg-indigo-500',
  'Groceries & Snacks': 'bg-amber-500',
  'Entertainment & Fun': 'bg-purple-500',
  'Utilities & Bills': 'bg-rose-500',
  Other: 'bg-slate-500',
};

export function AiSpendDigest({
  mode,
  groupId,
  currency = 'INR',
}: {
  mode: 'GROUP' | 'MONTHLY';
  groupId?: string;
  currency?: string;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [digest, setDigest] = useState<DigestResult | null>(null);

  async function generateDigest() {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/spend-digest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, groupId, currency }),
      });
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
      if (!res.ok) {
        throw new Error(data?.error || 'Could not generate spend digest.');
      }
      setDigest(data);
    } catch (err: any) {
      setError(err?.message || 'Failed to generate AI spend digest.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card className="border-slate-200 bg-white">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-4 pb-4">
        <div>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Sparkles className="h-4 w-4 text-emerald-600" />
            {mode === 'GROUP'
              ? 'AI Trip & Group Spend Digest'
              : 'AI Monthly Spend Digest (Last 30 Days)'}
          </CardTitle>
          <CardDescription>
            {mode === 'GROUP'
              ? 'Auto-categorize group bills, spot who fronted upfront costs, and analyze category share.'
              : 'Unified AI breakdown across all your groups and 1-on-1 friend ledgers.'}
          </CardDescription>
        </div>

        <Button
          type="button"
          onClick={generateDigest}
          disabled={loading}
          variant={digest ? 'outline' : 'default'}
          className="gap-2"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" /> Analyzing Ledger...
            </>
          ) : digest ? (
            <>
              <RefreshCw className="h-4 w-4" /> Refresh Digest
            </>
          ) : (
            <>
              <BarChart3 className="h-4 w-4" /> Generate AI Digest
            </>
          )}
        </Button>
      </CardHeader>

      <CardContent className="space-y-6">
        {error && (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </div>
        )}

        {!digest && !loading && !error && (
          <div className="rounded-xl border border-dashed bg-slate-50/70 py-8 text-center text-sm text-slate-500">
            Click <strong>Generate AI Digest</strong> to automatically classify your expenses and uncover spending insights.
          </div>
        )}

        {digest && digest.empty && (
          <div className="rounded-xl border border-dashed py-8 text-center text-sm text-slate-500">
            {digest.message}
          </div>
        )}

        {digest && !digest.empty && (
          <div className="space-y-6">
            {/* Executive AI Headline */}
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
              <div className="mb-1 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-emerald-800">
                <TrendingUp className="h-3.5 w-3.5" /> Executive Summary •{' '}
                {digest.expenseCount} Bills Analyzed (
                {formatCurrency(Number(digest.totalSpendCents) || 0, digest.currency)})
              </div>
              <p className="text-sm font-semibold text-slate-900">
                {digest.headline}
              </p>
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              {/* Category Share Progress Bars */}
              <div className="space-y-3 rounded-xl border bg-slate-50/50 p-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <PieChart className="h-4 w-4 text-slate-600" />
                  Category Breakdown
                </div>

                <div className="space-y-3">
                  {[...(digest.categories || [])]
                    .sort((a, b) => b.totalAmount - a.totalAmount)
                    .map((cat) => {
                      const barColor =
                        CATEGORY_COLORS[cat.category] || 'bg-slate-600';
                      const pct = Math.min(100, Math.max(2, cat.percentage));
                      return (
                        <div key={cat.category} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-slate-800">
                              {cat.category}{' '}
                              <span className="font-normal text-slate-500">
                                ({((cat as any).itemCount ?? (cat as any).count ?? 0)} {((cat as any).itemCount ?? (cat as any).count ?? 0) === 1 ? 'bill' : 'bills'})
                              </span>
                            </span>
                            <span className="font-bold text-slate-900">
                              {formatCurrency(Number((cat as any)?.totalCents ?? (cat as any)?.cents ?? (cat as any)?.amountCents ?? ((cat as any)?.totalAmount ? Number((cat as any).totalAmount) * 100 : 0)) || 0, digest.currency
                              )}{' '}
                              <span className="font-normal text-slate-500">
                                ({cat.percentage.toFixed(1)}%)
                              </span>
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                            <div
                              className={'h-full rounded-full transition-all ' + barColor}
                              style={{ width: pct + '%' }}
                            />
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>

              {/* Key AI Insights */}
              <div className="space-y-3 rounded-xl border bg-slate-50/50 p-4">
                <div className="text-sm font-semibold text-slate-900">
                  Key Spending Insights
                </div>
                <ul className="space-y-2.5">
                  {(digest.insights || []).map((insight, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2.5 rounded-lg border bg-white p-3 text-xs leading-relaxed text-slate-700"
                    >
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[11px] font-bold text-white">
                        {idx + 1}
                      </span>
                      <span>{insight}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Auto-Tagged Expense List */}
            {digest.categorizedExpenses && digest.categorizedExpenses.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  AI-Categorized Ledger Items
                </p>
                <div className="divide-y rounded-xl border bg-white">
                  {digest.categorizedExpenses.map((item, idx) => (
                    <div
                      key={idx}
                      className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900">
                          {item.title}
                        </span>
                        <Badge variant="secondary" className="text-[11px]">
                          {item.category}
                        </Badge>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-slate-500">
                          Paid by <strong>{item.paidBy}</strong>
                        </span>
                        <span className="font-bold text-slate-900">
                          {formatCurrency(Number((item as any)?.totalCents ?? (item as any)?.cents ?? (item as any)?.amountCents ?? ((item as any)?.amount || 0) * 100) || 0, digest.currency
                          )}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
