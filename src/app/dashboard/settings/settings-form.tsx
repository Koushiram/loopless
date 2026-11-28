'use client';

import { useState } from 'react';
import { updateSettingsAction } from '../actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export function SettingsForm({
  email,
  initialFullName,
  initialUpiId,
  initialCurrency,
}: {
  email: string;
  initialFullName: string;
  initialUpiId: string;
  initialCurrency: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(formData: FormData) {
    setError(null);
    setSaved(false);
    setLoading(true);
    const res = await updateSettingsAction(formData);
    setLoading(false);
    if (res?.error) {
      setError(res.error);
      return;
    }
    setSaved(true);
  }

  return (
    <form action={handleSubmit} className="space-y-4">
      {error && (
        <div className="inline-flex items-center justify-center gap-2 rounded-xl border border-rose-200/90 bg-rose-50/80 px-5 py-2.5 text-sm font-semibold text-rose-700 transition-all duration-150 hover:border-rose-300 hover:bg-rose-100/80">
          {error}
        </div>
      )}
      {saved && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          Profile & payment preferences saved!
        </div>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="settingsEmail">Verified Email</Label>
        <Input id="settingsEmail" value={email} disabled className="bg-slate-50" />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="fullName">Display Name</Label>
        <Input
          id="fullName"
          name="fullName"
          defaultValue={initialFullName}
          required
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="upiId">UPI ID / Payment Handle (Optional)</Label>
        <Input
          id="upiId"
          name="upiId"
          placeholder="yourname@okicici"
          defaultValue={initialUpiId}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="defaultCurrency">Default Currency</Label>
        <select
          id="defaultCurrency"
          name="defaultCurrency"
          defaultValue={initialCurrency}
          className="w-full rounded-xl border border-slate-200/90 bg-slate-50/80 px-4 py-3 text-sm font-medium text-slate-900 placeholder:text-slate-400 transition-all duration-150 hover:border-slate-300 focus:border-emerald-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-emerald-500/12 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <option value="INR">INR (₹) — Indian Rupee</option>
          <option value="USD">USD ($) — US Dollar</option>
          <option value="EUR">EUR (€) — Euro</option>
          <option value="GBP">GBP (£) — British Pound</option>
        </select>
      </div>

      <Button type="submit" disabled={loading}>
        {loading ? 'Saving Changes...' : 'Save Preferences'}
      </Button>
    </form>
  );
}
