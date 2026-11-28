export interface FairnessMemberInput {
  id: string;
  displayName: string;
  email: string;
  status: string;
}

export interface MemberFairnessStanding {
  memberId: string;
  displayName: string;
  email: string;
  netCents: number;
  paidCents: number;
  consumedCents: number;
  /** Exact equal-split bill size that brings this member's net balance back to 0 */
  zeroOutBillCents: number;
  fairnessScore: number; // 0 to 100 (higher = overdue to pay next)
  rank: number;
}

export interface NextPayerRecommendation {
  recommendedPayer: MemberFairnessStanding | null;
  runnerUpPayer: MemberFairnessStanding | null;
  standings: MemberFairnessStanding[];
  totalGroupDebtVarianceCents: number;
  isBalanced: boolean;
  activeMemberCount: number;
}

export function computeNextPayerFairness(
  members: FairnessMemberInput[],
  netBalances: Record<string, number>,
  expenses: {
    is_deleted: boolean;
    split_type: string;
    expense_entries: { member_id: string; paid_cents: number; owed_cents: number }[];
  }[]
): NextPayerRecommendation {
  const activeMembers = members.filter((m) => m.status !== 'REMOVED');
  const n = activeMembers.length;

  if (n === 0) {
    return {
      recommendedPayer: null,
      runnerUpPayer: null,
      standings: [],
      totalGroupDebtVarianceCents: 0,
      isBalanced: true,
      activeMemberCount: 0,
    };
  }

  const paidMap: Record<string, number> = {};
  const consumedMap: Record<string, number> = {};
  activeMembers.forEach((m) => {
    paidMap[m.id] = 0;
    consumedMap[m.id] = 0;
  });

  expenses
    .filter((e) => !e.is_deleted && e.split_type !== 'SETTLEMENT')
    .forEach((exp) => {
      exp.expense_entries.forEach((ent) => {
        if (paidMap[ent.member_id] !== undefined) {
          paidMap[ent.member_id] += Math.round(Number(ent.paid_cents || 0));
          consumedMap[ent.member_id] += Math.round(Number(ent.owed_cents || 0));
        }
      });
    });

  const rawList = activeMembers.map((m) => {
    const netCents = Math.round(Number(netBalances[m.id] || 0));
    // If netCents < 0 (owes money), paying an equal bill B changes net by +B*(n-1)/n.
    // Setting netCents + B*(n-1)/n = 0 => B = (-netCents * n) / (n - 1).
    const zeroOutBillCents =
      netCents < 0 && n > 1 ? Math.round((-netCents * n) / (n - 1)) : 0;

    return {
      memberId: m.id,
      displayName: m.displayName,
      email: m.email,
      netCents,
      paidCents: paidMap[m.id] || 0,
      consumedCents: consumedMap[m.id] || 0,
      zeroOutBillCents,
    };
  });

  // Sort ascending by netCents (most negative = most overdue to pick up the next tab)
  rawList.sort((a, b) => {
    if (a.netCents !== b.netCents) return a.netCents - b.netCents;
    return a.paidCents - b.paidCents;
  });

  const minNet = rawList[0].netCents;
  const maxNet = rawList[rawList.length - 1].netCents;
  const spread = Math.max(1, maxNet - minNet);

  const standings: MemberFairnessStanding[] = rawList.map((item, idx) => {
    const normalizedUrgency =
      maxNet === minNet ? 50 : Math.round(((maxNet - item.netCents) / spread) * 100);
    return {
      ...item,
      fairnessScore: normalizedUrgency,
      rank: idx + 1,
    };
  });

  const totalGroupDebtVarianceCents = standings.reduce(
    (sum, s) => sum + Math.abs(s.netCents),
    0
  );
  const isBalanced = standings.every((s) => s.netCents === 0);

  return {
    recommendedPayer: standings[0] || null,
    runnerUpPayer: standings[1] || null,
    standings,
    totalGroupDebtVarianceCents,
    isBalanced,
    activeMemberCount: n,
  };
}
