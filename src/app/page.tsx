import Link from 'next/link';
import { ArrowRight, RefreshCw, ShieldCheck, Users } from 'lucide-react';
import { Badge } from '@/components/ui/badge';

export default function HomePage() {
  return (
    <div className="min-h-screen bg-transparent text-slate-900">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-6 py-5 bg-white/75 backdrop-blur-xl backdrop-blur-xl">
        <div className="flex items-center gap-2 text-xl font-bold tracking-tight">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white">
            <RefreshCw className="h-4 w-4" />
          </span>
          LoopLess
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/login"
            className="rounded-md px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-200/70"
          >
            Sign In
          </Link>
          <Link
            href="/signup"
            className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            Get Started
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-6 py-20 text-center">
        <Badge variant="secondary" className="mb-4 px-3 py-1 text-xs font-medium">
          Zero Circular Debts • Verified Group Ledger
        </Badge>
        <h1 className="text-4xl font-extrabold tracking-tight sm:text-6xl">
          Split group expenses.
          <span className="block text-emerald-600">Dissolve circular debt loops.</span>
        </h1>
        <p className="mx-auto mt-6 max-w-2xl text-lg text-slate-600">
          Add friends by email, split bills equally, by ratio, or by exact amounts,
          and let LoopLess automatically cancel out A → C → D → A debt chains
          into the fewest possible payments.
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
          <Link
            href="/signup"
            className="inline-flex h-11 items-center gap-2 rounded-md bg-slate-900 px-6 text-sm font-medium text-white hover:bg-slate-800"
          >
            Create Free Account <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/login"
            className="inline-flex w-full flex-wrap items-center gap-1.5 self-start h-auto rounded-2xl border border-slate-200/90 bg-slate-100/90 p-1.5 shadow-inner"
          >
            Sign In to Dashboard
          </Link>
        </div>

        <div className="mt-16 grid gap-6 text-left sm:grid-cols-3 items-start">
          <div className="rounded-xl border bg-white p-5 shadow-xs">
            <ShieldCheck className="mb-3 h-6 w-6 text-emerald-600" />
            <h3 className="font-semibold">Verified Accounts Only</h3>
            <p className="mt-1 text-sm text-slate-600">
              Mandatory email verification ensures every group member is real and
              auto-claims pending invites.
            </p>
          </div>
          <div className="rounded-xl border bg-white p-5 shadow-xs">
            <Users className="mb-3 h-6 w-6 text-emerald-600" />
            <h3 className="font-semibold">Flexible Bill Splits</h3>
            <p className="mt-1 text-sm text-slate-600">
              Split across A, B, C, D, E equally, by custom ratios, or exact
              rupee/dollar amounts with zero rounding errors.
            </p>
          </div>
          <div className="rounded-xl border bg-white p-5 shadow-xs">
            <RefreshCw className="mb-3 h-6 w-6 text-emerald-600" />
            <h3 className="font-semibold">Loop-Free Settlements</h3>
            <p className="mt-1 text-sm text-slate-600">
              Circular debts automatically net to zero so everyone settles up in
              minimal transfers.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
