'use client';

import { FxExpenseDialog } from '@/components/fx-expense-dialog';

import { PartialSettleRemindersPanel } from '@/components/partial-settle-reminders-panel';

import { SpeakToSplitDialog } from '@/components/speak-to-split-dialog';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  calculateEqualSplit,
  calculateRatioSplit,
  formatCurrency,
} from '@/lib/finance/simplify-debts';
import { saveExpenseAction, toggleDeleteExpenseAction } from '../../actions';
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

export function FriendLedgerClient({
  dmGroup,
  me,
  friend,
  expenses,
}: {
  dmGroup: { id: string; currency: string };
  me: Member;
  friend: Member;
  expenses: Expense[];
}) {
  const activeExpenses = useMemo(
    () => expenses.filter((e) => !e.is_deleted),
    [expenses]
  );
  const deletedExpenses = useMemo(
    () => expenses.filter((e) => e.is_deleted),
    [expenses]
  );

  const myNetCents = useMemo(() => {
    let net = 0;
    activeExpenses.forEach((exp) => {
      exp.expense_entries.forEach((entry) => {
        if (entry.member_id === me.id) {
          net += Number(entry.paid_cents) - Number(entry.owed_cents);
        }
      });
    });
    return net;
  }, [activeExpenses, me.id]);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingExpenseId, setEditingExpenseId] = useState<string | undefined>();
  const [title, setTitle] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [paidById, setPaidById] = useState(me.id);
  const [splitMode, setSplitMode] = useState<'EQUAL' | 'FULL_OTHER' | 'EXACT' | 'RATIO'>('EQUAL');
  const [myExactStr, setMyExactStr] = useState('0');
  const [friendExactStr, setFriendExactStr] = useState('0');
  const [myRatioStr, setMyRatioStr] = useState('1');
  const [friendRatioStr, setFriendRatioStr] = useState('1');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function openNewSplitModal() {
    setEditingExpenseId(undefined);
    setTitle('');
    setAmountStr('');
    setPaidById(me.id);
    setSplitMode('EQUAL');
    setMyExactStr('0');
    setFriendExactStr('0');
    setMyRatioStr('1');
    setFriendRatioStr('1');
    setFormError(null);
    setModalOpen(true);
  }

  function openEditSplitModal(exp: Expense) {
    if (exp.split_type === 'SETTLEMENT') return;
    setEditingExpenseId(exp.id);
    setTitle(exp.title);
    setAmountStr((Number(exp.total_cents) / 100).toString());
    const payer = exp.expense_entries.find((e) => Number(e.paid_cents) > 0);
    setPaidById(payer?.member_id || me.id);

    const myEntry = exp.expense_entries.find((e) => e.member_id === me.id);
    const friendEntry = exp.expense_entries.find((e) => e.member_id === friend.id);

    if (exp.split_type === 'RATIO') {
      setSplitMode('RATIO');
      setMyRatioStr(String(myEntry?.ratio_value ?? 1));
      setFriendRatioStr(String(friendEntry?.ratio_value ?? 1));
    } else if (exp.split_type === 'EXACT') {
      setSplitMode('EXACT');
      setMyExactStr(((Number(myEntry?.owed_cents || 0)) / 100).toString());
      setFriendExactStr(((Number(friendEntry?.owed_cents || 0)) / 100).toString());
    } else {
      setSplitMode('EQUAL');
    }

    setFormError(null);
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const parsedFloat = parseFloat(amountStr);
    if (isNaN(parsedFloat) || parsedFloat <= 0) {
      setFormError('Enter a valid amount greater than 0.');
      return;
    }
    const totalCents = Math.round(parsedFloat * 100);

    let myOwed = 0;
    let friendOwed = 0;
    let dbSplitType: 'EQUAL' | 'RATIO' | 'EXACT' = 'EQUAL';

    if (splitMode === 'EQUAL') {
      const split = calculateEqualSplit(totalCents, [me.id, friend.id]);
      myOwed = split[me.id] || 0;
      friendOwed = split[friend.id] || 0;
      dbSplitType = 'EQUAL';
    } else if (splitMode === 'FULL_OTHER') {
      dbSplitType = 'EXACT';
      if (paidById === me.id) {
        myOwed = 0;
        friendOwed = totalCents;
      } else {
        myOwed = totalCents;
        friendOwed = 0;
      }
    } else if (splitMode === 'RATIO') {
      dbSplitType = 'RATIO';
      const wMe = Math.max(0, parseFloat(myRatioStr || '0') || 0);
      const wFriend = Math.max(0, parseFloat(friendRatioStr || '0') || 0);
      if (wMe + wFriend <= 0) {
        setFormError('Enter at least one share greater than 0.');
        return;
      }
      const split = calculateRatioSplit(totalCents, [
        { memberId: me.id, weight: wMe },
        { memberId: friend.id, weight: wFriend },
      ]);
      myOwed = split[me.id] || 0;
      friendOwed = split[friend.id] || 0;
    } else {
      dbSplitType = 'EXACT';
      myOwed = Math.round((parseFloat(myExactStr || '0') || 0) * 100);
      friendOwed = Math.round((parseFloat(friendExactStr || '0') || 0) * 100);
      if (myOwed + friendOwed !== totalCents) {
        setFormError(
          'Your share + ' +
            friend.display_name +
            "'s share must equal " +
            formatCurrency(totalCents, dmGroup.currency)
        );
        return;
      }
    }

    setSaving(true);
    const res = await saveExpenseAction({
      groupId: dmGroup.id,
      expenseId: editingExpenseId,
      title: title.trim(),
      totalCents,
      splitType: dbSplitType,
      entries: [
        {
          memberId: me.id,
          paidCents: paidById === me.id ? totalCents : 0,
          owedCents: myOwed,
          ratioValue:
            splitMode === 'RATIO' ? Math.max(0, parseFloat(myRatioStr || '0') || 0) : 1,
        },
        {
          memberId: friend.id,
          paidCents: paidById === friend.id ? totalCents : 0,
          owedCents: friendOwed,
          ratioValue:
            splitMode === 'RATIO'
              ? Math.max(0, parseFloat(friendRatioStr || '0') || 0)
              : 1,
        },
      ],
    });
    setSaving(false);

    if (res?.error) {
      setFormError(res.error);
      return;
    }

    setModalOpen(false);
  }

  async function handleSettleUp() {
    if (myNetCents === 0) return;
    const amountCents = Math.abs(myNetCents);
    const debtorId = myNetCents < 0 ? me.id : friend.id;
    const creditorId = myNetCents < 0 ? friend.id : me.id;
    const titleText =
      myNetCents < 0
        ? me.display_name + ' settled with ' + friend.display_name
        : friend.display_name + ' settled with ' + me.display_name;

    await saveExpenseAction({
      groupId: dmGroup.id,
      title: titleText,
      totalCents: amountCents,
      splitType: 'SETTLEMENT',
      entries: [
        { memberId: debtorId, paidCents: amountCents, owedCents: 0, ratioValue: 1 },
        { memberId: creditorId, paidCents: 0, owedCents: amountCents, ratioValue: 1 },
      ],
    });
  }

  return (
    <div className="pb-16">
      <div className="border-b bg-white">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3">
            <Link
              href="/dashboard/friends"
              className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100"
              title="Back to Friends"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight text-slate-900">
                  {friend.display_name}
                </h1>
                {friend.status === 'ACTIVE' ? (
                  <Badge className="gap-1 bg-emerald-100 text-emerald-800 hover:bg-emerald-100">
                    <CheckCircle2 className="h-3 w-3" /> Verified
                  </Badge>
                ) : (
                  <Badge variant="secondary" className="gap-1">
                    <Clock className="h-3 w-3" /> Pending
                  </Badge>
                )}
              </div>
              <p className="text-xs text-slate-500">
                1-on-1 Individual Splits • {friend.invited_email}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {myNetCents !== 0 && (
              <Button type="button" variant="outline" onClick={handleSettleUp}>
                Settle Up
              </Button>
            )}
            <FxExpenseDialog
              groupId={dmGroup.id}
              baseCurrency={dmGroup.currency}
              members={[me, friend]}
            />
            <SpeakToSplitDialog
              groupId={dmGroup.id}
              currency={dmGroup.currency}
              members={[me, friend]}
              currentUserEmail={me.invited_email}
            />
            <Button type="button" onClick={openNewSplitModal} className="gap-2">
              <Plus className="h-4 w-4" /> Add 1-on-1 Split
            </Button>
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <Card
          className={
            myNetCents > 0
              ? 'border-emerald-200 bg-emerald-50/50'
              : myNetCents < 0
              ? 'border-rose-200 bg-rose-50/50'
              : ''
          }
        >
          <CardHeader className="pb-2">
            <CardDescription>1-on-1 Net Balance</CardDescription>
            <CardTitle
              className={
                'text-2xl ' +
                (myNetCents > 0
                  ? 'text-emerald-700'
                  : myNetCents < 0
                  ? 'text-rose-600'
                  : 'text-slate-700')
              }
            >
              {myNetCents > 0
                ? friend.display_name +
                  ' owes you ' +
                  formatCurrency(myNetCents, dmGroup.currency)
                : myNetCents < 0
                ? 'You owe ' +
                  friend.display_name +
                  ' ' +
                  formatCurrency(-myNetCents, dmGroup.currency)
                : 'You and ' + friend.display_name + ' are completely settled up!'}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-slate-500">
            Only individual splits between you and {friend.display_name} appear here.
          </CardContent>
        </Card>

        {activeExpenses.length === 0 ? (
          <Card className="border-dashed py-12 text-center">
            <CardHeader>
              <CardTitle>No 1-on-1 expenses yet</CardTitle>
              <CardDescription>
                Add a coffee, cab, or dinner split between you and {friend.display_name}.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button type="button" onClick={openNewSplitModal} className="gap-2">
                <Plus className="h-4 w-4" /> Add First 1-on-1 Split
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {activeExpenses.map((exp) => {
              const payer = exp.expense_entries.find((e) => Number(e.paid_cents) > 0);
              const iPaid = payer?.member_id === me.id;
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
                        Paid by{' '}
                        <strong className="text-slate-700">
                          {iPaid ? 'You' : friend.display_name}
                        </strong>
                      </p>
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="text-base font-bold text-slate-900">
                        {formatCurrency(Number(exp.total_cents), dmGroup.currency)}
                      </span>
                      {exp.split_type !== 'SETTLEMENT' && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openEditSplitModal(exp)}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-rose-600 hover:text-rose-700"
                        onClick={() =>
                          toggleDeleteExpenseAction(dmGroup.id, exp.id, exp.title, true)
                        }
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}

        {deletedExpenses.length > 0 && (
          <div className="pt-4">
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Deleted Splits (Undo Available)
            </h3>
            <div className="space-y-2">
              {deletedExpenses.map((exp) => (
                <div
                  key={exp.id}
                  className="flex items-center justify-between rounded-lg border border-dashed bg-slate-100/70 px-4 py-3 text-sm text-slate-500"
                >
                  <span className="line-through">
                    {exp.title} ({formatCurrency(Number(exp.total_cents), dmGroup.currency)})
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    className="gap-1"
                    onClick={() =>
                      toggleDeleteExpenseAction(dmGroup.id, exp.id, exp.title, false)
                    }
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Restore
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editingExpenseId
                ? 'Edit 1-on-1 Split'
                : 'Split with ' + friend.display_name}
            </DialogTitle>
            <DialogDescription>
              Record an expense solely between you and {friend.display_name}.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-4">
            {formError && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {formError}
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="dmTitle">Description</Label>
                <Input
                  id="dmTitle"
                  placeholder="Lunch / Uber / Tickets"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="dmAmount">Amount ({dmGroup.currency})</Label>
                <Input
                  id="dmAmount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  placeholder="400.00"
                  value={amountStr}
                  onChange={(e) => setAmountStr(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Who Paid?</Label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPaidById(me.id)}
                  className={
                    'rounded-md border py-2 text-xs font-semibold ' +
                    (paidById === me.id
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-700')
                  }
                >
                  You Paid
                </button>
                <button
                  type="button"
                  onClick={() => setPaidById(friend.id)}
                  className={
                    'rounded-md border py-2 text-xs font-semibold ' +
                    (paidById === friend.id
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-700')
                  }
                >
                  {friend.display_name} Paid
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>How to Split?</Label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { key: 'EQUAL', label: '50 / 50 Equal' },
                  {
                    key: 'FULL_OTHER',
                    label:
                      paidById === me.id
                        ? friend.display_name + ' owes 100%'
                        : 'You owe 100%',
                  },
                  { key: 'EXACT', label: 'Exact Amounts' },
                  { key: 'RATIO', label: 'Custom Ratio' },
                ].map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setSplitMode(opt.key as any)}
                    className={
                      'rounded-md border px-2 py-2 text-xs font-semibold ' +
                      (splitMode === opt.key
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-700')
                    }
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {splitMode === 'EXACT' && (
              <div className="space-y-2 rounded-lg border bg-slate-50 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">Your share</span>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    className="h-8 w-28 bg-white text-right"
                    value={myExactStr}
                    onChange={(e) => setMyExactStr(e.target.value)}
                  />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">
                    {friend.display_name}&apos;s share
                  </span>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    className="h-8 w-28 bg-white text-right"
                    value={friendExactStr}
                    onChange={(e) => setFriendExactStr(e.target.value)}
                  />
                </div>
              </div>
            )}

            {splitMode === 'RATIO' && (
              <div className="space-y-2 rounded-lg border bg-slate-50 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">Your shares</span>
                  <Input
                    type="number"
                    step="0.1"
                    min="0"
                    className="h-8 w-24 bg-white text-right"
                    value={myRatioStr}
                    onChange={(e) => setMyRatioStr(e.target.value)}
                  />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">
                    {friend.display_name}&apos;s shares
                  </span>
                  <Input
                    type="number"
                    step="0.1"
                    min="0"
                    className="h-8 w-24 bg-white text-right"
                    value={friendRatioStr}
                    onChange={(e) => setFriendRatioStr(e.target.value)}
                  />
                </div>
              </div>
            )}

            <DialogFooter>
              <Button type="submit" className="w-full" disabled={saving}>
                {saving
                  ? 'Saving...'
                  : editingExpenseId
                  ? 'Update 1-on-1 Split'
                  : 'Save 1-on-1 Split'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    
      <div className="mt-8">
        <PartialSettleRemindersPanel groupId={dmGroup.id} currency={dmGroup.currency} members={[me, friend]} />
      </div>
    </div>
  );
}
