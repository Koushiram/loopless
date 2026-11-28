import { notifyGroupMembers } from '@/lib/notifications';
import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import {
  GroupLedgerInput,
  solveGlobalDebts,
} from '@/lib/finance/global-debt-solver';

function canonicalKey(userId?: string | null, email?: string | null): string {
  if (userId) return 'uid:' + userId;
  return 'email:' + String(email || '').trim().toLowerCase();
}

async function loadUserLedgers(supabase: any, user: any) {
  const currentUserKey = canonicalKey(user.id, user.email);

  const { data: myMemberships } = await supabase
    .from('group_members')
    .select('group_id, groups ( id, name, currency, invite_code )')
    .eq('user_id', user.id)
    .eq('status', 'ACTIVE');

  const groupMetaMap: Record<
    string,
    { id: string; name: string; currency: string; isDm: boolean }
  > = {};

  (myMemberships || []).forEach((row: any) => {
    const g = Array.isArray(row.groups) ? row.groups[0] : row.groups;
    if (!g?.id) return;
    const isDm =
      typeof g.invite_code === 'string' && g.invite_code.startsWith('dm_');
    groupMetaMap[g.id] = {
      id: g.id,
      name: isDm ? '1-on-1 (' + g.name + ')' : g.name,
      currency: (g.currency || 'INR').toUpperCase(),
      isDm,
    };
  });

  const groupIds = Object.keys(groupMetaMap);
  if (groupIds.length === 0) {
    return { currentUserKey, ledgers: [] as GroupLedgerInput[] };
  }

  const [{ data: allMembers }, { data: allExpenses }] = await Promise.all([
    supabase
      .from('group_members')
      .select('id, group_id, user_id, invited_email, display_name, status')
      .in('group_id', groupIds)
      .neq('status', 'REMOVED'),
    supabase
      .from('expenses')
      .select(
        'id, group_id, is_deleted, expense_entries ( member_id, paid_cents, owed_cents )'
      )
      .in('group_id', groupIds)
      .eq('is_deleted', false),
  ]);

  const membersByGroup: Record<string, any[]> = {};
  (allMembers || []).forEach((m: any) => {
    if (!membersByGroup[m.group_id]) membersByGroup[m.group_id] = [];
    membersByGroup[m.group_id].push(m);
  });

  const entriesByGroup: Record<string, any[]> = {};
  (allExpenses || []).forEach((exp: any) => {
    if (!entriesByGroup[exp.group_id]) entriesByGroup[exp.group_id] = [];
    (exp.expense_entries || []).forEach((ent: any) => {
      entriesByGroup[exp.group_id].push(ent);
    });
  });

  const ledgers: GroupLedgerInput[] = groupIds.map((gId) => {
    const meta = groupMetaMap[gId];
    const members = (membersByGroup[gId] || []).map((m: any) => {
      const pKey = canonicalKey(m.user_id, m.invited_email);
      const isMe =
        pKey === currentUserKey ||
        (Boolean(user.email) &&
          String(m.invited_email || '').toLowerCase() ===
            user.email.toLowerCase());
      return {
        memberId: m.id,
        personKey: isMe ? currentUserKey : pKey,
        displayName: m.display_name || m.invited_email || 'Member',
        email: m.invited_email || '',
        isCurrentUser: isMe,
      };
    });

    return {
      groupId: meta.id,
      groupName: meta.name,
      isDm: meta.isDm,
      currency: meta.currency,
      members,
      entries: entriesByGroup[gId] || [],
    };
  });

  return { currentUserKey, ledgers };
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

    const { currentUserKey, ledgers } = await loadUserLedgers(supabase, user);
    const graphs = solveGlobalDebts(ledgers, currentUserKey);

    const currentUserName =
      (user.user_metadata?.full_name as string) ||
      (user.email ? user.email.split('@')[0] : 'LoopLess Member');

    return NextResponse.json({
      currentUserKey,
      currentUserId: user.id,
      currentUserName,
      graphs,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to compute global debt graph.' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const currency = String(body.currency || 'INR').toUpperCase();
    const { currentUserKey, ledgers } = await loadUserLedgers(supabase, user);
    const currencyLedgers = ledgers.filter((l) => l.currency === currency);
    const touchedGroups = new Set<string>();

    async function insertGroupSettlement(
      groupId: string,
      payerMemberId: string,
      receiverMemberId: string,
      cents: number,
      title: string
    ) {
      if (cents <= 0) return;
      const { data: exp, error: expErr } = await supabase
        .from('expenses')
        .insert({
          group_id: groupId,
          title,
          total_cents: cents,
          split_type: 'SETTLEMENT',
          created_by: user!.id,
        })
        .select('id')
        .single();

      if (expErr || !exp) {
        throw new Error(expErr?.message || 'Failed to record global settlement.');
      }

      const { error: entErr } = await supabase.from('expense_entries').insert([
        {
          expense_id: exp.id,
          member_id: payerMemberId,
          paid_cents: cents,
          owed_cents: 0,
          ratio_value: 1,
        },
        {
          expense_id: exp.id,
          member_id: receiverMemberId,
          paid_cents: 0,
          owed_cents: cents,
          ratio_value: 1,
        },
      ]);

      if (entErr) {
        throw new Error(entErr.message);
      }

      touchedGroups.add(groupId);
      await notifyGroupMembers({
        groupId,
        actorUserId: user!.id,
        actorEmail: user!.email,
        eventType: 'SETTLEMENT_RECORDED',
        title: 'Ghost Netting Settlement Recorded',
        message:
          title +
          ' (' +
          (cents / 100).toFixed(2) +
          ' ' +
          currency +
          ') updated group balances.',
      });
    }

    // Action 1: Auto-dissolve closed cross-ledger Ghost Loops with zero cash transfers
    if (body.action === 'DISSOLVE_GHOST_LOOPS') {
      const graphs = solveGlobalDebts(currencyLedgers, currentUserKey);
      const targetGraph = graphs.find((g) => g.currency === currency);
      const loopsToDissolve = (targetGraph?.ghostLoops || []).filter(
        (l) => !body.loopId || l.id === body.loopId
      );

      if (loopsToDissolve.length === 0) {
        return NextResponse.json(
          { error: 'No active cross-ledger ghost loops found to dissolve.' },
          { status: 400 }
        );
      }

      let dissolvedCount = 0;
      for (const loop of loopsToDissolve) {
        for (const hop of loop.hops) {
          const ledger = currencyLedgers.find((l) => l.groupId === hop.groupId);
          if (!ledger) continue;
          const fromMember = ledger.members.find((m) => m.personKey === hop.fromKey);
          const toMember = ledger.members.find((m) => m.personKey === hop.toKey);
          if (!fromMember || !toMember) continue;

          await insertGroupSettlement(
            hop.groupId,
            fromMember.memberId,
            toMember.memberId,
            hop.edgeCents,
            'Ghost Netting Auto-Clear'
          );
        }
        dissolvedCount += 1;
      }

      revalidatePath('/dashboard');
      revalidatePath('/dashboard/friends');
      revalidatePath('/dashboard/activity');
      touchedGroups.forEach((gId) => revalidatePath('/dashboard/groups/' + gId));

      return NextResponse.json({ ok: true, dissolvedCount });
    }

    // Action 2: Settle a simplified residual cross-group vector
    const fromKey = String(body.fromKey || '');
    const toKey = String(body.toKey || '');
    const amountCents = Math.round(Number(body.amountCents || 0));

    if (!fromKey || !toKey || amountCents <= 0) {
      return NextResponse.json(
        { error: 'Invalid settlement parameters.' },
        { status: 400 }
      );
    }

    if (fromKey !== currentUserKey && toKey !== currentUserKey) {
      return NextResponse.json(
        { error: 'You can only settle transfers that involve your account.' },
        { status: 403 }
      );
    }

    const sharedGroups = currencyLedgers
      .map((g) => {
        const fromMember = g.members.find((m) => m.personKey === fromKey);
        const toMember = g.members.find((m) => m.personKey === toKey);
        if (!fromMember || !toMember) return null;

        let fromNet = 0;
        let toNet = 0;
        g.entries.forEach((e) => {
          const delta =
            Math.round(Number(e.paidCents || 0)) -
            Math.round(Number(e.owedCents || 0));
          if (e.memberId === fromMember.memberId) fromNet += delta;
          if (e.memberId === toMember.memberId) toNet += delta;
        });

        return {
          group: g,
          fromMember,
          toMember,
          fromNet,
          toNet,
        };
      })
      .filter(Boolean) as {
      group: GroupLedgerInput;
      fromMember: any;
      toMember: any;
      fromNet: number;
      toNet: number;
    }[];

    if (sharedGroups.length > 0) {
      for (const sg of sharedGroups) {
        if (sg.fromNet < 0 && sg.toNet > 0) {
          const clearCents = Math.min(-sg.fromNet, sg.toNet);
          await insertGroupSettlement(
            sg.group.groupId,
            sg.fromMember.memberId,
            sg.toMember.memberId,
            clearCents,
            'Global Cross-Group Settlement'
          );
        } else if (sg.fromNet > 0 && sg.toNet < 0) {
          const reverseClearCents = Math.min(sg.fromNet, -sg.toNet);
          await insertGroupSettlement(
            sg.group.groupId,
            sg.toMember.memberId,
            sg.fromMember.memberId,
            reverseClearCents,
            'Global Cross-Group Offset'
          );
        }
      }

      const refreshed = await loadUserLedgers(supabase, user);
      const updatedGraphs = solveGlobalDebts(refreshed.ledgers, currentUserKey);
      const targetGraph = updatedGraphs.find((g) => g.currency === currency);
      const remainingTransfer = targetGraph?.transfers.find(
        (t) => t.fromKey === fromKey && t.toKey === toKey
      );

      if (remainingTransfer && remainingTransfer.amountCents > 0) {
        const primary =
          sharedGroups.find((sg) => sg.group.isDm) || sharedGroups[0];
        await insertGroupSettlement(
          primary.group.groupId,
          primary.fromMember.memberId,
          primary.toMember.memberId,
          remainingTransfer.amountCents,
          'Global Cross-Group Settlement'
        );
      }
    } else {
      let settledCircular = false;
      for (const gA of currencyLedgers) {
        const fromA = gA.members.find((m) => m.personKey === fromKey);
        if (!fromA) continue;

        for (const bridge of gA.members) {
          if (bridge.personKey === fromKey || bridge.personKey === toKey) continue;

          const gB = currencyLedgers.find(
            (g) =>
              g.groupId !== gA.groupId &&
              g.members.some((m) => m.personKey === bridge.personKey) &&
              g.members.some((m) => m.personKey === toKey)
          );

          if (gB) {
            const bridgeB = gB.members.find(
              (m) => m.personKey === bridge.personKey
            )!;
            const toB = gB.members.find((m) => m.personKey === toKey)!;

            await insertGroupSettlement(
              gA.groupId,
              fromA.memberId,
              bridge.memberId,
              amountCents,
              'Global Circular Settlement via ' + toB.displayName
            );
            await insertGroupSettlement(
              gB.groupId,
              bridgeB.memberId,
              toB.memberId,
              amountCents,
              'Global Circular Settlement from ' + fromA.displayName
            );
            settledCircular = true;
            break;
          }
        }
        if (settledCircular) break;
      }

      if (!settledCircular) {
        return NextResponse.json(
          {
            error:
              'Could not find a connecting group path to settle this cross-group transfer.',
          },
          { status: 400 }
        );
      }
    }

    revalidatePath('/dashboard');
    revalidatePath('/dashboard/friends');
    revalidatePath('/dashboard/activity');
    touchedGroups.forEach((gId) =>
      revalidatePath('/dashboard/groups/' + gId)
    );

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to settle global transfer.' },
      { status: 500 }
    );
  }
}
