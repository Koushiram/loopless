'use client';

import { useState } from 'react';
import { UserPlus } from 'lucide-react';
import { createOrOpenFriendAction } from '../actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export function AddFriendDialog({
  defaultCurrency = 'INR',
}: {
  defaultCurrency?: string;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(formData: FormData) {
    setError(null);
    setLoading(true);
    const res = await createOrOpenFriendAction(formData);
    setLoading(false);
    if (res?.error) {
      setError(res.error);
    }
  }

  return (
    <>
      <Button
        type="button"
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
        className="gap-2"
      >
        <UserPlus className="h-4 w-4" /> Add Friend
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add a Friend for 1-on-1 Splits</DialogTitle>
            <DialogDescription>
              Open an individual ledger exclusively between you and this friend.
            </DialogDescription>
          </DialogHeader>
          <form action={handleSubmit} className="space-y-4">
            {error && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {error}
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="friendName">Friend Name</Label>
              <Input
                id="friendName"
                name="displayName"
                placeholder="Karthik / Ananya"
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="friendEmail">Email Address</Label>
              <Input
                id="friendEmail"
                name="email"
                type="email"
                placeholder="friend@example.com"
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="friendCurrency">Currency</Label>
              <select
                id="friendCurrency"
                name="currency"
                defaultValue={defaultCurrency}
                className="flex h-10 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
              >
                <option value="INR">INR (₹) — Indian Rupee</option>
                <option value="USD">USD ($) — US Dollar</option>
                <option value="EUR">EUR (€) — Euro</option>
                <option value="GBP">GBP (£) — British Pound</option>
              </select>
            </div>
            <DialogFooter>
              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? 'Opening 1-on-1 Ledger...' : 'Open 1-on-1 Ledger'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
