'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  BellRing,
  CalendarClock,
  CheckCircle2,
  Coins,
  Loader2,
  Send,
  XCircle,
} from 'lucide-react';
import { formatCurrency } from '@/lib/finance/simplify-debts';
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
  user_id?: string | null;
  invited_email: string;
  display_name: string;
}

interface SimplifiedDebt {
  fromMemberId: string;
  toMemberId: string;
  amountCents: number;
}

interface PaymentReminder {
  id: string;
  group_id: string;
  from_member_id: string;
  to_member_id: string;
  recipient_email: string;
  recipient_name: string;
  sender_name: string;
  amount_cents: number;
  currency: string;
  due_date: string | null;
  note: string | null;
  status: string;
  created_at: string;
}

function defaultTomorrowStr() {
  const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

export function PartialSettleRemindersPanel({
  groupId,
  currency,
  members,
}: {
  groupId: string;
  currency: string;
  members: Member[];
}) {
  const router = useRouter();
  const [debts, setDebts] = useState<SimplifiedDebt[]>([]);
  const [reminders, setReminders] = useState<PaymentReminder[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  // Partial Settlement Modal State
  const [settleTarget, setSettleTarget] = useState<SimplifiedDebt | null>(null);
  const [settleAmountStr, setSettleAmountStr] = useState<string>('');
  const [settleNote, setSettleNote] = useState<string>('');
  const [submittingSettle, setSubmittingSettle] = useState<boolean>(false);

  // Scheduled Reminder Modal State
  const [remindTarget, setRemindTarget] = useState<SimplifiedDebt | null>(null);
  const [remindAmountStr, setRemindAmountStr] = useState<string>('');
  const [remindDueDate, setRemindDueDate] = useState<string>(defaultTomorrowStr());
  const [remindNote, setRemindNote] = useState<string>('');
  const [sendNow, setSendNow] = useState<boolean>(true);
  const [submittingRemind, setSubmittingRemind] = useState<boolean>(false);

  const [actioningReminderId, setActioningReminderId] = useState<string | null>(
    null
  );

  const memberMap = useMemo(() => {
    const map: Record<string, Member> = {};
    members.forEach((m) => (map[m.id] = m));
    return map;
  }, [members]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(
        '/api/settlements-reminders?groupId=' + encodeURIComponent(groupId),
        { cache: 'no-store' }
      );
      if (!res.ok) return;
      const data = await res.json();
      setDebts(data.debts || []);
      setReminders(data.reminders || []);
    } finally {
      setLoading(false);
    }
  }, [groupId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function openPartialSettleModal(debt: SimplifiedDebt) {
    setBanner(null);
    setSettleTarget(debt);
    // Default to 50% installment so partial settlement is one tap away, with 100% chip right next to it
    const halfCents = Math.max(100, Math.round(debt.amountCents / 2));
    setSettleAmountStr((halfCents / 100).toFixed(2));
    setSettleNote('');
  }

  function openReminderModal(debt: SimplifiedDebt) {
    setBanner(null);
    setRemindTarget(debt);
    setRemindAmountStr((debt.amountCents / 100).toFixed(2));
    setRemindDueDate(defaultTomorrowStr());
    setRemindNote('');
    setSendNow(true);
  }

  async function handleConfirmPartialSettle() {
    if (!settleTarget) return;
    const amountCents = Math.round((parseFloat(settleAmountStr) || 0) * 100);
    if (amountCents <= 0) {
      setBanner({ type: 'err', text: 'Enter a settlement amount greater than 0.' });
      return;
    }

    setSubmittingSettle(true);
    try {
      const res = await fetch('/api/settlements-reminders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'PARTIAL_SETTLE',
          groupId,
          fromMemberId: settleTarget.fromMemberId,
          toMemberId: settleTarget.toMemberId,
          amountCents,
          fullBalanceCents: settleTarget.amountCents,
          note: settleNote,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Could not record partial settlement.');
      }

      setSettleTarget(null);
      setBanner({
        type: 'ok',
        text:
          data.remainingCents > 0
            ? 'Recorded partial settlement of ' +
              formatCurrency(amountCents, currency) +
              '. Remaining balance: ' +
              formatCurrency(data.remainingCents, currency) +
              '.'
            : 'Full balance of ' +
              formatCurrency(amountCents, currency) +
              ' settled!',
      });
      await loadData();
      router.refresh();
    } catch (err: any) {
      setBanner({
        type: 'err',
        text: err?.message || 'Failed to record settlement.',
      });
    } finally {
      setSubmittingSettle(false);
    }
  }

  async function handleConfirmReminder() {
    if (!remindTarget) return;
    const amountCents = Math.round((parseFloat(remindAmountStr) || 0) * 100);
    if (amountCents <= 0) {
      setBanner({ type: 'err', text: 'Enter a reminder amount greater than 0.' });
      return;
    }

    setSubmittingRemind(true);
    try {
      const res = await fetch('/api/settlements-reminders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'CREATE_REMINDER',
          groupId,
          fromMemberId: remindTarget.fromMemberId,
          toMemberId: remindTarget.toMemberId,
          amountCents,
          dueDate: remindDueDate || null,
          note: remindNote,
          sendNow,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Could not schedule reminder.');
      }

      const debtorName =
        memberMap[remindTarget.fromMemberId]?.display_name || 'member';
      setRemindTarget(null);
      setBanner({
        type: 'ok',
        text: sendNow
          ? 'Scheduled reminder and sent instant notification to ' +
            debtorName +
            '.'
          : 'Payment reminder scheduled for ' +
            debtorName +
            (remindDueDate ? ' on ' + remindDueDate : '') +
            '.',
      });
      await loadData();
    } catch (err: any) {
      setBanner({
        type: 'err',
        text: err?.message || 'Failed to create reminder.',
      });
    } finally {
      setSubmittingRemind(false);
    }
  }

  async function handleReminderAction(
    reminderId: string,
    op: 'SEND_NOW' | 'COMPLETE' | 'CANCEL'
  ) {
    setActioningReminderId(reminderId);
    try {
      const res = await fetch('/api/settlements-reminders', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reminderId, op }),
      });
      if (res.ok) {
        if (op === 'SEND_NOW') {
          setBanner({
            type: 'ok',
            text: 'Payment nudge sent to the member’s Notification Bell (and email if enabled).',
          });
        }
        await loadData();
      }
    } finally {
      setActioningReminderId(null);
    }
  }

  const settleEnteredCents = Math.round(
    (parseFloat(settleAmountStr) || 0) * 100
  );
  const settleRemainingCents = settleTarget
    ? Math.max(0, settleTarget.amountCents - settleEnteredCents)
    : 0;

  return (
    <div className="space-y-6">
      {banner && (
        <div
          className={
            'rounded-lg border px-4 py-3 text-sm ' +
            (banner.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-700')
          }
        >
          {banner.text}
        </div>
      )}

      {/* Active Balances with Partial Settle & Remind Buttons */}
      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="flex items-center gap-2 text-lg">
            <Coins className="h-5 w-5 text-emerald-600" />
            Partial Settlements & Payment Reminders
          </CardTitle>
          <CardDescription>
            Record installment payments (25%, 50%, or custom amounts) to reduce balances incrementally, or schedule payment reminders with due dates.
          </CardDescription>
        </CardHeader>

        <CardContent>
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-8 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading simplified balances...
            </div>
          ) : debts.length === 0 ? (
            <div className="flex items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/50 py-8 text-sm font-medium text-emerald-900">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              Everyone in this ledger is completely settled up!
            </div>
          ) : (
            <div className="space-y-3">
              {debts.map((debt, idx) => {
                const debtor = memberMap[debt.fromMemberId];
                const creditor = memberMap[debt.toMemberId];
                return (
                  <div
                    key={debt.fromMemberId + '-' + debt.toMemberId + '-' + idx}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/60 p-4"
                  >
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-bold text-slate-900">
                        {debtor?.display_name || 'Member'}
                      </span>
                      <span className="text-xs text-slate-500">owes</span>
                      <span className="font-bold text-slate-900">
                        {creditor?.display_name || 'Member'}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                      <span className="text-base font-extrabold text-slate-950">
                        {formatCurrency(debt.amountCents, currency)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => openReminderModal(debt)}
                        className="gap-1.5 bg-white"
                      >
                        <CalendarClock className="h-3.5 w-3.5 text-indigo-600" />
                        Schedule Reminder
                      </Button>

                      <Button
                        type="button"
                        size="sm"
                        onClick={() => openPartialSettleModal(debt)}
                        className="gap-1.5 bg-emerald-600 text-white hover:bg-emerald-700"
                      >
                        <Coins className="h-3.5 w-3.5" />
                        Partial / Full Settle
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Scheduled & Sent Reminders Log */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <BellRing className="h-4 w-4 text-indigo-600" />
            Scheduled & Sent Payment Reminders ({reminders.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {reminders.length === 0 ? (
            <p className="rounded-lg border border-dashed py-6 text-center text-xs text-slate-500">
              No scheduled payment reminders yet. Click <strong>Schedule Reminder</strong> next to any active balance above.
            </p>
          ) : (
            <div className="divide-y rounded-xl border bg-white">
              {reminders.map((rem) => {
                const isActive =
                  rem.status === 'SCHEDULED' || rem.status === 'SENT';
                return (
                  <div
                    key={rem.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-slate-900">
                          {rem.recipient_name}
                        </span>
                        <span className="text-slate-500">→</span>
                        <span className="font-semibold text-slate-800">
                          {rem.sender_name}
                        </span>
                        <span className="font-extrabold text-slate-950">
                          {formatCurrency(Number(rem.amount_cents || 0), rem.currency)}
                        </span>
                        <Badge
                          variant={
                            rem.status === 'COMPLETED'
                              ? 'secondary'
                              : rem.status === 'CANCELLED'
                              ? 'outline'
                              : 'default'
                          }
                          className={
                            rem.status === 'SENT'
                              ? 'bg-indigo-600 text-white'
                              : rem.status === 'SCHEDULED'
                              ? 'bg-amber-500 text-white'
                              : ''
                          }
                        >
                          {rem.status}
                        </Badge>
                      </div>

                      <p className="text-slate-500">
                        {rem.due_date ? 'Due: ' + rem.due_date : 'No due date'}
                        {rem.note ? ' • "' + rem.note + '"' : ''}
                      </p>
                    </div>

                    {isActive && (
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={actioningReminderId === rem.id}
                          onClick={() => handleReminderAction(rem.id, 'SEND_NOW')}
                          className="h-7 gap-1 px-2.5 text-xs"
                        >
                          <Send className="h-3 w-3 text-indigo-600" /> Nudge Now
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={actioningReminderId === rem.id}
                          onClick={() => handleReminderAction(rem.id, 'CANCEL')}
                          className="h-7 px-2 text-xs text-slate-500 hover:text-rose-600"
                          title="Dismiss Reminder"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Partial Settlement Dialog */}
      <Dialog
        open={Boolean(settleTarget)}
        onOpenChange={(open) => {
          if (!open && !submittingSettle) setSettleTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Record Partial or Full Settlement</DialogTitle>
            <DialogDescription>
              {settleTarget
                ? (memberMap[settleTarget.fromMemberId]?.display_name || 'Member') +
                  ' owes ' +
                  (memberMap[settleTarget.toMemberId]?.display_name || 'Member') +
                  ' ' +
                  formatCurrency(settleTarget.amountCents, currency) +
                  ' in total.'
                : ''}
            </DialogDescription>
          </DialogHeader>

          {settleTarget && (
            <div className="space-y-4">
              {/* Quick Percentage Chips */}
              <div className="space-y-1.5">
                <Label className="text-xs text-slate-500">Quick Installment Presets</Label>
                <div className="grid grid-cols-4 gap-2">
                  {[
                    { label: '25%', factor: 0.25 },
                    { label: '50%', factor: 0.5 },
                    { label: '75%', factor: 0.75 },
                    { label: '100% Full', factor: 1 },
                  ].map((preset) => {
                    const cents = Math.round(settleTarget.amountCents * preset.factor);
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => setSettleAmountStr((cents / 100).toFixed(2))}
                        className="rounded-lg border border-slate-200 bg-slate-50 py-1.5 text-xs font-semibold text-slate-800 hover:border-emerald-600 hover:bg-emerald-50"
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="partialAmtInput">Amount Paying Now ({currency})</Label>
                <Input
                  id="partialAmtInput"
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={settleAmountStr}
                  onChange={(e) => setSettleAmountStr(e.target.value)}
                  className="text-base font-bold"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="partialNoteInput">Payment Note / Method (Optional)</Label>
                <Input
                  id="partialNoteInput"
                  value={settleNote}
                  onChange={(e) => setSettleNote(e.target.value)}
                  placeholder="e.g., GPay Part 1, Cash installment"
                />
              </div>

              <div className="flex items-center justify-between rounded-lg border bg-slate-50 px-3.5 py-2.5 text-xs">
                <span className="text-slate-600">Remaining Balance After Payment</span>
                <span className="font-extrabold text-slate-900">
                  {formatCurrency(settleRemainingCents, currency)}
                </span>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={submittingSettle}
              onClick={() => setSettleTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={submittingSettle || settleEnteredCents <= 0}
              onClick={handleConfirmPartialSettle}
              className="gap-1.5 bg-emerald-600 text-white hover:bg-emerald-700"
            >
              {submittingSettle ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Recording...
                </>
              ) : (
                'Record ' + formatCurrency(Math.max(0, settleEnteredCents), currency)
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Schedule Reminder Dialog */}
      <Dialog
        open={Boolean(remindTarget)}
        onOpenChange={(open) => {
          if (!open && !submittingRemind) setRemindTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Schedule Payment Reminder</DialogTitle>
            <DialogDescription>
              {remindTarget
                ? 'Set a due date and message for ' +
                  (memberMap[remindTarget.fromMemberId]?.display_name || 'Member') +
                  '.'
                : ''}
            </DialogDescription>
          </DialogHeader>

          {remindTarget && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="remAmt">Amount ({currency})</Label>
                  <Input
                    id="remAmt"
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={remindAmountStr}
                    onChange={(e) => setRemindAmountStr(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="remDate">Due Date</Label>
                  <Input
                    id="remDate"
                    type="date"
                    value={remindDueDate}
                    onChange={(e) => setRemindDueDate(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="remNote">Reminder Message (Optional)</Label>
                <Input
                  id="remNote"
                  value={remindNote}
                  onChange={(e) => setRemindNote(e.target.value)}
                  placeholder="e.g., Please GPay before Friday dinner"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border bg-indigo-50/50 px-3 py-2.5 text-xs font-medium text-indigo-950">
                <input
                  type="checkbox"
                  checked={sendNow}
                  onChange={(e) => setSendNow(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300"
                />
                <span>Also send an instant Notification Bell & email nudge right now</span>
              </label>
            </div>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={submittingRemind}
              onClick={() => setRemindTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={submittingRemind}
              onClick={handleConfirmReminder}
              className="gap-1.5 bg-indigo-600 text-white hover:bg-indigo-700"
            >
              {submittingRemind ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Scheduling...
                </>
              ) : (
                <>
                  <BellRing className="h-4 w-4" /> Save Reminder
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
