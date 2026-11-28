'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Loader2,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { formatCurrency } from '@/lib/finance/simplify-debts';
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
  user_id?: string | null;
  invited_email: string;
  display_name: string;
}

interface ParsedShare {
  memberId: string;
  owedStr: string;
  note: string;
}

export function SpeakToSplitDialog({
  groupId,
  currency,
  members,
  currentUserEmail,
}: {
  groupId: string;
  currency: string;
  members: Member[];
  currentUserEmail?: string;
}) {
  const [open, setOpen] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [listening, setListening] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Parsed preview state
  const [parsedTitle, setParsedTitle] = useState('');
  const [parsedTotalStr, setParsedTotalStr] = useState('');
  const [paidByMemberId, setPaidByMemberId] = useState(members[0]?.id || '');
  const [splitType, setSplitType] = useState<'EQUAL' | 'RATIO' | 'EXACT'>('EXACT');
  const [reasoning, setReasoning] = useState<string | null>(null);
  const [shares, setShares] = useState<ParsedShare[]>([]);

  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const SpeechRec =
        (window as any).SpeechRecognition ||
        (window as any).webkitSpeechRecognition;
      setSpeechSupported(Boolean(SpeechRec));
    }
  }, []);

  const memberMap = useMemo(() => {
    const map: Record<string, Member> = {};
    members.forEach((m) => (map[m.id] = m));
    return map;
  }, [members]);

  function stopListening() {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
      }
      recognitionRef.current = null;
    }
    setListening(false);
  }

  function resetDialog() {
    stopListening();
    setTranscript('');
    setError(null);
    setParsing(false);
    setParsedTitle('');
    setParsedTotalStr('');
    setPaidByMemberId(members[0]?.id || '');
    setReasoning(null);
    setShares([]);
  }

  function toggleVoiceRecording() {
    if (listening) {
      stopListening();
      return;
    }

    const SpeechRec =
      (window as any).SpeechRecognition ||
      (window as any).webkitSpeechRecognition;

    if (!SpeechRec) {
      setError('Voice recognition is not supported in this browser. Type your split below.');
      return;
    }

    setError(null);
    const recognition = new SpeechRec();
    recognition.lang = 'en-IN';
    recognition.interimResults = true;
    recognition.continuous = false;

    const baseText = transcript.trim();

    recognition.onstart = () => setListening(true);
    recognition.onresult = (event: any) => {
      let spoken = '';
      for (let i = 0; i < event.results.length; i++) {
        spoken += event.results[i][0].transcript;
      }
      setTranscript((baseText ? baseText + ' ' : '') + spoken.trim());
    };
    recognition.onerror = (event: any) => {
      setListening(false);
      if (event?.error !== 'aborted') {
        setError('Microphone error: ' + (event?.error || 'Check Safari mic permission.'));
      }
    };
    recognition.onend = () => {
      setListening(false);
      recognitionRef.current = null;
    };

    recognitionRef.current = recognition;
    recognition.start();
  }

  async function handleParseTranscript(customText?: string) {
    const input = (customText ?? transcript).trim();
    if (!input) {
      setError('Speak or type an expense sentence first.');
      return;
    }

    stopListening();
    setError(null);
    setParsing(true);

    try {
      const res = await fetch('/api/speak-to-split', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transcript: input,
          currency,
          members: members.map((m) => ({
            id: m.id,
            displayName: m.display_name,
            email: m.invited_email,
            isCurrentUser:
              Boolean(currentUserEmail) &&
              m.invited_email.toLowerCase() === currentUserEmail!.toLowerCase(),
          })),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Could not understand that split.');
      }

      const validPayer = members.some((m) => m.id === data.paidByMemberId)
        ? data.paidByMemberId
        : members[0]?.id || '';

      const totalNum = Math.max(0, Number(data.totalAmount || 0));
      const shareMap: Record<string, { owedAmount: number; note: string }> = {};
      (data.shares || []).forEach((s: any) => {
        shareMap[s.memberId] = {
          owedAmount: Math.max(0, Number(s.owedAmount || 0)),
          note: String(s.note || ''),
        };
      });

      // Reconcile rounding cents so sum matches totalCents exactly
      const totalCents = Math.round(totalNum * 100);
      const normalizedShares: ParsedShare[] = members.map((m) => ({
        memberId: m.id,
        owedStr: (shareMap[m.id]?.owedAmount ?? 0).toFixed(2),
        note: shareMap[m.id]?.note || '',
      }));

      const currentSumCents = normalizedShares.reduce(
        (sum, s) => sum + Math.round((parseFloat(s.owedStr) || 0) * 100),
        0
      );
      const diffCents = totalCents - currentSumCents;
      if (diffCents !== 0 && Math.abs(diffCents) <= 5) {
        const targetIdx = normalizedShares.findIndex(
          (s) => parseFloat(s.owedStr) > 0
        );
        if (targetIdx >= 0) {
          const adjusted =
            (Math.round(parseFloat(normalizedShares[targetIdx].owedStr) * 100) +
              diffCents) /
            100;
          normalizedShares[targetIdx].owedStr = Math.max(0, adjusted).toFixed(2);
        }
      }

      setParsedTitle(String(data.title || 'Voice Expense'));
      setParsedTotalStr(totalNum.toFixed(2));
      setPaidByMemberId(validPayer);
      setSplitType(
        data.splitType === 'EQUAL' || data.splitType === 'RATIO'
          ? data.splitType
          : 'EXACT'
      );
      setReasoning(data.reasoning || null);
      setShares(normalizedShares);
    } catch (err: any) {
      setError(err?.message || 'Failed to parse expense.');
    } finally {
      setParsing(false);
    }
  }

  const calculatedSumCents = useMemo(
    () =>
      shares.reduce(
        (sum, s) => sum + Math.max(0, Math.round((parseFloat(s.owedStr) || 0) * 100)),
        0
      ),
    [shares]
  );

  const totalCents = Math.max(0, Math.round((parseFloat(parsedTotalStr) || 0) * 100));

  async function handleSaveParsedSplit() {
    setError(null);

    if (totalCents <= 0) {
      setError('Total amount must be greater than 0.');
      return;
    }

    if (calculatedSumCents !== totalCents) {
      setError(
        'Member shares (' +
          formatCurrency(calculatedSumCents, currency) +
          ') must equal Total (' +
          formatCurrency(totalCents, currency) +
          ').'
      );
      return;
    }

    const entries = members.map((m) => {
      const share = shares.find((s) => s.memberId === m.id);
      const owedCents = Math.max(
        0,
        Math.round((parseFloat(share?.owedStr || '0') || 0) * 100)
      );
      return {
        memberId: m.id,
        paidCents: m.id === paidByMemberId ? totalCents : 0,
        owedCents,
        ratioValue: 1,
      };
    });

    setSaving(true);
    const res = await saveExpenseAction({
      groupId,
      title: (parsedTitle.trim() || 'Voice Split').slice(0, 100),
      totalCents,
      splitType,
      entries,
    });
    setSaving(false);

    if (res?.error) {
      setError(res.error);
      return;
    }

    setOpen(false);
    resetDialog();
  }

  const samplePrompts = useMemo(() => {
    const firstFriend =
      members.find(
        (m) =>
          !currentUserEmail ||
          m.invited_email.toLowerCase() !== currentUserEmail.toLowerCase()
      )?.display_name || members[0]?.display_name || 'Alex';

    return [
      'I paid 1200 for dinner, split equally among everyone',
      'I paid 950 at cafe; ' + firstFriend + ' had cake for 350 and we split the rest',
    ];
  }, [members, currentUserEmail]);

  return (
    <>
      <Button
        type="button"
        variant="outline"
        onClick={() => {
          resetDialog();
          setOpen(true);
        }}
        className="gap-2 border-indigo-200 bg-indigo-50/70 text-indigo-950 hover:bg-indigo-100"
      >
        <Mic className="h-4 w-4 text-indigo-600" /> Speak to Split
      </Button>

      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next) stopListening();
          setOpen(next);
        }}
      >
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Volume2 className="h-5 w-5 text-indigo-600" />
              Speak-to-Split AI Assistant
            </DialogTitle>
            <DialogDescription>
              Speak or type who paid and how to divide the bill—LoopLess calculates every share automatically.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {error && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {error}
              </div>
            )}

            {/* Voice + Text Prompt Box */}
            <div className="space-y-2 rounded-xl border border-indigo-100 bg-indigo-50/40 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="speakInput" className="text-xs font-semibold text-indigo-950">
                  Describe the expense in plain English
                </Label>
                {speechSupported && (
                  <Button
                    type="button"
                    size="sm"
                    variant={listening ? 'destructive' : 'secondary'}
                    onClick={toggleVoiceRecording}
                    className="h-8 gap-1.5"
                  >
                    {listening ? (
                      <>
                        <MicOff className="h-3.5 w-3.5 animate-pulse" /> Stop Listening
                      </>
                    ) : (
                      <>
                        <Mic className="h-3.5 w-3.5 text-indigo-600" /> Tap to Speak
                      </>
                    )}
                  </Button>
                )}
              </div>

              <textarea
                id="speakInput"
                rows={3}
                value={transcript}
                onChange={(e) => setTranscript(e.target.value)}
                placeholder='e.g. "I paid 1850 at Swiggy; Karthik had biryani for 420 and the rest of us split the starters equally"'
                className="w-full rounded-lg border border-slate-200 bg-white p-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {samplePrompts.map((sample, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => {
                        setTranscript(sample);
                        handleParseTranscript(sample);
                      }}
                      className="rounded-full border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-medium text-indigo-900 hover:bg-indigo-50"
                    >
                      Try: &ldquo;{sample.slice(0, 34)}...&rdquo;
                    </button>
                  ))}
                </div>

                <Button
                  type="button"
                  size="sm"
                  disabled={parsing || !transcript.trim()}
                  onClick={() => handleParseTranscript()}
                  className="gap-1.5 bg-indigo-600 text-white hover:bg-indigo-700"
                >
                  {parsing ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" /> Calculating...
                    </>
                  ) : (
                    <>
                      <Send className="h-3.5 w-3.5" /> Calculate Split
                    </>
                  )}
                </Button>
              </div>
            </div>

            {/* AI Calculated Split Preview */}
            {shares.length > 0 && (
              <div className="space-y-4 rounded-xl border bg-white p-4 shadow-2xs">
                {reasoning && (
                  <div className="flex items-start gap-2 rounded-lg bg-emerald-50/70 px-3 py-2 text-xs text-emerald-950 border border-emerald-200">
                    <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    <span>{reasoning}</span>
                  </div>
                )}

                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1">
                    <Label htmlFor="voiceTitle" className="text-xs">
                      Expense Title
                    </Label>
                    <Input
                      id="voiceTitle"
                      value={parsedTitle}
                      onChange={(e) => setParsedTitle(e.target.value)}
                      className="h-9 text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="voiceTotal" className="text-xs">
                      Total ({currency})
                    </Label>
                    <Input
                      id="voiceTotal"
                      type="number"
                      step="0.01"
                      value={parsedTotalStr}
                      onChange={(e) => setParsedTotalStr(e.target.value)}
                      className="h-9 text-sm font-semibold"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="voicePayer" className="text-xs">
                      Paid By
                    </Label>
                    <select
                      id="voicePayer"
                      value={paidByMemberId}
                      onChange={(e) => setPaidByMemberId(e.target.value)}
                      className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
                    >
                      {members.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.display_name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Member Breakdown (Editable)
                    </Label>
                    <Badge
                      variant={calculatedSumCents === totalCents ? 'secondary' : 'destructive'}
                      className="text-xs"
                    >
                      Sum: {formatCurrency(calculatedSumCents, currency)} /{' '}
                      {formatCurrency(totalCents, currency)}
                    </Badge>
                  </div>

                  <div className="space-y-2">
                    {shares.map((share, idx) => {
                      const member = memberMap[share.memberId];
                      return (
                        <div
                          key={share.memberId}
                          className="flex items-center justify-between gap-3 rounded-lg border bg-slate-50 px-3 py-2"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-900">
                              {member?.display_name || 'Member'}
                            </p>
                            {share.note && (
                              <p className="truncate text-xs text-slate-500">
                                {share.note}
                              </p>
                            )}
                          </div>
                          <Input
                            type="number"
                            step="0.01"
                            min="0"
                            value={share.owedStr}
                            onChange={(e) =>
                              setShares((prev) =>
                                prev.map((item, i) =>
                                  i === idx
                                    ? { ...item, owedStr: e.target.value }
                                    : item
                                )
                              )
                            }
                            className="h-8 w-28 bg-white text-right text-sm font-semibold"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              className="w-full"
              disabled={saving || parsing || shares.length === 0}
              onClick={handleSaveParsedSplit}
            >
              {saving
                ? 'Saving Split...'
                : 'Save Voice Split (' + formatCurrency(totalCents, currency) + ')'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
