import { redirect } from 'next/navigation';
import { LogOut, ShieldCheck } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { ensureVerifiedProfile } from '../actions';
import { SettingsForm } from './settings-form';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

export default async function SettingsPage() {
  const { user, fullName } = await ensureVerifiedProfile();
  const upiId = (user.user_metadata?.upi_id as string | undefined) || '';
  const defaultCurrency =
    (user.user_metadata?.default_currency as string | undefined) || 'INR';

  async function signOut() {
    'use server';
    const serverSupabase = await createClient();
    await serverSupabase.auth.signOut();
    redirect('/login');
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">

      {/* LOOPLESS_SETTINGS_PASS_START */}
      <section
        style={{
          background:
            'radial-gradient(circle at 88% 18%, rgba(16, 185, 129, 0.22) 0%, transparent 48%), linear-gradient(135deg, #090D16 0%, #111827 54%, #06090F 100%)',
          border: '1px solid rgba(51, 65, 85, 0.75)',
          boxShadow:
            '0 22px 44px -14px rgba(9, 13, 22, 0.42), inset 0 1px 0 0 rgba(255, 255, 255, 0.1)',
          color: '#FFFFFF',
        }}
        className="relative mb-8 overflow-hidden rounded-3xl p-6 sm:p-8"
      >
        <div
          aria-hidden="true"
          style={{
            background:
              'linear-gradient(115deg, rgba(255,255,255,0.06) 0%, transparent 42%, rgba(16,185,129,0.06) 100%)',
          }}
          className="pointer-events-none absolute inset-0"
        />

        <div className="relative flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          {/* Left: Monogram + Identity */}
          <div className="flex items-center gap-4">
            <div
              style={{
                width: '54px',
                height: '54px',
                minWidth: '54px',
                background:
                  'linear-gradient(145deg, rgba(16, 185, 129, 0.24), rgba(15, 23, 42, 0.92))',
                border: '1px solid rgba(52, 211, 153, 0.38)',
                boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.12)',
                color: '#6EE7B7',
              }}
              className="flex shrink-0 items-center justify-center rounded-2xl text-xl font-extrabold tracking-tight"
            >
              {String((fullName || 'Koushi')).charAt(0).toUpperCase()}
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1
                  style={{ color: '#FFFFFF' }}
                  className="truncate text-xl font-bold tracking-tight sm:text-2xl"
                >
                  {(fullName || 'Koushi')}
                </h1>
                <span
                  style={{
                    backgroundColor: 'rgba(16, 185, 129, 0.14)',
                    border: '1px solid rgba(52, 211, 153, 0.32)',
                    color: '#6EE7B7',
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-widest"
                >
                  <span
                    style={{ backgroundColor: '#34D399' }}
                    className="h-1.5 w-1.5 rounded-full"
                  />
                  Black Metal Ledger
                </span>
              </div>
              <p
                style={{ color: '#94A3B8' }}
                className="mt-1 truncate text-xs font-medium sm:text-sm"
              >
                {(user?.email || 'koushinehru@gmail.com')}
              </p>
            </div>
          </div>

          {/* Right: Compact Glassmorphic Vault Telemetry Pills */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:shrink-0">
            <div
              style={{
                backgroundColor: 'rgba(255, 255, 255, 0.045)',
                border: '1px solid rgba(255, 255, 255, 0.09)',
              }}
              className="rounded-2xl px-4 py-3 backdrop-blur-md"
            >
              <p
                style={{ color: '#94A3B8' }}
                className="text-[10px] font-bold uppercase tracking-wider"
              >
                Base Currency
              </p>
              <p
                style={{ color: '#FFFFFF' }}
                className="mt-1 text-sm font-bold tracking-tight"
              >
                {'INR'}{' '}
                <span style={{ color: '#34D399' }}>• ₹</span>
              </p>
            </div>

            <div
              style={{
                backgroundColor: 'rgba(255, 255, 255, 0.045)',
                border: '1px solid rgba(255, 255, 255, 0.09)',
              }}
              className="rounded-2xl px-4 py-3 backdrop-blur-md"
            >
              <p
                style={{ color: '#94A3B8' }}
                className="text-[10px] font-bold uppercase tracking-wider"
              >
                Settlement Engine
              </p>
              <p
                style={{ color: '#6EE7B7' }}
                className="mt-1 flex items-center gap-1.5 text-sm font-bold tracking-tight"
              >
                <span
                  style={{ backgroundColor: '#10B981' }}
                  className="inline-block h-1.5 w-1.5 rounded-full"
                />
                Loop-Free Active
              </p>
            </div>

            <div
              style={{
                backgroundColor: 'rgba(255, 255, 255, 0.045)',
                border: '1px solid rgba(255, 255, 255, 0.09)',
              }}
              className="rounded-2xl px-4 py-3 backdrop-blur-md"
            >
              <p
                style={{ color: '#94A3B8' }}
                className="text-[10px] font-bold uppercase tracking-wider"
              >
                Vault Security
              </p>
              <p
                style={{ color: '#FFFFFF' }}
                className="mt-1 text-sm font-bold tracking-tight"
              >
                RLS Protected
              </p>
            </div>
          </div>
        </div>
      </section>
      {/* LOOPLESS_SETTINGS_PASS_END */}

      <div>
        <h2 className="text-lg font-bold tracking-tight text-slate-900">Account & Vault Preferences</h2>
        <p className="text-sm text-slate-600">
          Manage your LoopLess display name, payment handle, and account session.
        </p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="text-lg">Profile & Payment Details</CardTitle>
            <Badge className="gap-1 bg-emerald-100 text-emerald-800 hover:bg-emerald-100">
              <ShieldCheck className="h-3.5 w-3.5" /> Email Verified
            </Badge>
          </div>
          <CardDescription>
            Changes update across all your groups and 1-on-1 friend ledgers.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <SettingsForm
            email={user.email || ''}
            initialFullName={fullName}
            initialUpiId={upiId}
            initialCurrency={defaultCurrency}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Account Session</CardTitle>
          <CardDescription>
            Sign out of LoopLess on this browser.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form action={signOut}>
            <Button type="submit" variant="destructive" className="gap-2">
              <LogOut className="h-4 w-4" /> Sign Out
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
