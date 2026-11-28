import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export interface MonthlyTrendPoint {
  key: string;
  label: string;
  groupSpendCents: number;
  myShareCents: number;
  myPaidCents: number;
  billCount: number;
}

export interface ContributorStat {
  personKey: string;
  displayName: string;
  isMe: boolean;
  totalPaidCents: number;
  totalOwedCents: number;
  netCents: number;
  billsPaidCount: number;
  sharePercent: number;
}

export interface CurrencyInsights {
  currency: string;
  totalGroupSpendCents: number;
  myTotalPaidCents: number;
  myTotalShareCents: number;
  settlementCount: number;
  expenseCount: number;
  healthScore: number;
  healthLabel: string;
  frontingRatioPercent: number;
  monthlyTrend: MonthlyTrendPoint[];
  contributors: ContributorStat[];
}

function getLastSixMonths(): { key: string; label: string }[] {
  const result: { key: string; label: string }[] = [];
  const now = new Date();
  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key =
      d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
    const label = d.toLocaleString('en-US', { month: 'short' });
    result.push({ key, label });
  }
  return result;
}

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const userEmail = (user.email || '').trim().toLowerCase();
    const memberFilter = userEmail
      ? 'user_id.eq.' + user.id + ',invited_email.ilike.' + userEmail
      : 'user_id.eq.' + user.id;

    const { data: myMemberships } = await supabase
      .from('group_members')
      .select('id, group_id, status')
      .or(memberFilter)
      .neq('status', 'REMOVED');

    const activeMyMemberships = myMemberships || [];
    const groupIds = Array.from(
      new Set(activeMyMemberships.map((m: any) => m.group_id).filter(Boolean))
    );

    if (groupIds.length === 0) {
      return NextResponse.json({ insights: [] });
    }

    const myMemberIds = new Set(activeMyMemberships.map((m: any) => m.id));

    const [{ data: groups }, { data: allMembers }, { data: expenses }] =
      await Promise.all([
        supabase.from('groups').select('id, name, currency').in('id', groupIds),
        supabase
          .from('group_members')
          .select('id, group_id, user_id, invited_email, display_name')
          .in('group_id', groupIds),
        supabase
          .from('expenses')
          .select(
            'id, group_id, title, total_cents, split_type, is_deleted, created_at, expense_entries ( member_id, paid_cents, owed_cents )'
          )
          .in('group_id', groupIds),
      ]);

    const currencyByGroup: Record<string, string> = {};
    (groups || []).forEach((g: any) => {
      currencyByGroup[g.id] = (g.currency || 'INR').toUpperCase();
    });

    const memberMeta: Record<
      string,
      { personKey: string; displayName: string; isMe: boolean }
    > = {};

    (allMembers || []).forEach((m: any) => {
      const isMe =
        myMemberIds.has(m.id) ||
        m.user_id === user.id ||
        (userEmail &&
          String(m.invited_email || '').trim().toLowerCase() === userEmail);

      const personKey = isMe
        ? 'ME'
        : m.user_id
        ? 'uid:' + m.user_id
        : 'email:' + String(m.invited_email || m.id).toLowerCase();

      const cleanName =
        String(m.display_name || '').trim() ||
        (m.invited_email ? String(m.invited_email).split('@')[0] : 'Member');

      memberMeta[m.id] = {
        personKey,
        displayName: isMe ? cleanName + ' (You)' : cleanName,
        isMe: Boolean(isMe),
      };
    });

    const months = getLastSixMonths();
    const bucketByCurrency: Record<
      string,
      {
        totalGroupSpendCents: number;
        myTotalPaidCents: number;
        myTotalShareCents: number;
        settlementCount: number;
        expenseCount: number;
        monthMap: Record<string, MonthlyTrendPoint>;
        contribMap: Record<string, ContributorStat>;
      }
    > = {};

    function ensureBucket(curr: string) {
      if (!bucketByCurrency[curr]) {
        const monthMap: Record<string, MonthlyTrendPoint> = {};
        months.forEach((mo) => {
          monthMap[mo.key] = {
            key: mo.key,
            label: mo.label,
            groupSpendCents: 0,
            myShareCents: 0,
            myPaidCents: 0,
            billCount: 0,
          };
        });
        bucketByCurrency[curr] = {
          totalGroupSpendCents: 0,
          myTotalPaidCents: 0,
          myTotalShareCents: 0,
          settlementCount: 0,
          expenseCount: 0,
          monthMap,
          contribMap: {},
        };
      }
      return bucketByCurrency[curr];
    }

    (groups || []).forEach((g: any) => {
      ensureBucket((g.currency || 'INR').toUpperCase());
    });

    (expenses || []).forEach((exp: any) => {
      if (exp.is_deleted) return;
      const curr = currencyByGroup[exp.group_id] || 'INR';
      const bucket = ensureBucket(curr);
      const isSettlement =
        String(exp.split_type || '').toUpperCase() === 'SETTLEMENT';

      if (isSettlement) {
        bucket.settlementCount += 1;
        return;
      }

      const totalCents = Math.max(0, Math.round(Number(exp.total_cents || 0)));
      bucket.totalGroupSpendCents += totalCents;
      bucket.expenseCount += 1;

      const created = exp.created_at ? new Date(exp.created_at) : new Date();
      const mKey =
        created.getFullYear() +
        '-' +
        String(created.getMonth() + 1).padStart(2, '0');

      if (bucket.monthMap[mKey]) {
        bucket.monthMap[mKey].groupSpendCents += totalCents;
        bucket.monthMap[mKey].billCount += 1;
      }

      (exp.expense_entries || []).forEach((ent: any) => {
        const meta = memberMeta[ent.member_id] || {
          personKey: ent.member_id,
          displayName: 'Member',
          isMe: myMemberIds.has(ent.member_id),
        };

        const paid = Math.max(0, Math.round(Number(ent.paid_cents || 0)));
        const owed = Math.max(0, Math.round(Number(ent.owed_cents || 0)));

        if (meta.isMe) {
          bucket.myTotalPaidCents += paid;
          bucket.myTotalShareCents += owed;
          if (bucket.monthMap[mKey]) {
            bucket.monthMap[mKey].myPaidCents += paid;
            bucket.monthMap[mKey].myShareCents += owed;
          }
        }

        if (!bucket.contribMap[meta.personKey]) {
          bucket.contribMap[meta.personKey] = {
            personKey: meta.personKey,
            displayName: meta.displayName,
            isMe: meta.isMe,
            totalPaidCents: 0,
            totalOwedCents: 0,
            netCents: 0,
            billsPaidCount: 0,
            sharePercent: 0,
          };
        }

        const cStat = bucket.contribMap[meta.personKey];
        cStat.totalPaidCents += paid;
        cStat.totalOwedCents += owed;
        cStat.netCents = cStat.totalPaidCents - cStat.totalOwedCents;
        if (paid > 0) {
          cStat.billsPaidCount += 1;
        }
      });
    });

    const insights: CurrencyInsights[] = Object.entries(bucketByCurrency).map(
      ([currency, b]) => {
        const denom = b.totalGroupSpendCents || 1;
        const contributors = Object.values(b.contribMap)
          .sort((a, c) => c.totalPaidCents - a.totalPaidCents)
          .map((item) => ({
            ...item,
            sharePercent: Math.round((item.totalPaidCents / denom) * 100),
          }));

        // Compute LoopLess FinTech Health Score (0-100)
        const netOwedByMe = Math.max(
          0,
          b.myTotalShareCents - b.myTotalPaidCents
        );
        const debtRatio =
          b.myTotalShareCents > 0 ? netOwedByMe / b.myTotalShareCents : 0;
        const settlementBonus = Math.min(12, b.settlementCount * 4);
        const rawScore = Math.round(
          Math.max(45, Math.min(100, 92 - debtRatio * 40 + settlementBonus))
        );

        const healthLabel =
          rawScore >= 90
            ? 'Prime Standing'
            : rawScore >= 75
            ? 'Healthy Velocity'
            : 'Needs Settlement';

        const frontingRatioPercent =
          b.myTotalShareCents > 0
            ? Math.round((b.myTotalPaidCents / b.myTotalShareCents) * 100)
            : 100;

        return {
          currency,
          totalGroupSpendCents: b.totalGroupSpendCents,
          myTotalPaidCents: b.myTotalPaidCents,
          myTotalShareCents: b.myTotalShareCents,
          settlementCount: b.settlementCount,
          expenseCount: b.expenseCount,
          healthScore: rawScore,
          healthLabel,
          frontingRatioPercent,
          monthlyTrend: months.map((m) => b.monthMap[m.key]),
          contributors,
        };
      }
    );

    return NextResponse.json({ insights });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to compute dashboard insights.' },
      { status: 500 }
    );
  }
}
