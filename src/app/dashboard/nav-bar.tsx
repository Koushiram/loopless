'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  FolderKanban,
  Settings,
  UserCheck,
} from 'lucide-react';
import { NotificationBell } from '@/components/notification-bell';
import { LoopLessLogo } from '@/components/loopless-logo';

const NAV_ITEMS = [
  { href: '/dashboard/groups', label: 'Groups', icon: FolderKanban },
  { href: '/dashboard/friends', label: 'Friends', icon: UserCheck },
  { href: '/dashboard/activity', label: 'Activity', icon: Activity },
  { href: '/dashboard/settings', label: 'Settings', icon: Settings },
];

export function DashboardNavBar({
  fullName,
  email,
  userId = '',
  userEmail = '',
}: {
  fullName: string;
  email: string;
  userId?: string;
  userEmail?: string;
}) {
  const pathname = usePathname();

  const displayName =
    (fullName || '').trim() ||
    (email ? email.split('@')[0] : 'Member');
  const initial = displayName.charAt(0).toUpperCase() || 'L';

  return (
    <header className="sticky top-0 z-40 border-b border-slate-300/70/75/80 bg-white/75 backdrop-blur-xl backdrop-blur-xl/95 backdrop-blur-md">
      {/* Top Row: LoopLess Brand Logo + Profile & Notification Bell */}
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link
          href="/dashboard"
          className="inline-flex items-center focus:outline-none"
        >
          <LoopLessLogo size={32} />
        </Link>

        <div className="flex items-center gap-3">
          <Link
            href="/dashboard/settings"
            className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white py-1 pl-1.5 pr-3 text-xs font-semibold text-slate-700 shadow-2xs transition hover:border-slate-300 hover:bg-slate-50"
          >
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-600 text-[11px] font-bold text-white">
              {initial}
            </span>
            <span className="max-w-[110px] truncate">{displayName}</span>
          </Link>

          <NotificationBell
            userId={userId}
            userEmail={userEmail || email}
          />
        </div>
      </div>

      {/* Second Row (Between LoopLess Brand & ATM Card): Pages Strip */}
      <div className="border-t border-slate-100 bg-slate-50/75">
        <nav
          aria-label="Dashboard sections"
          className="mx-auto flex max-w-6xl items-center gap-2 overflow-x-auto px-4 py-2 sm:px-6"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive =
              pathname === item.href ||
              pathname.startsWith(item.href + '/');

            return (
              <Link
                key={item.href}
                href={item.href}
                className={
                  'inline-flex shrink-0 items-center gap-2 rounded-xl border px-3.5 py-1.5 text-xs font-bold transition ' +
                  (isActive
                    ? 'border-slate-900 bg-slate-900 text-white shadow-2xs'
                    : 'border-slate-200/80 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-100/80 hover:text-slate-950')
                }
              >
                <Icon
                  className={
                    'h-3.5 w-3.5 ' +
                    (isActive ? 'text-emerald-400' : 'text-slate-500')
                  }
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
