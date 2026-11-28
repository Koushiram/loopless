export interface GroupMemberNode {
  memberId: string;
  personKey: string;
  displayName: string;
  email: string;
  isCurrentUser: boolean;
}

export interface GroupLedgerInput {
  groupId: string;
  groupName: string;
  isDm: boolean;
  currency: string;
  members: GroupMemberNode[];
  entries: {
    memberId: string;
    paidCents: number;
    owedCents: number;
  }[];
}

export interface GlobalTransfer {
  id: string;
  fromKey: string;
  fromName: string;
  fromEmail: string;
  toKey: string;
  toName: string;
  toEmail: string;
  amountCents: number;
  currency: string;
  involvesCurrentUser: boolean;
  direction: 'YOU_PAY' | 'YOU_RECEIVE' | 'OTHER';
}

export interface GroupPosition {
  groupId: string;
  groupName: string;
  isDm: boolean;
  netCents: number;
}

export interface PersonGlobalBreakdown {
  personKey: string;
  displayName: string;
  email: string;
  isCurrentUser: boolean;
  netCents: number;
  groupPositions: GroupPosition[];
}

export interface GhostLoopHop {
  groupId: string;
  groupName: string;
  fromKey: string;
  fromName: string;
  toKey: string;
  toName: string;
  edgeCents: number;
}

export interface GhostNettingLoop {
  id: string;
  type: 'BILATERAL_OFFSET' | 'TRIANGULAR_CYCLE';
  dissolvableCents: number;
  currency: string;
  involvesCurrentUser: boolean;
  hops: GhostLoopHop[];
}

export interface CurrencyGlobalGraph {
  currency: string;
  rawTransferCount: number;
  simplifiedTransferCount: number;
  transfersEliminated: number;
  totalVolumeCents: number;
  ghostDissolvableCents: number;
  ghostLoops: GhostNettingLoop[];
  transfers: GlobalTransfer[];
  people: PersonGlobalBreakdown[];
}

interface LocalEdge {
  groupId: string;
  groupName: string;
  fromKey: string;
  fromName: string;
  toKey: string;
  toName: string;
  amountCents: number;
}

function countMinimumTransfers(netBalances: number[]): number {
  const debtors = netBalances.filter((n) => n < 0).map((n) => -n).sort((a, b) => b - a);
  const creditors = netBalances.filter((n) => n > 0).sort((a, b) => b - a);

  let i = 0;
  let j = 0;
  let count = 0;

  while (i < debtors.length && j < creditors.length) {
    const settled = Math.min(debtors[i], creditors[j]);
    if (settled > 0) count += 1;
    debtors[i] -= settled;
    creditors[j] -= settled;
    if (debtors[i] === 0) i += 1;
    if (creditors[j] === 0) j += 1;
  }

  return count;
}

