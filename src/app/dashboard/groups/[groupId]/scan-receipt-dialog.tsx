'use client';

import { useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ImageUp,
  Loader2,
  Plus,
  Receipt,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  calculateEqualSplit,
  calculateRatioSplit,
  formatCurrency,
} from '@/lib/finance/simplify-debts';
import { saveExpenseAction } from '../../actions';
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

interface ScannedItem {
  id: string;
  name: string;
  priceStr: string;
  assignedMemberIds: string[];
}

async function prepareReceiptImage(
  file: File
): Promise<{ base64: string; mimeType: string; previewUrl: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const rawDataUrl = String(reader.result || '');
      const rawBase64 = rawDataUrl.split(',')[1] || '';
      const fallbackMime = file.type || 'image/jpeg';

      // Fallback after 4s in case Safari stalls decoding HEIC images in Canvas
      const fallbackTimer = setTimeout(() => {
        resolve({ base64: rawBase64, mimeType: fallbackMime, previewUrl: rawDataUrl });
      }, 4000);

      const img = new Image();
      img.onload = () => {
        clearTimeout(fallbackTimer);
        try {
          const maxDim = 1024;
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            if (width > height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve({ base64: rawBase64, mimeType: fallbackMime, previewUrl: rawDataUrl });
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.75);
          const base64 = dataUrl.split(',')[1] || rawBase64;
          resolve({ base64, mimeType: 'image/jpeg', previewUrl: dataUrl });
        } catch {
          resolve({ base64: rawBase64, mimeType: fallbackMime, previewUrl: rawDataUrl });
        }
      };
      img.onerror = () => {
        clearTimeout(fallbackTimer);
        resolve({ base64: rawBase64, mimeType: fallbackMime, previewUrl: rawDataUrl });
      };
      img.src = rawDataUrl;
    };
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}

