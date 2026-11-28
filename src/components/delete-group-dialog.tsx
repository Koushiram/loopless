'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, Loader2, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export function DeleteGroupDialog({
  groupId,
  groupName,
}: {
  groupId: string;
  groupName?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDeleteGroup() {
    setError(null);
    setDeleting(true);

    try {
      const res = await fetch('/api/groups/' + encodeURIComponent(groupId), {
        method: 'DELETE',
      });
      const _raw_data = await res.text();
      let data: any = {};
      try {
        data = _raw_data ? JSON.parse(_raw_data) : {};
      } catch {
        data = { error: _raw_data || ('Request failed (' + res.status + ')') };
      }

      if (!res.ok) {
        throw new Error(data?.error || 'Failed to delete group.');
      }

      setOpen(false);
      router.push('/dashboard');
      router.refresh();
    } catch (err: any) {
      setError(err?.message || 'Could not delete this group.');
      setDeleting(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
        className="gap-2 border-rose-200 text-rose-700 hover:bg-rose-50 hover:text-rose-800"
      >
        <Trash2 className="h-4 w-4" /> Delete Group
      </Button>

      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!deleting) setOpen(next);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-rose-700">
              <AlertTriangle className="h-5 w-5" />
              Delete &ldquo;{groupName || 'this group'}&rdquo;?
            </DialogTitle>
            <DialogDescription>
              This permanently removes the group, all recorded expenses, itemized splits, and member balances. This action cannot be undone.
            </DialogDescription>
          </DialogHeader>

          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}

          <DialogFooter className="gap-2 sm:justify-end">
            <Button
              type="button"
              variant="outline"
              disabled={deleting}
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleting}
              onClick={handleDeleteGroup}
              className="gap-2"
            >
              {deleting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Deleting...
                </>
              ) : (
                <>
                  <Trash2 className="h-4 w-4" /> Delete Permanently
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
