'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Bell,
  CheckCheck,
  CheckCircle2,
  Edit3,
  Receipt,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { Badge } from '@/components/ui/badge';

interface AppNotification {
  id: string;
  actor_name: string;
  group_id: string | null;
  group_name: string;
  event_type: string;
  title: string;
  message: string;
  is_read: boolean;
  created_at: string;
}

function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(
    1,
    Math.floor((Date.now() - new Date(iso).getTime()) / 1000)
  );
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return Math.floor(diffSec / 60) + 'm ago';
  if (diffSec < 86400) return Math.floor(diffSec / 3600) + 'h ago';
  return Math.floor(diffSec / 86400) + 'd ago';
}

function EventIcon({ type }: { type: string }) {
  switch (type) {
    case 'GROUP_DELETED':
    case 'EXPENSE_DELETED':
      return <Trash2 className="h-4 w-4 text-rose-600" />;
    case 'EXPENSE_UPDATED':
    case 'GROUP_UPDATED':
      return <Edit3 className="h-4 w-4 text-amber-600" />;
    case 'SETTLEMENT_RECORDED':
      return <CheckCircle2 className="h-4 w-4 text-emerald-600" />;
    case 'MEMBER_UPDATED':
      return <UserPlus className="h-4 w-4 text-indigo-600" />;
    default:
      return <Receipt className="h-4 w-4 text-sky-600" />;
  }
}

export function NotificationBell({ userId = '', userEmail = '' }: { userId?: string; userEmail?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  const loadNotifications = useCallback(async () => {
    try {
      const res = await fetch('/api/notifications', { cache: 'no-store' }).catch(() => null);
      if (!res) return;
      if (!res.ok) return;
      const data = await res.json();
      setNotifications(data.notifications || []);
      setUnreadCount(Number(data.unreadCount || 0));
    } catch {
    }
  }, []);

  useEffect(() => {
    loadNotifications();

    const supabase = createClient();
    const channel = supabase
      .channel('group-notifications-' + userId)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications' },
        (payload: any) => {
          const row = payload.new as AppNotification & {
            recipient_user_id?: string;
            recipient_email?: string;
          };
          const matchesUser =
            row.recipient_user_id === userId ||
            (Boolean(userEmail) &&
              String(row.recipient_email || '').toLowerCase() ===
                userEmail.toLowerCase());

          if (matchesUser) {
            loadNotifications();
          }
        }
      )
      .subscribe();

    const onFocus = () => loadNotifications();
    window.addEventListener('focus', onFocus);

    return () => {
      window.removeEventListener('focus', onFocus);
      supabase.removeChannel(channel);
    };
  }, [userId, userEmail, loadNotifications]);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  async function markAllRead() {
    setUnreadCount(0);
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    await fetch('/api/notifications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ markAll: true }),
    });
  }

  async function handleNotificationClick(item: AppNotification) {
    if (!item.is_read) {
      setUnreadCount((c) => Math.max(0, c - 1));
      setNotifications((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n))
      );
      fetch('/api/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: item.id }),
      }).catch(() => {});
    }

    setOpen(false);
    if (item.group_id && item.event_type !== 'GROUP_DELETED') {
      router.push('/dashboard/groups/' + item.group_id);
    } else {
      router.push('/dashboard');
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) loadNotifications();
        }}
        className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-50 hover:text-slate-950"
        title="Group Notifications"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white shadow-2xs">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl sm:w-96">
          <div className="flex items-center justify-between border-b bg-slate-50 px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-slate-900">
                Group Notifications
              </span>
              {unreadCount > 0 && (
                <Badge className="bg-rose-600 text-[10px] text-white">
                  {unreadCount} new
                </Badge>
              )}
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-900"
              >
                <CheckCheck className="h-3.5 w-3.5" /> Mark all read
              </button>
            )}
          </div>

          <div className="max-h-96 divide-y overflow-y-auto">
            {notifications.length === 0 ? (
              <div className="px-4 py-10 text-center text-xs text-slate-500">
                No group updates yet. When someone adds a bill, updates a split, or deletes a group, everyone is notified here.
              </div>
            ) : (
              notifications.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNotificationClick(item)}
                  className={
                    'flex w-full items-start gap-3 px-4 py-3 text-left transition hover:bg-slate-50 ' +
                    (!item.is_read ? 'bg-emerald-50/40' : 'bg-white')
                  }
                >
                  <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border bg-white">
                    <EventIcon type={item.event_type} />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        {item.group_name}
                      </span>
                      <span className="shrink-0 text-[11px] text-slate-400">
                        {formatRelativeTime(item.created_at)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs font-bold text-slate-900">
                      {item.title}
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                      {item.message}
                    </p>
                  </div>

                  {!item.is_read && (
                    <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-emerald-600" />
                  )}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
