'use client';

import { FxExpenseDialog } from '@/components/fx-expense-dialog';
import { NextPayerEngineCard } from '@/components/next-payer-engine-card';

import { PartialSettleRemindersPanel } from '@/components/partial-settle-reminders-panel';

import { DeleteGroupDialog } from '@/components/delete-group-dialog';

import { AiSpendDigest } from '@/components/ai-spend-digest';

import { SpeakToSplitDialog } from '@/components/speak-to-split-dialog';


import { ScanReceiptDialog } from './scan-receipt-dialog';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  UserPlus,
} from 'lucide-react';
import {
  calculateEqualSplit,
  calculateRatioSplit,
  formatCurrency,
  simplifyGroupDebts,
} from '@/lib/finance/simplify-debts';
import {
  inviteMemberAction,
  saveExpenseAction,
  toggleDeleteExpenseAction,
} from '../../actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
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
  user_id: string | null;
  invited_email: string;
  display_name: string;
  role: string;
  status: string;
}

interface ExpenseEntry {
  id: string;
  member_id: string;
  paid_cents: number;
  owed_cents: number;
  ratio_value: number;
}

interface Expense {
  id: string;
  title: string;
  total_cents: number;
  split_type: 'EQUAL' | 'RATIO' | 'EXACT' | 'SETTLEMENT';
  is_deleted: boolean;
  created_at: string;
  expense_entries: ExpenseEntry[];
}

interface ActivityLog {
  id: string;
  action: string;
  summary: string;
  created_at: string;
}

interface KnownFriend {
  email: string;
  display_name: string;
}

