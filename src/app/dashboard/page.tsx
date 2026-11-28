import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { ensureVerifiedProfile } from './actions';
import { OverallBalanceBanner } from '@/components/overall-balance-banner';
import { DashboardInsightsDeck } from '@/components/dashboard-insights-deck';
import { GlobalDebtSolverCard } from '@/components/global-debt-solver-card';

export default async function DashboardHomePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  await ensureVerifiedProfile();

  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  const accountName =
    String(
      profile?.full_name ||
        profile?.display_name ||
        profile?.name ||
        user.user_metadata?.full_name ||
        user.user_metadata?.name ||
        (user.email ? user.email.split('@')[0] : '')
    ).trim() || 'Account Holder';

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <OverallBalanceBanner
        scope="ALL"
        accountName={accountName}
        accountId={user.id}
      />
      <GlobalDebtSolverCard />
      <DashboardInsightsDeck />
    </main>
  );
}