export function ScanReceiptDialog({
  groupId,
  currency,
  members,
}: {
  groupId: string;
  currency: string;
  members: Member[];
}) {
  const [open, setOpen] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [billTitle, setBillTitle] = useState('');
  const [paidByMemberId, setPaidByMemberId] = useState(members[0]?.id || '');
  const [taxStr, setTaxStr] = useState('0');
  const [items, setItems] = useState<ScannedItem[]>([]);
  const [activeItemId, setActiveItemId] = useState<string | null>(null);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const memberMap = useMemo(() => {
    const map: Record<string, Member> = {};
    members.forEach((m) => (map[m.id] = m));
    return map;
  }, [members]);

  const activeItem = useMemo(
    () => items.find((i) => i.id === activeItemId) || null,
    [items, activeItemId]
  );

  function cancelOngoingScan() {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setScanning(false);
  }

  function resetScanner() {
    cancelOngoingScan();
    setError(null);
    setPreviewUrl(null);
    setBillTitle('');
    setPaidByMemberId(members[0]?.id || '');
    setTaxStr('0');
    setItems([]);
    setActiveItemId(null);
  }

  async function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    cancelOngoingScan();
    setError(null);
    setScanning(true);

    const controller = new AbortController();
    abortRef.current = controller;
    const clientTimeout = setTimeout(() => controller.abort(), 35000);

    try {
      const prepared = await prepareReceiptImage(file);
      setPreviewUrl(prepared.previewUrl);

      const res = await fetch('/api/scan-receipt', {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: prepared.base64,
          mimeType: prepared.mimeType,
          currency,
        }),
      });

      const _raw_data = await res.text();
      let data: any = {};
      try {
        data = _raw_data ? JSON.parse(_raw_data) : {};
      } catch {
        data = { error: _raw_data || ('Request failed (' + res.status + ')') };
      }
      if (!res.ok) {
        throw new Error(data?.error || 'Failed to scan bill.');
      }

      setBillTitle(data.merchantName || 'Scanned Bill');
      setTaxStr(
        typeof data.taxOrExtra === 'number' && data.taxOrExtra !== 0
          ? data.taxOrExtra.toFixed(2)
          : '0'
      );

      const extracted: ScannedItem[] = (data.items || []).map(
        (item: any, idx: number) => ({
          id: 'item_' + Date.now() + '_' + idx,
          name: String(item.name || 'Item ' + (idx + 1)),
          priceStr: Number(item.totalPrice || 0).toFixed(2),
          assignedMemberIds: [],
        })
      );

      if (extracted.length === 0) {
        setError('No individual items were detected. You can add items manually below.');
      }
      setItems(extracted);
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        setError('Scan cancelled or timed out after 35 seconds. Try again with a clear photo.');
      } else {
        setError(err?.message || 'Could not analyze receipt photo.');
      }
    } finally {
      clearTimeout(clientTimeout);
      abortRef.current = null;
      setScanning(false);
    }
  }

  function toggleMemberForItem(itemId: string, memberId: string) {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        const exists = item.assignedMemberIds.includes(memberId);
        return {
          ...item,
          assignedMemberIds: exists
            ? item.assignedMemberIds.filter((id) => id !== memberId)
            : [...item.assignedMemberIds, memberId],
        };
      })
    );
  }

  function setAllMembersForItem(itemId: string, selectAll: boolean) {
    setItems((prev) =>
      prev.map((item) =>
        item.id === itemId
          ? {
              ...item,
              assignedMemberIds: selectAll ? members.map((m) => m.id) : [],
            }
          : item
      )
    );
  }

  function addManualItem() {
    const newId = 'item_' + Date.now();
    setItems((prev) => [
      ...prev,
      { id: newId, name: '', priceStr: '0.00', assignedMemberIds: [] },
    ]);
  }

  function removeItem(itemId: string) {
    setItems((prev) => prev.filter((i) => i.id !== itemId));
    if (activeItemId === itemId) setActiveItemId(null);
  }

  const breakdown = useMemo(() => {
    const memberSubtotals: Record<string, number> = {};
    members.forEach((m) => (memberSubtotals[m.id] = 0));

    let itemsTotalCents = 0;
    let unassignedCount = 0;

    items.forEach((item) => {
      const cents = Math.max(0, Math.round((parseFloat(item.priceStr) || 0) * 100));
      itemsTotalCents += cents;
      if (item.assignedMemberIds.length === 0) {
        unassignedCount += 1;
        return;
      }
      const split = calculateEqualSplit(cents, item.assignedMemberIds);
      Object.entries(split).forEach(([mId, share]) => {
        memberSubtotals[mId] = (memberSubtotals[mId] || 0) + share;
      });
    });

    const taxCents = Math.round((parseFloat(taxStr) || 0) * 100);
    const grandTotalCents = Math.max(0, itemsTotalCents + taxCents);

    const finalOwed: Record<string, number> = { ...memberSubtotals };
    const assignedSubtotalSum = Object.values(memberSubtotals).reduce((a, b) => a + b, 0);

    if (taxCents > 0 && assignedSubtotalSum > 0) {
      const taxShares = calculateRatioSplit(
        taxCents,
        members.map((m) => ({ memberId: m.id, weight: memberSubtotals[m.id] || 0 }))
      );
      members.forEach((m) => {
        finalOwed[m.id] = (finalOwed[m.id] || 0) + (taxShares[m.id] || 0);
      });
    } else if (taxCents < 0 && assignedSubtotalSum > 0) {
      const discountShares = calculateRatioSplit(
        -taxCents,
        members.map((m) => ({ memberId: m.id, weight: memberSubtotals[m.id] || 0 }))
      );
      members.forEach((m) => {
        finalOwed[m.id] = Math.max(0, (finalOwed[m.id] || 0) - (discountShares[m.id] || 0));
      });
    }

    return {
      itemsTotalCents,
      taxCents,
      grandTotalCents,
      unassignedCount,
      finalOwed,
    };
  }, [items, taxStr, members]);

  async function handleSaveBill() {
    setError(null);

    if (items.length === 0) {
      setError('Scan a bill or add at least one item first.');
      return;
    }

    if (breakdown.unassignedCount > 0) {
      setError(
        'Tap each item to choose who shared it (' +
          breakdown.unassignedCount +
          ' item' +
          (breakdown.unassignedCount === 1 ? '' : 's') +
          ' unassigned).'
      );
      return;
    }

    if (breakdown.grandTotalCents <= 0) {
      setError('Total bill amount must be greater than 0.');
      return;
    }

    const itemSummary = items
      .map((i) => i.name.trim() || 'Item')
      .slice(0, 4)
      .join(', ');
    const fullTitle =
      (billTitle.trim() || 'Scanned Bill') +
      (itemSummary ? ' (' + itemSummary + (items.length > 4 ? '...' : '') + ')' : '');

    const entries = members.map((m) => ({
      memberId: m.id,
      paidCents: m.id === paidByMemberId ? breakdown.grandTotalCents : 0,
      owedCents: breakdown.finalOwed[m.id] || 0,
      ratioValue: 1,
    }));

    setSaving(true);
    const res = await saveExpenseAction({
      groupId,
      title: fullTitle.slice(0, 100),
      totalCents: breakdown.grandTotalCents,
      splitType: 'EXACT',
      entries,
    });
    setSaving(false);

    if (res?.error) {
      setError(res.error);
      return;
    }

    setOpen(false);
    resetScanner();
  }

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        onClick={() => {
          resetScanner();
          setOpen(true);
        }}
        className="gap-2 border border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100"
      >
        <Sparkles className="h-4 w-4 text-emerald-600" /> Scan Bill (AI)
      </Button>

      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={handleFileSelected}
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleFileSelected}
      />

      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next) cancelOngoingScan();
          setOpen(next);
        }}
      >
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Receipt className="h-5 w-5 text-emerald-600" />
              AI Bill Scanner & Itemized Splitter
            </DialogTitle>
            <DialogDescription>
              Snap a live photo or upload a bill. Tap any detected item to choose which group members shared it.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-5">
            {error && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {error}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <Button
                type="button"
                variant="outline"
                disabled={scanning}
                onClick={() => cameraInputRef.current?.click()}
                className="h-14 flex-col gap-1 border-dashed border-slate-300 hover:border-slate-900"
              >
                <Camera className="h-5 w-5 text-slate-700" />
                <span className="text-xs font-semibold">Live Camera Photo</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                disabled={scanning}
                onClick={() => galleryInputRef.current?.click()}
                className="h-14 flex-col gap-1 border-dashed border-slate-300 hover:border-slate-900"
              >
                <ImageUp className="h-5 w-5 text-slate-700" />
                <span className="text-xs font-semibold">Upload from Device</span>
              </Button>
            </div>

            {scanning && (
              <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 py-8 text-center">
                <Loader2 className="h-7 w-7 animate-spin text-emerald-600" />
                <p className="text-sm font-semibold text-emerald-950">
                  AI Agent is reading every item from your bill...
                </p>
                <p className="text-xs text-emerald-800/80">
                  Extracting item names, quantities, prices, and GST/taxes
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={cancelOngoingScan}
                  className="mt-2 gap-1"
                >
                  <X className="h-3.5 w-3.5" /> Cancel Scan
                </Button>
              </div>
            )}

            {!scanning && (items.length > 0 || previewUrl) && (
              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="aiBillTitle">Bill / Store Name</Label>
                    <Input
                      id="aiBillTitle"
                      value={billTitle}
                      onChange={(e) => setBillTitle(e.target.value)}
                      placeholder="Supermarket / Cafe"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="aiPaidBy">Paid By</Label>
                    <select
                      id="aiPaidBy"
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

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Detected Items (Tap an item to assign people)
                    </Label>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={addManualItem}
                      className="h-7 gap-1 text-xs"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add Item
                    </Button>
                  </div>

                  <div className="space-y-2">
                    {items.map((item, index) => {
                      const assignedNames = item.assignedMemberIds
                        .map((id) => memberMap[id]?.display_name)
                        .filter(Boolean);

                      return (
                        <div
                          key={item.id}
                          onClick={() => setActiveItemId(item.id)}
                          className={
                            'cursor-pointer rounded-xl border p-3 transition ' +
                            (assignedNames.length === 0
                              ? 'border-amber-300 bg-amber-50/40 hover:border-amber-500'
                              : 'border-slate-200 bg-white hover:border-slate-900')
                          }
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div
                              className="flex flex-1 items-center gap-2"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-700">
                                {index + 1}
                              </span>
                              <Input
                                value={item.name}
                                onChange={(e) =>
                                  setItems((prev) =>
                                    prev.map((x) =>
                                      x.id === item.id
                                        ? { ...x, name: e.target.value }
                                        : x
                                    )
                                  )
                                }
                                placeholder="Item name"
                                className="h-8 text-sm font-medium"
                              />
                            </div>

                            <div
                              className="flex items-center gap-1.5"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <Input
                                type="number"
                                step="0.01"
                                min="0"
                                value={item.priceStr}
                                onChange={(e) =>
                                  setItems((prev) =>
                                    prev.map((x) =>
                                      x.id === item.id
                                        ? { ...x, priceStr: e.target.value }
                                        : x
                                    )
                                  )
                                }
                                className="h-8 w-24 text-right text-sm font-semibold"
                              />
                              <button
                                type="button"
                                onClick={() => removeItem(item.id)}
                                className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                title="Remove item"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </div>

                          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {assignedNames.length === 0 ? (
                                <Badge
                                  variant="outline"
                                  className="gap-1 border-amber-400 bg-amber-100/70 text-amber-900"
                                >
                                  <Users className="h-3 w-3" /> Tap to select people for{' '}
                                  {item.name || 'this item'}
                                </Badge>
                              ) : (
                                assignedNames.map((name, i) => (
                                  <Badge
                                    key={i}
                                    className="bg-slate-900 text-white hover:bg-slate-800"
                                  >
                                    {name}
                                  </Badge>
                                ))
                              )}
                            </div>
                            <span className="text-xs font-medium text-emerald-700">
                              {assignedNames.length > 0
                                ? formatCurrency(
                                    Math.round(
                                      ((parseFloat(item.priceStr) || 0) * 100) /
                                        assignedNames.length
                                    ),
                                    currency
                                  ) + ' / person'
                                : 'Select members →'}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border bg-slate-50 px-4 py-3">
                  <div className="flex items-center gap-2">
                    <Label htmlFor="aiTax" className="text-xs text-slate-600">
                      Tax / GST / Extra ({currency}):
                    </Label>
                    <Input
                      id="aiTax"
                      type="number"
                      step="0.01"
                      value={taxStr}
                      onChange={(e) => setTaxStr(e.target.value)}
                      className="h-8 w-24 bg-white text-right text-sm"
                    />
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-slate-500">Total Bill Amount</p>
                    <p className="text-lg font-bold text-slate-900">
                      {formatCurrency(breakdown.grandTotalCents, currency)}
                    </p>
                  </div>
                </div>

                <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-3">
                  <p className="mb-2 text-xs font-semibold text-emerald-900">
                    Per-Person Split Preview
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {members.map((m) => (
                      <div
                        key={m.id}
                        className="flex items-center justify-between rounded bg-white px-3 py-1.5 text-xs border"
                      >
                        <span className="font-medium text-slate-700">
                          {m.display_name}
                        </span>
                        <span className="font-bold text-slate-900">
                          {formatCurrency(breakdown.finalOwed[m.id] || 0, currency)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              className="w-full"
              disabled={saving || scanning || items.length === 0}
              onClick={handleSaveBill}
            >
              {saving
                ? 'Saving Itemized Split...'
                : 'Save Itemized Split (' +
                  formatCurrency(breakdown.grandTotalCents, currency) +
                  ')'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(activeItem)}
        onOpenChange={(isOpen) => {
          if (!isOpen) setActiveItemId(null);
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>
              Who shared &ldquo;{activeItem?.name || 'Item'}&rdquo;?
            </DialogTitle>
            <DialogDescription>
              {activeItem
                ? 'Total: ' +
                  formatCurrency(
                    Math.round((parseFloat(activeItem.priceStr) || 0) * 100),
                    currency
                  ) +
                  ' — select everyone involved in this item.'
                : ''}
            </DialogDescription>
          </DialogHeader>

          {activeItem && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setAllMembersForItem(activeItem.id, true)}
                >
                  Select Everyone
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setAllMembersForItem(activeItem.id, false)}
                >
                  Clear
                </Button>
              </div>

              <div className="space-y-2">
                {members.map((member) => {
                  const selected = activeItem.assignedMemberIds.includes(member.id);
                  return (
                    <button
                      key={member.id}
                      type="button"
                      onClick={() => toggleMemberForItem(activeItem.id, member.id)}
                      className={
                        'flex w-full items-center justify-between rounded-lg border px-3.5 py-2.5 text-left transition ' +
                        (selected
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50')
                      }
                    >
                      <div>
                        <p className="text-sm font-semibold">{member.display_name}</p>
                        <p
                          className={
                            'text-xs ' +
                            (selected ? 'text-slate-300' : 'text-slate-500')
                          }
                        >
                          {member.invited_email}
                        </p>
                      </div>
                      <div
                        className={
                          'flex h-5 w-5 items-center justify-center rounded-full border ' +
                          (selected
                            ? 'border-emerald-400 bg-emerald-500 text-white'
                            : 'border-slate-300')
                        }
                      >
                        {selected && <Check className="h-3.5 w-3.5" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <DialogFooter>
            <Button
              type="button"
              className="w-full"
              onClick={() => setActiveItemId(null)}
            >
              Done ({activeItem?.assignedMemberIds.length || 0} selected)
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