export function GroupLedgerClient({
  group,
  members,
  expenses,
  logs,
  knownFriends = [],
  currentUserEmail = '',
}: {
  group: { id: string; name: string; currency: string; invite_code: string };
  members: Member[];
  expenses: Expense[];
  logs: ActivityLog[];
  knownFriends?: KnownFriend[];
  currentUserEmail?: string;
}) {
  const memberMap = useMemo(() => {
    const map: Record<string, Member> = {};
    members.forEach((m) => (map[m.id] = m));
    return map;
  }, [members]);

  const activeExpenses = useMemo(
    () => expenses.filter((e) => !e.is_deleted),
    [expenses]
  );
  const deletedExpenses = useMemo(
    () => expenses.filter((e) => e.is_deleted),
    [expenses]
  );

  const simplification = useMemo(
    () =>
      simplifyGroupDebts(
        activeExpenses.map((e) => ({
          id: e.id,
          isDeleted: e.is_deleted,
          entries: e.expense_entries.map((entry) => ({
            memberId: entry.member_id,
            paidCents: Number(entry.paid_cents),
            owedCents: Number(entry.owed_cents),
          })),
        }))
      ),
    [activeExpenses]
  );

  const totalSpendCents = useMemo(
    () =>
      activeExpenses
        .filter((e) => e.split_type !== 'SETTLEMENT')
        .reduce((sum, e) => sum + Number(e.total_cents), 0),
    [activeExpenses]
  );

  // Invite People Modal State
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [inviteName, setInviteName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteSuccess, setInviteSuccess] = useState<string | null>(null);
  const [inviteLoading, setInviteLoading] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  // Expense Modal State
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingExpenseId, setEditingExpenseId] = useState<string | undefined>();
  const [title, setTitle] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [paidByMemberId, setPaidByMemberId] = useState(members[0]?.id || '');
  const [splitType, setSplitType] = useState<'EQUAL' | 'RATIO' | 'EXACT'>('EQUAL');
  const [selectedEqualIds, setSelectedEqualIds] = useState<string[]>(
    members.map((m) => m.id)
  );
  const [ratios, setRatios] = useState<Record<string, string>>({});
  const [exactAmounts, setExactAmounts] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const invitableKnownFriends = useMemo(() => {
    const existingEmails = new Set(
      members.map((m) => m.invited_email.toLowerCase())
    );
    return knownFriends.filter(
      (f) => !existingEmails.has(f.email.toLowerCase())
    );
  }, [knownFriends, members]);

  function openNewExpenseModal(preselectedPayerId?: string, prefilledAmount?: string) {
    setEditingExpenseId(undefined);
    setTitle('');
    setAmountStr(prefilledAmount || '');
    setPaidByMemberId(preselectedPayerId || members[0]?.id || '');
    setSplitType('EQUAL');
    setSelectedEqualIds(members.map((m) => m.id));
    const initRatios: Record<string, string> = {};
    const initExact: Record<string, string> = {};
    members.forEach((m) => {
      initRatios[m.id] = '1';
      initExact[m.id] = '0';
    });
    setRatios(initRatios);
    setExactAmounts(initExact);
    setFormError(null);
    setExpenseModalOpen(true);
  }

  function openEditExpenseModal(exp: Expense) {
    if (exp.split_type === 'SETTLEMENT') return;
    setEditingExpenseId(exp.id);
    setTitle(exp.title);
    setAmountStr((Number(exp.total_cents) / 100).toString());
    const payer = exp.expense_entries.find((e) => Number(e.paid_cents) > 0);
    setPaidByMemberId(payer?.member_id || members[0]?.id || '');
    setSplitType(exp.split_type);

    const owedMap: Record<string, ExpenseEntry> = {};
    exp.expense_entries.forEach((e) => (owedMap[e.member_id] = e));

    setSelectedEqualIds(
      members.filter((m) => Number(owedMap[m.id]?.owed_cents || 0) > 0).map((m) => m.id)
    );
    const nextRatios: Record<string, string> = {};
    const nextExact: Record<string, string> = {};
    members.forEach((m) => {
      nextRatios[m.id] = String(owedMap[m.id]?.ratio_value ?? 0);
      nextExact[m.id] = ((Number(owedMap[m.id]?.owed_cents || 0)) / 100).toString();
    });
    setRatios(nextRatios);
    setExactAmounts(nextExact);
    setFormError(null);
    setExpenseModalOpen(true);
  }

  async function handleSaveExpense(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const parsedFloat = parseFloat(amountStr);
    if (isNaN(parsedFloat) || parsedFloat <= 0) {
      setFormError('Enter a valid total amount greater than 0.');
      return;
    }
    const totalCents = Math.round(parsedFloat * 100);

    let owedByMember: Record<string, number> = {};

    if (splitType === 'EQUAL') {
      if (selectedEqualIds.length === 0) {
        setFormError('Select at least one member to split with.');
        return;
      }
      owedByMember = calculateEqualSplit(totalCents, selectedEqualIds);
    } else if (splitType === 'RATIO') {
      const ratioList = members.map((m) => ({
        memberId: m.id,
        weight: Math.max(0, parseFloat(ratios[m.id] || '0') || 0),
      }));
      if (ratioList.every((r) => r.weight === 0)) {
        setFormError('Enter at least one ratio weight greater than 0.');
        return;
      }
      owedByMember = calculateRatioSplit(totalCents, ratioList);
    } else {
      let sum = 0;
      members.forEach((m) => {
        const c = Math.round((parseFloat(exactAmounts[m.id] || '0') || 0) * 100);
        owedByMember[m.id] = c;
        sum += c;
      });
      if (sum !== totalCents) {
        setFormError(
          'Exact split sum (' +
            formatCurrency(sum, group.currency) +
            ') must equal total (' +
            formatCurrency(totalCents, group.currency) +
            ').'
        );
        return;
      }
    }

    const entries = members.map((m) => ({
      memberId: m.id,
      paidCents: m.id === paidByMemberId ? totalCents : 0,
      owedCents: owedByMember[m.id] || 0,
      ratioValue:
        splitType === 'RATIO' ? Math.max(0, parseFloat(ratios[m.id] || '0') || 0) : 1,
    }));

    setSaving(true);
    const res = await saveExpenseAction({
      groupId: group.id,
      expenseId: editingExpenseId,
      title: title.trim(),
      totalCents,
      splitType,
      entries,
    });
    setSaving(false);

    if (res?.error) {
      setFormError(res.error);
      return;
    }

    setExpenseModalOpen(false);
  }

  async function handleSettleEdge(fromMemberId: string, toMemberId: string, amountCents: number) {
    const fromName = memberMap[fromMemberId]?.display_name || 'Member';
    const toName = memberMap[toMemberId]?.display_name || 'Member';

    await saveExpenseAction({
      groupId: group.id,
      title: fromName + ' settled with ' + toName,
      totalCents: amountCents,
      splitType: 'SETTLEMENT',
      entries: [
        { memberId: fromMemberId, paidCents: amountCents, owedCents: 0, ratioValue: 1 },
        { memberId: toMemberId, paidCents: 0, owedCents: amountCents, ratioValue: 1 },
      ],
    });
  }

  async function addFriendToGroup(name: string, email: string) {
    setInviteError(null);
    setInviteSuccess(null);
    setInviteLoading(true);
    const fd = new FormData();
    fd.append('groupId', group.id);
    fd.append('displayName', name);
    fd.append('email', email);

    const res = await inviteMemberAction(fd);
    setInviteLoading(false);

    if (res?.error) {
      setInviteError(res.error);
      return;
    }

    setInviteSuccess(name + ' added to ' + group.name + '!');
    setInviteName('');
    setInviteEmail('');
  }

  async function handleInviteSubmit(e: React.FormEvent) {
    e.preventDefault();
    await addFriendToGroup(inviteName, inviteEmail);
  }

  function copyInviteCode() {
    navigator.clipboard.writeText(group.invite_code);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  }

  return (
    <div className="pb-16">
      <div className="border-b bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex min-w-0 items-center gap-3.5">
            <Link
              href="/dashboard"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200/90 bg-white text-slate-700 shadow-2xs transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-950" title="Back"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="truncate text-xl font-bold tracking-tight text-slate-900">
                  {group.name}
                </h1>
                <Badge variant="secondary">{group.currency}</Badge>
              </div>
              <p className="text-xs text-slate-500">
                {members.length} member{members.length === 1 ? '' : 's'} • Invite Code:{' '}
                <span className="font-mono font-medium text-slate-700">
                  {group.invite_code}
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <FxExpenseDialog
              groupId={group.id}
              baseCurrency={group.currency}
              members={members}
            />
            <SpeakToSplitDialog
              groupId={group.id}
              currency={group.currency}
              members={members}
              currentUserEmail={currentUserEmail}
            />
            <ScanReceiptDialog
              groupId={group.id}
              currency={group.currency}
              members={members}
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setInviteError(null);
                setInviteSuccess(null);
                setInviteModalOpen(true);
              }}
              className="gap-2"
            >
              <UserPlus className="h-4 w-4" /> Invite People
            </Button>
            <DeleteGroupDialog groupId={group.id} groupName={group.name} />
            <Button type="button" onClick={() => openNewExpenseModal()} className="gap-2">
              <Plus className="h-4 w-4" /> Add Expense
            </Button>
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="mb-8 grid gap-4 sm:grid-cols-3 items-start">
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Total Group Spend</CardDescription>
              <CardTitle className="text-2xl">
                {formatCurrency(totalSpendCents, group.currency)}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-slate-500">
              Across {activeExpenses.filter((e) => e.split_type !== 'SETTLEMENT').length} active bills
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Loop-Free Settlements</CardDescription>
              <CardTitle className="text-2xl text-emerald-700">
                {simplification.simplifiedEdges.length} transfer
                {simplification.simplifiedEdges.length === 1 ? '' : 's'}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-slate-500">
              Down from {simplification.rawEdges.length} raw pairwise debts
            </CardContent>
          </Card>

          <Card className="border-emerald-200 bg-emerald-50/50">
            <CardHeader className="pb-2">
              <CardDescription className="flex items-center gap-1 text-emerald-800">
                <Sparkles className="h-3.5 w-3.5" /> Circular Debt Eliminated
              </CardDescription>
              <CardTitle className="text-2xl text-emerald-700">
                {formatCurrency(simplification.loopsEliminatedCents, group.currency)}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-emerald-800/80">
              {simplification.transfersSaved} redundant payment
              {simplification.transfersSaved === 1 ? '' : 's'} dissolved
            </CardContent>
          </Card>
        </div>

        <NextPayerEngineCard
          members={members.map((m) => ({
            id: m.id,
            displayName: m.display_name,
            email: m.invited_email,
            status: m.status,
          }))}
          netBalances={simplification.netBalances}
          expenses={expenses}
          currency={group.currency}
          onLogBillForPayer={(payerId, suggestedAmt) =>
            openNewExpenseModal(payerId, suggestedAmt)
          }
        />

        <Tabs defaultValue="settlements" className="space-y-6">
          <TabsList>
            <TabsTrigger value="settlements">
              Loop-Free Settlements ({simplification.simplifiedEdges.length})
            </TabsTrigger>
            <TabsTrigger value="expenses">
              Expenses ({activeExpenses.length})
            </TabsTrigger>
            <TabsTrigger value="members">
              Members ({members.length})
            </TabsTrigger>
            <TabsTrigger value="reminders">Settle & Remind</TabsTrigger>
            <TabsTrigger value="digest">AI Digest</TabsTrigger>
            <TabsTrigger value="activity">
              Audit Log ({logs.length})
            </TabsTrigger>
          </TabsList>

          <TabsContent value="settlements" className="space-y-6">
            <div className="grid gap-6 grid-cols-1 items-start">
              <Card className="border-emerald-200">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <RefreshCw className="h-4 w-4 text-emerald-600" />
                    Simplified Transfers (LoopLess)
                  </CardTitle>
                  <CardDescription>
                    Minimum cash-flow transactions after cancelling all circular debt chains.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {simplification.simplifiedEdges.length === 0 ? (
                    <div className="rounded-lg border border-dashed py-8 text-center text-sm text-slate-500">
                      Everyone is completely settled up!
                    </div>
                  ) : (
                    simplification.simplifiedEdges.map((edge, idx) => {
                      const from = memberMap[edge.fromMemberId];
                      const to = memberMap[edge.toMemberId];
                      return (
                        <div
                          key={idx}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-white p-3 shadow-2xs"
                        >
                          <div className="flex items-center gap-2 text-sm">
                            <span className="font-semibold text-slate-900">
                              {from?.display_name || 'Member'}
                            </span>
                            <ArrowRight className="h-4 w-4 text-slate-400" />
                            <span className="font-semibold text-slate-900">
                              {to?.display_name || 'Member'}
                            </span>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="font-bold text-emerald-700">
                              {formatCurrency(edge.amountCents, group.currency)}
                            </span>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                handleSettleEdge(
                                  edge.fromMemberId,
                                  edge.toMemberId,
                                  edge.amountCents
                                )
                              }
                            >
                              Settle Up
                            </Button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-lg">
                    Raw Pairwise Debts (Before Simplification)
                  </CardTitle>
                  <CardDescription>
                    Direct bill-by-bill debts before A → B → C → A loops are dissolved.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2">
                  {simplification.rawEdges.length === 0 ? (
                    <p className="py-8 text-center text-sm text-slate-500">
                      No pending debts yet.
                    </p>
                  ) : (
                    simplification.rawEdges.map((edge, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between rounded-md border border-slate-100 bg-slate-50 px-3 py-2 text-sm text-slate-600"
                      >
                        <span>
                          {memberMap[edge.fromMemberId]?.display_name} owes{' '}
                          {memberMap[edge.toMemberId]?.display_name}
                        </span>
                        <span className="font-medium">
                          {formatCurrency(edge.amountCents, group.currency)}
                        </span>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Net Member Positions</CardTitle>
              </CardHeader>
              <CardContent className="mt-3 flex w-full flex-col gap-2.5">
                {members.map((m) => {
                  const net = simplification.netBalances[m.id] || 0;
                  return (
                    <div
                      key={m.id}
                     className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-slate-900 shrink-0 text-right tabular-nums">
                          {m.display_name}
                        </p>
                        </div>
                      <span
                        className={
                          'text-sm font-bold ' +
                          (net > 0
                            ? 'text-emerald-700'
                            : net < 0
                            ? 'text-rose-600'
                            : 'text-slate-400')
                        }
                      >
                        {net > 0
                          ? '+' + formatCurrency(net, group.currency)
                          : net < 0
                          ? '-' + formatCurrency(-net, group.currency)
                          : formatCurrency(0, group.currency)}
                      </span>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="expenses" className="space-y-4">
            {activeExpenses.length === 0 ? (
              <Card className="border-dashed py-12 text-center">
                <CardHeader>
                  <CardTitle>No expenses recorded yet</CardTitle>
                  <CardDescription>
                    Add your first expense and split it equally, by ratio, or by exact amounts.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <Button type="button" onClick={() => openNewExpenseModal()} className="gap-2">
                    <Plus className="h-4 w-4" /> Add First Expense
                  </Button>
                </CardContent>
              </Card>
            ) : (
              activeExpenses.map((exp) => {
                const payerEntry = exp.expense_entries.find(
                  (e) => Number(e.paid_cents) > 0
                );
                const payerName = payerEntry
                  ? memberMap[payerEntry.member_id]?.display_name
                  : 'Member';
                return (
                  <Card key={exp.id}>
                    <CardContent className="flex flex-wrap items-center justify-between gap-4 py-4">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900">
                            {exp.title}
                          </span>
                          <Badge variant="outline" className="text-xs">
                            {exp.split_type}
                          </Badge>
                        </div>
                        <p className="text-xs text-slate-500">
                          Paid by <strong className="text-slate-700">{payerName}</strong> •{' '}
                          {exp.expense_entries
                            .filter((e) => Number(e.owed_cents) > 0)
                            .map(
                              (e) =>
                                (memberMap[e.member_id]?.display_name || 'Member') +
                                ' (' +
                                formatCurrency(Number(e.owed_cents), group.currency) +
                                ')'
                            )
                            .join(', ')}
                        </p>
                      </div>

                      <div className="flex items-center gap-3">
                        <span className="text-base font-bold text-slate-900">
                          {formatCurrency(Number(exp.total_cents), group.currency)}
                        </span>
                        {exp.split_type !== 'SETTLEMENT' && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => openEditExpenseModal(exp)}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-rose-600 hover:text-rose-700"
                          onClick={() =>
                            toggleDeleteExpenseAction(group.id, exp.id, exp.title, true)
                          }
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                );
              })
            )}

            {deletedExpenses.length > 0 && (
              <div className="pt-6">
                <h3 className="mb-3 text-sm font-semibold text-slate-500">
                  Deleted Expenses (Undo Available)
                </h3>
                <div className="space-y-2">
                  {deletedExpenses.map((exp) => (
                    <div
                      key={exp.id}
                      className="inline-flex w-full flex-wrap items-center gap-1.5 self-start h-auto rounded-2xl border border-slate-200/90 bg-slate-100/90 p-1.5 shadow-inner"
                    >
                      <span className="line-through">
                        {exp.title} ({formatCurrency(Number(exp.total_cents), group.currency)})
                      </span>
                      <Button
                        size="sm"
                        variant="outline"
                        className="gap-1"
                        onClick={() =>
                          toggleDeleteExpenseAction(group.id, exp.id, exp.title, false)
                        }
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> Restore
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </TabsContent>

          <TabsContent value="members" className="grid gap-6 grid-cols-1 items-start">
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Group Roster</CardTitle>
                <CardDescription>
                  Pending members automatically unlock this group as soon as they verify their email.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {members.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between rounded-lg border bg-white p-3"
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {m.display_name}
                      </p>
                      <p className="text-xs text-slate-500">{m.invited_email}</p>
                    </div>
                    {m.status === 'ACTIVE' ? (
                      <Badge className="gap-1 bg-emerald-100 text-emerald-800 hover:bg-emerald-100">
                        <CheckCircle2 className="h-3 w-3" /> Verified
                      </Badge>
                    ) : (
                      <Badge variant="secondary" className="gap-1">
                        <Clock className="h-3 w-3" /> Pending Verification
                      </Badge>
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg">
                  <UserPlus className="h-4 w-4" /> Invite Friend by Email
                </CardTitle>
                <CardDescription>
                  Add friends right away—even before they sign up—so you can split bills immediately.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleInviteSubmit} className="space-y-4">
                  {inviteError && (
                    <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                      {inviteError}
                    </div>
                  )}
                  {inviteSuccess && (
                    <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
                      {inviteSuccess}
                    </div>
                  )}
                  <div className="space-y-2">
                    <Label htmlFor="inviteName">Friend Name</Label>
                    <Input
                      id="inviteName"
                      placeholder="Aarav / Friend B"
                      value={inviteName}
                      onChange={(e) => setInviteName(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="inviteEmail">Email Address</Label>
                    <Input
                      id="inviteEmail"
                      type="email"
                      placeholder="friend@example.com"
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      required
                    />
                  </div>
                  <Button type="submit" className="w-full" disabled={inviteLoading}>
                    {inviteLoading ? 'Inviting...' : 'Invite to Group'}
                  </Button>
                </form>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="activity">
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Immutable Audit Log</CardTitle>
                <CardDescription>
                  Every added, edited, deleted, restored, and settled expense is recorded here.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {logs.map((log) => (
                  <div
                    key={log.id}
                    className="flex items-center justify-between border-b pb-2 text-sm last:border-b-0"
                  >
                    <span className="text-slate-700">{log.summary}</span>
                    <Badge variant="outline" className="text-xs">
                      {log.action}
                    </Badge>
                  </div>
                ))}
              </CardContent>
            </Card>
          </TabsContent>
          <TabsContent value="digest">
            <AiSpendDigest mode="GROUP" groupId={group.id} currency={group.currency} />
          </TabsContent>
          <TabsContent value="reminders">
            <PartialSettleRemindersPanel groupId={group.id} currency={group.currency} members={members} />
          </TabsContent>
        </Tabs>
      </main>

      {/* Dedicated Invite People Dialog */}
      <Dialog open={inviteModalOpen} onOpenChange={setInviteModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Invite People to {group.name}</DialogTitle>
            <DialogDescription>
              Add members by email or share the group invite code so friends can join.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-5">
            <div className="rounded-lg border bg-slate-50 p-3">
              <p className="mb-1 text-xs font-medium text-slate-600">
                Shareable Group Invite Code
              </p>
              <div className="flex items-center justify-between gap-2">
                <code className="rounded bg-white px-2.5 py-1 text-sm font-bold text-slate-900 border">
                  {group.invite_code}
                </code>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={copyInviteCode}
                  className="gap-1.5"
                >
                  {copiedCode ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" /> Copy Code
                    </>
                  )}
                </Button>
              </div>
            </div>

            {invitableKnownFriends.length > 0 && (
              <div className="space-y-2">
                <Label className="text-xs text-slate-500">
                  Quick-Add from Your Friends
                </Label>
                <div className="flex flex-wrap gap-2">
                  {invitableKnownFriends.map((f) => (
                    <button
                      key={f.email}
                      type="button"
                      disabled={inviteLoading}
                      onClick={() => addFriendToGroup(f.display_name, f.email)}
                      className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-800 hover:border-slate-900 hover:bg-slate-50"
                    >
                      <Plus className="h-3 w-3" /> {f.display_name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <form onSubmit={handleInviteSubmit} className="space-y-3 border-t pt-4">
              {inviteError && (
                <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                  {inviteError}
                </div>
              )}
              {inviteSuccess && (
                <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
                  {inviteSuccess}
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="modalInviteName">Friend Name</Label>
                <Input
                  id="modalInviteName"
                  placeholder="Rohan / Friend B"
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="modalInviteEmail">Email Address</Label>
                <Input
                  id="modalInviteEmail"
                  type="email"
                  placeholder="friend@example.com"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  required
                />
              </div>
              <DialogFooter>
                <Button type="submit" className="w-full" disabled={inviteLoading}>
                  {inviteLoading ? 'Sending Invite...' : 'Add & Send Invite'}
                </Button>
              </DialogFooter>
            </form>
          </div>
        </DialogContent>
      </Dialog>

      {/* Add / Edit Expense Dialog */}
      <Dialog open={expenseModalOpen} onOpenChange={setExpenseModalOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editingExpenseId ? 'Edit Expense' : 'Add Group Expense'}
            </DialogTitle>
            <DialogDescription>
              Choose who paid and split equally, by custom ratio, or exact amounts.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveExpense} className="space-y-4">
            {formError && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {formError}
              </div>
            )}

            <div className="grid gap-4 grid-cols-1 items-start">
              <div className="space-y-2">
                <Label htmlFor="expTitle">Description</Label>
                <Input
                  id="expTitle"
                  placeholder="Dinner / Cab / Hotel"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="expAmount">Total Amount ({group.currency})</Label>
                <Input
                  id="expAmount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  placeholder="1200.00"
                  value={amountStr}
                  onChange={(e) => setAmountStr(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="paidBy">Paid By</Label>
              <select
                id="paidBy"
                value={paidByMemberId}
                onChange={(e) => setPaidByMemberId(e.target.value)}
                className="flex h-10 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
              >
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.display_name} ({m.invited_email})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <Label>Split Mode</Label>
              <div className="grid grid-cols-3 gap-2 items-start">
                {(['EQUAL', 'RATIO', 'EXACT'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setSplitType(mode)}
                    className={
                      'rounded-md border py-2 text-xs font-semibold transition ' +
                      (splitType === mode
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50')
                    }
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 rounded-lg border bg-slate-50 p-3">
              {members.map((m) => (
                <div key={m.id} className="flex items-center justify-between gap-3 py-1">
                  <span className="text-sm font-medium text-slate-800">
                    {m.display_name}
                  </span>

                  {splitType === 'EQUAL' && (
                    <input
                      type="checkbox"
                      checked={selectedEqualIds.includes(m.id)}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedEqualIds([...selectedEqualIds, m.id]);
                        } else {
                          setSelectedEqualIds(
                            selectedEqualIds.filter((id) => id !== m.id)
                          );
                        }
                      }}
                      className="h-4 w-4 accent-slate-900"
                    />
                  )}

                  {splitType === 'RATIO' && (
                    <div className="flex items-center gap-1">
                      <Input
                        type="number"
                        step="0.1"
                        min="0"
                        className="h-8 w-20 bg-white text-right"
                        value={ratios[m.id] ?? '1'}
                        onChange={(e) =>
                          setRatios({ ...ratios, [m.id]: e.target.value })
                        }
                      />
                      <span className="text-xs text-slate-500">shares</span>
                    </div>
                  )}

                  {splitType === 'EXACT' && (
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      className="h-8 w-28 bg-white text-right"
                      value={exactAmounts[m.id] ?? '0'}
                      onChange={(e) =>
                        setExactAmounts({ ...exactAmounts, [m.id]: e.target.value })
                      }
                    />
                  )}
                </div>
              ))}
            </div>

            <DialogFooter>
              <Button type="submit" className="w-full" disabled={saving}>
                {saving
                  ? 'Saving Expense...'
                  : editingExpenseId
                  ? 'Update Expense'
                  : 'Save Expense'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