function detectGhostLoops(
  localEdges: LocalEdge[],
  currency: string,
  currentUserKey: string
): GhostNettingLoop[] {
  const edges = localEdges.map((e) => ({ ...e }));
  const loops: GhostNettingLoop[] = [];

  // 1. Detect 2-hop bilateral cross-group loops: A -> B in Group 1 and B -> A in Group 2
  for (let i = 0; i < edges.length; i++) {
    if (edges[i].amountCents <= 0) continue;
    for (let j = i + 1; j < edges.length; j++) {
      if (edges[j].amountCents <= 0) continue;
      if (
        edges[i].groupId !== edges[j].groupId &&
        edges[i].fromKey === edges[j].toKey &&
        edges[i].toKey === edges[j].fromKey
      ) {
        const flow = Math.min(edges[i].amountCents, edges[j].amountCents);
        if (flow > 0) {
          loops.push({
            id: `bi-${edges[i].groupId}-${edges[j].groupId}-${edges[i].fromKey}-${edges[i].toKey}`,
            type: 'BILATERAL_OFFSET',
            dissolvableCents: flow,
            currency,
            involvesCurrentUser:
              edges[i].fromKey === currentUserKey || edges[i].toKey === currentUserKey,
            hops: [
              {
                groupId: edges[i].groupId,
                groupName: edges[i].groupName,
                fromKey: edges[i].fromKey,
                fromName: edges[i].fromName,
                toKey: edges[i].toKey,
                toName: edges[i].toName,
                edgeCents: flow,
              },
              {
                groupId: edges[j].groupId,
                groupName: edges[j].groupName,
                fromKey: edges[j].fromKey,
                fromName: edges[j].fromName,
                toKey: edges[j].toKey,
                toName: edges[j].toName,
                edgeCents: flow,
              },
            ],
          });
          edges[i].amountCents -= flow;
          edges[j].amountCents -= flow;
        }
      }
    }
  }

  // 2. Detect 3-hop triangular cross-group loops: A -> B -> C -> A across groups
  for (let i = 0; i < edges.length; i++) {
    if (edges[i].amountCents <= 0) continue;
    for (let j = 0; j < edges.length; j++) {
      if (i === j || edges[j].amountCents <= 0) continue;
      if (edges[i].toKey !== edges[j].fromKey) continue;
      if (edges[j].toKey === edges[i].fromKey) continue;

      for (let k = 0; k < edges.length; k++) {
        if (k === i || k === j || edges[k].amountCents <= 0) continue;
        if (edges[j].toKey !== edges[k].fromKey) continue;
        if (edges[k].toKey !== edges[i].fromKey) continue;

        const distinctGroups = new Set([
          edges[i].groupId,
          edges[j].groupId,
          edges[k].groupId,
        ]);
        if (distinctGroups.size < 2) continue;

        const flow = Math.min(
          edges[i].amountCents,
          edges[j].amountCents,
          edges[k].amountCents
        );
        if (flow > 0) {
          loops.push({
            id: `tri-${edges[i].groupId}-${edges[j].groupId}-${edges[k].groupId}-${edges[i].fromKey}`,
            type: 'TRIANGULAR_CYCLE',
            dissolvableCents: flow,
            currency,
            involvesCurrentUser:
              edges[i].fromKey === currentUserKey ||
              edges[j].fromKey === currentUserKey ||
              edges[k].fromKey === currentUserKey,
            hops: [
              {
                groupId: edges[i].groupId,
                groupName: edges[i].groupName,
                fromKey: edges[i].fromKey,
                fromName: edges[i].fromName,
                toKey: edges[i].toKey,
                toName: edges[i].toName,
                edgeCents: flow,
              },
              {
                groupId: edges[j].groupId,
                groupName: edges[j].groupName,
                fromKey: edges[j].fromKey,
                fromName: edges[j].fromName,
                toKey: edges[j].toKey,
                toName: edges[j].toName,
                edgeCents: flow,
              },
              {
                groupId: edges[k].groupId,
                groupName: edges[k].groupName,
                fromKey: edges[k].fromKey,
                fromName: edges[k].fromName,
                toKey: edges[k].toKey,
                toName: edges[k].toName,
                edgeCents: flow,
              },
            ],
          });
          edges[i].amountCents -= flow;
          edges[j].amountCents -= flow;
          edges[k].amountCents -= flow;
        }
      }
    }
  }

  return loops;
}

