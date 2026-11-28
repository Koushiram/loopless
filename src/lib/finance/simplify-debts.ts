export interface LedgerEntryInput {
  memberId: string;
  paidCents: number;
  owedCents: number;
}

export interface ExpenseInput {
  id: string;
  isDeleted?: boolean;
  entries: LedgerEntryInput[];
}

export interface DebtEdge {
  fromMemberId: string;
  toMemberId: string;
  amountCents: number;
}

export interface SimplificationResult {
  netBalances: Record<string, number>;
  rawEdges: DebtEdge[];
  simplifiedEdges: DebtEdge[];
  totalRawVolumeCents: number;
  totalSimplifiedVolumeCents: number;
  loopsEliminatedCents: number;
  transfersSaved: number;
}

export function formatCurrency(cents: number, currency = 'INR'): string {
  cents = Number.isFinite(Number(cents)) ? Number(cents) : 0;
  const amount = cents / 100;
  try {
    return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
      style: 'currency',
      currency,
      minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return currency + ' ' + amount.toFixed(2);
  }
}

export function calculateEqualSplit(totalCents: number, memberIds: string[]): Record<string, number> {
  const count = memberIds.length;
  if (count === 0) return {};
  const base = Math.floor(totalCents / count);
  const remainder = totalCents - base * count;
  const result: Record<string, number> = {};
  memberIds.forEach((id, idx) => {
    result[id] = base + (idx < remainder ? 1 : 0);
  });
  return result;
}

export function calculateRatioSplit(
  totalCents: number,
  ratios: { memberId: string; weight: number }[]
): Record<string, number> {
  const active = ratios.filter((r) => r.weight > 0);
  const totalWeight = active.reduce((sum, r) => sum + r.weight, 0);
  const result: Record<string, number> = {};
  ratios.forEach((r) => (result[r.memberId] = 0));

  if (active.length === 0 || totalWeight <= 0) return result;

  let allocated = 0;
  const remainders: { memberId: string; frac: number }[] = [];

  for (const item of active) {
    const exact = (totalCents * item.weight) / totalWeight;
    const floored = Math.floor(exact);
    result[item.memberId] = floored;
    allocated += floored;
    remainders.push({ memberId: item.memberId, frac: exact - floored });
  }

  remainders.sort((a, b) => b.frac - a.frac);
  const left = totalCents - allocated;
  for (let i = 0; i < left; i++) {
    result[remainders[i % remainders.length].memberId] += 1;
  }

  return result;
}

export function simplifyGroupDebts(expenses: ExpenseInput[]): SimplificationResult {
  const netBalances: Record<string, number> = {};
  const pairMatrix: Record<string, Record<string, number>> = {};

  for (const exp of expenses) {
    if (exp.isDeleted) continue;

    for (const entry of exp.entries) {
      netBalances[entry.memberId] =
        (netBalances[entry.memberId] || 0) + (entry.paidCents - entry.owedCents);
    }

    const payers = exp.entries
      .map((e) => ({ memberId: e.memberId, surplus: e.paidCents - e.owedCents }))
      .filter((e) => e.surplus > 0);

    const borrowers = exp.entries
      .map((e) => ({ memberId: e.memberId, deficit: e.owedCents - e.paidCents }))
      .filter((e) => e.deficit > 0);

    const totalSurplus = payers.reduce((s, p) => s + p.surplus, 0);
    if (totalSurplus > 0) {
      for (const b of borrowers) {
        let remainingDeficit = b.deficit;
        payers.forEach((p, idx) => {
          const share =
            idx === payers.length - 1
              ? remainingDeficit
              : Math.round((b.deficit * p.surplus) / totalSurplus);
          remainingDeficit -= share;
          if (share > 0 && b.memberId !== p.memberId) {
            pairMatrix[b.memberId] = pairMatrix[b.memberId] || {};
            pairMatrix[b.memberId][p.memberId] =
              (pairMatrix[b.memberId][p.memberId] || 0) + share;
          }
        });
      }
    }
  }

  const rawEdges: DebtEdge[] = [];
  const members = Object.keys(netBalances);
  for (let i = 0; i < members.length; i++) {
    for (let j = i + 1; j < members.length; j++) {
      const a = members[i];
      const b = members[j];
      const aOwesB = pairMatrix[a]?.[b] || 0;
      const bOwesA = pairMatrix[b]?.[a] || 0;
      if (aOwesB > bOwesA) {
        rawEdges.push({ fromMemberId: a, toMemberId: b, amountCents: aOwesB - bOwesA });
      } else if (bOwesA > aOwesB) {
        rawEdges.push({ fromMemberId: b, toMemberId: a, amountCents: bOwesA - aOwesB });
      }
    }
  }

  const debtors: { memberId: string; amount: number }[] = [];
  const creditors: { memberId: string; amount: number }[] = [];

  for (const [memberId, net] of Object.entries(netBalances)) {
    if (net < 0) debtors.push({ memberId, amount: -net });
    else if (net > 0) creditors.push({ memberId, amount: net });
  }

  const simplifiedEdges: DebtEdge[] = [];

  while (debtors.length > 0 && creditors.length > 0) {
    debtors.sort((a, b) => b.amount - a.amount);
    creditors.sort((a, b) => b.amount - a.amount);

    const debtor = debtors[0];
    const creditor = creditors[0];
    const settleAmount = Math.min(debtor.amount, creditor.amount);

    if (settleAmount > 0) {
      simplifiedEdges.push({
        fromMemberId: debtor.memberId,
        toMemberId: creditor.memberId,
        amountCents: settleAmount,
      });
    }

    debtor.amount -= settleAmount;
    creditor.amount -= settleAmount;

    if (debtor.amount === 0) debtors.shift();
    if (creditor.amount === 0) creditors.shift();
  }

  const totalRawVolumeCents = rawEdges.reduce((s, e) => s + e.amountCents, 0);
  const totalSimplifiedVolumeCents = simplifiedEdges.reduce((s, e) => s + e.amountCents, 0);

  return {
    netBalances,
    rawEdges,
    simplifiedEdges,
    totalRawVolumeCents,
    totalSimplifiedVolumeCents,
    loopsEliminatedCents: Math.max(0, totalRawVolumeCents - totalSimplifiedVolumeCents),
    transfersSaved: Math.max(0, rawEdges.length - simplifiedEdges.length),
  };
}
