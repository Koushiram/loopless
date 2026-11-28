'use client';

import { useState } from 'react';
import { KeyRound, Plus } from 'lucide-react';
import { createGroupAction, joinGroupByCodeAction } from './actions';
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

export function CreateGroupDialog({
  defaultCurrency = 'INR',
}: {
  defaultCurrency?: string;
}) {
  const [createOpen, setCreateOpen] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleCreateSubmit(formData: FormData) {
    setError(null);
    setLoading(true);
    const res = await createGroupAction(formData);
    setLoading(false);
    if (res?.error) {
      setError(res.error);
    }
  }

  async function handleJoinSubmit(formData: FormData) {
    setJoinError(null);
    setLoading(true);
    const res = await joinGroupByCodeAction(formData);
    setLoading(false);
    if (res?.error) {
      setJoinError(res.error);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        type="button"
        variant="outline"
        onClick={() => {
          setJoinError(null);
          setJoinOpen(true);
        }}
        className="gap-2"
      >
        <KeyRound className="h-4 w-4" /> Join with Code
      </Button>

      <Button
        type="button"
        onClick={() => {
          setError(null);
          setCreateOpen(true);
        }}
        className="gap-2"
      >
        <Plus className="h-4 w-4" /> Create Group
      </Button>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Create a new LoopLess group</DialogTitle>
            <DialogDescription>
              Start a shared ledger for a trip, flatmates, or dinner squad.
            </DialogDescription>
          </DialogHeader>
          <form action={handleCreateSubmit} className="space-y-4">
            {error && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {error}
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="name">Group Name</Label>
              <Input
                id="name"
                name="name"
                placeholder="Goa Weekend Trip / Flat 402"
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="currency">Currency</Label>
              <select
                id="currency"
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
                {loading ? 'Creating Group...' : 'Create & Open Group'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={joinOpen} onOpenChange={setJoinOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Join an existing group</DialogTitle>
            <DialogDescription>
              Paste the invite code shared by a group member to open the shared ledger.
            </DialogDescription>
          </DialogHeader>
          <form action={handleJoinSubmit} className="space-y-4">
            {joinError && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {joinError}
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="inviteCode">Group Invite Code</Label>
              <Input
                id="inviteCode"
                name="inviteCode"
                placeholder="e.g. a1b2c3d4e5f6"
                required
              />
            </div>
            <DialogFooter>
              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? 'Joining...' : 'Join Group'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