export function solveGlobalDebts(
  groups: GroupLedgerInput[],
  currentUserKey: string
): CurrencyGlobalGraph[] {
  const byCurrency: Record<string, GroupLedgerInput[]> = {};
  for (const g of groups) {
    const curr = (g.currency || 'INR').toUpperCase();
    if (!byCurrency[curr]) byCurrency[curr] = [];
    byCurrency[curr].push(g);
  }

  const results: CurrencyGlobalGraph[] = [];

  for (const [currency, currGroups] of Object.entries(byCurrency)) {
    let rawTransferCount = 0;
    const allLocalEdges: LocalEdge[] = [];

    const personMap: Record<
      string,
      {
        personKey: string;
        displayName: string;
        email: string;
        isCurrentUser: boolean;
        netCents: number;
        groupPositions: GroupPosition[];
      }
    > = {};

    for (const group of currGroups) {
      const memberById: Record<string, GroupMemberNode> = {};
      const localNetByMember: Record<string, number> = {};

      for (const m of group.members) {
        memberById[m.memberId] = m;
        localNetByMember[m.memberId] = 0;
      }

      for (const ent of group.entries) {
        if (localNetByMember[ent.memberId] === undefined) continue;
        localNetByMember[ent.memberId] +=
          Math.round(Number(ent.paidCents || 0)) -
          Math.round(Number(ent.owedCents || 0));
      }

      rawTransferCount += countMinimumTransfers(Object.values(localNetByMember));

      // Extract local simplified directed edges inside this group for Ghost Loop detection
      const localDebtors = Object.entries(localNetByMember)
        .filter(([, net]) => net < 0)
        .map(([memberId, net]) => ({ node: memberById[memberId], remaining: -net }))
        .filter((x) => Boolean(x.node))
        .sort((a, b) => b.remaining - a.remaining);

      const localCreditors = Object.entries(localNetByMember)
        .filter(([, net]) => net > 0)
        .map(([memberId, net]) => ({ node: memberById[memberId], remaining: net }))
        .filter((x) => Boolean(x.node))
        .sort((a, b) => b.remaining - a.remaining);

      let ld = 0;
      let lc = 0;
      while (ld < localDebtors.length && lc < localCreditors.length) {
        const amt = Math.min(localDebtors[ld].remaining, localCreditors[lc].remaining);
        if (amt > 0) {
          allLocalEdges.push({
            groupId: group.groupId,
            groupName: group.groupName,
            fromKey: localDebtors[ld].node.personKey,
            fromName: localDebtors[ld].node.displayName,
            toKey: localCreditors[lc].node.personKey,
            toName: localCreditors[lc].node.displayName,
            amountCents: amt,
          });
        }
        localDebtors[ld].remaining -= amt;
        localCreditors[lc].remaining -= amt;
        if (localDebtors[ld].remaining === 0) ld += 1;
        if (localCreditors[lc].remaining === 0) lc += 1;
      }

      for (const [memberId, localNet] of Object.entries(localNetByMember)) {
        const node = memberById[memberId];
        if (!node) continue;

        if (!personMap[node.personKey]) {
          personMap[node.personKey] = {
            personKey: node.personKey,
            displayName: node.displayName,
            email: node.email,
            isCurrentUser: node.isCurrentUser || node.personKey === currentUserKey,
            netCents: 0,
            groupPositions: [],
          };
        } else if (node.isCurrentUser) {
          personMap[node.personKey].isCurrentUser = true;
        }

        personMap[node.personKey].netCents += localNet;
        if (localNet !== 0) {
          personMap[node.personKey].groupPositions.push({
            groupId: group.groupId,
            groupName: group.groupName,
            isDm: group.isDm,
            netCents: localNet,
          });
        }
      }
    }

    const ghostLoops = detectGhostLoops(allLocalEdges, currency, currentUserKey);
    const ghostDissolvableCents = ghostLoops.reduce(
      (sum, loop) => sum + loop.dissolvableCents * loop.hops.length,
      0
    );

    const people = Object.values(personMap).sort(
      (a, b) => Math.abs(b.netCents) - Math.abs(a.netCents)
    );

    const debtors = people
      .filter((p) => p.netCents < 0)
      .map((p) => ({ person: p, remaining: -p.netCents }))
      .sort((a, b) => b.remaining - a.remaining);

    const creditors = people
      .filter((p) => p.netCents > 0)
      .map((p) => ({ person: p, remaining: p.netCents }))
      .sort((a, b) => b.remaining - a.remaining);

    const transfers: GlobalTransfer[] = [];
    let dIdx = 0;
    let cIdx = 0;

    while (dIdx < debtors.length && cIdx < creditors.length) {
      const debtor = debtors[dIdx];
      const creditor = creditors[cIdx];
      const amountCents = Math.min(debtor.remaining, creditor.remaining);

      if (amountCents > 0) {
        const isFromMe = debtor.person.isCurrentUser;
        const isToMe = creditor.person.isCurrentUser;
        transfers.push({
          id: debtor.person.personKey + '->' + creditor.person.personKey + ':' + currency,
          fromKey: debtor.person.personKey,
          fromName: debtor.person.displayName,
          fromEmail: debtor.person.email,
          toKey: creditor.person.personKey,
          toName: creditor.person.displayName,
          toEmail: creditor.person.email,
          amountCents,
          currency,
          involvesCurrentUser: isFromMe || isToMe,
          direction: isFromMe ? 'YOU_PAY' : isToMe ? 'YOU_RECEIVE' : 'OTHER',
        });
      }

      debtor.remaining -= amountCents;
      creditor.remaining -= amountCents;
      if (debtor.remaining === 0) dIdx += 1;
      if (creditor.remaining === 0) cIdx += 1;
    }

    const totalVolumeCents = transfers.reduce((s, t) => s + t.amountCents, 0);
    const simplifiedTransferCount = transfers.length;
    const transfersEliminated = Math.max(0, rawTransferCount - simplifiedTransferCount);

    results.push({
      currency,
      rawTransferCount,
      simplifiedTransferCount,
      transfersEliminated,
      totalVolumeCents,
      ghostDissolvableCents,
      ghostLoops,
      transfers,
      people: people.filter((p) => p.netCents !== 0 || p.groupPositions.length > 0),
    });
  }

  return results;
}
