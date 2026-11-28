import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

function classifyTitle(title: string): string {
  const t = title.toLowerCase();
  if (/(flight|airport|uber|ola|cab|taxi|train|bus|fuel|petrol|diesel|metro|parking|toll)/.test(t)) {
    return 'Travel & Transit';
  }
  if (/(dinner|lunch|breakfast|food|cafe|coffee|restaurant|pizza|burger|swiggy|zomato|drinks|grocer)/.test(t)) {
    return 'Food & Dining';
  }
  if (/(hotel|airbnb|stay|resort|rent|villa|hostel|booking)/.test(t)) {
    return 'Stay & Housing';
  }
  if (/(tax|bill|electric|wifi|internet|water|utility|subscription|recharge)/.test(t)) {
    return 'Bills & Utilities';
  }
  if (/(movie|game|concert|ticket|party|club|bowling|event)/.test(t)) {
    return 'Entertainment';
  }
  return 'General Shared';
}

function formatMoney(cents: number, currency: string): string {
  const amount = (cents / 100).toFixed(2);
  if (currency === 'INR') return '₹' + amount;
  if (currency === 'USD') return '$' + amount;
  if (currency === 'EUR') return '€' + amount;
  if (currency === 'GBP') return '£' + amount;
  if (currency === 'AUD') return 'A$' + amount;
  return currency + ' ' + amount;
}

async function buildSpendDigest(groupId?: string | null) {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: 'Unauthorized. Please sign in again.' }, { status: 401 });
  }

  const userEmail = (user.email || '').trim().toLowerCase();
  const memberFilter = userEmail
    ? 'user_id.eq.' + user.id + ',invited_email.ilike.' + userEmail
    : 'user_id.eq.' + user.id;

  const { data: memberships, error: memError } = await supabase
    .from('group_members')
    .select('id, group_id, status')
    .or(memberFilter);

  if (memError) {
    return NextResponse.json(
      { error: 'Unable to load group memberships: ' + memError.message },
      { status: 500 }
    );
  }

  const activeMemberships = (memberships || []).filter((m: any) => {
    if (String(m.status || '').toUpperCase() === 'REMOVED') return false;
    if (groupId && groupId !== 'all' && groupId !== 'global' && m.group_id !== groupId) return false;
    return Boolean(m.group_id);
  });

  const groupIds = Array.from(new Set(activeMemberships.map((m: any) => m.group_id)));

  if (groupIds.length === 0) {
    const emptySummary = 'No shared expenses recorded in the last 30 days yet.';
    return NextResponse.json({
      summary: emptySummary,
      digest: emptySummary,
      overview: emptySummary,
      narrative: emptySummary,
      highlights: ['Add expenses in any group or friend ledger to generate your 30-day AI spend digest.'],
      insights: ['Add expenses in any group or friend ledger to generate your 30-day AI spend digest.'],
      bullets: ['Add expenses in any group or friend ledger to generate your 30-day AI spend digest.'],
      recommendations: ['Use Receipt Scan or Quick Split to categorize shared bills automatically.'],
      tips: ['Use Receipt Scan or Quick Split to categorize shared bills automatically.'],
      categories: [],
      totalSpendCents: 0,
      myShareCents: 0,
      myPaidCents: 0,
      billCount: 0,
      expenseCount: 0,
      currency: 'INR',
    });
  }

  const myMemberIds = new Set(activeMemberships.map((m: any) => m.id));
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

  const { data: groups } = await supabase
    .from('groups')
    .select('id, name, currency')
    .in('id', groupIds);

  const { data: expenses, error: expError } = await supabase
    .from('expenses')
    .select('id, group_id, title, total_cents, split_type, is_deleted, created_at')
    .in('group_id', groupIds)
    .gte('created_at', thirtyDaysAgo)
    .order('created_at', { ascending: false });

  if (expError) {
    return NextResponse.json(
      { error: 'Unable to load recent expenses: ' + expError.message },
      { status: 500 }
    );
  }

  const validExpenses = (expenses || []).filter(
    (e: any) => !e.is_deleted && String(e.split_type || '').toUpperCase() !== 'SETTLEMENT'
  );

  const expenseIds = validExpenses.map((e: any) => e.id);
  let entries: any[] = [];
  if (expenseIds.length > 0) {
    const { data: entryRows } = await supabase
      .from('expense_entries')
      .select('expense_id, member_id, paid_cents, owed_cents')
      .in('expense_id', expenseIds);
    entries = entryRows || [];
  }

  const entriesByExpense: Record<string, any[]> = {};
  for (const ent of entries) {
    if (!entriesByExpense[ent.expense_id]) entriesByExpense[ent.expense_id] = [];
    entriesByExpense[ent.expense_id].push(ent);
  }

  const groupMap: Record<string, { name: string; currency: string }> = {};
  for (const g of groups || []) {
    groupMap[g.id] = {
      name: g.name || 'Ledger',
      currency: (g.currency || 'INR').toUpperCase(),
    };
  }

  const primaryCurrency =
    (groups && groups[0] && (groups[0].currency || 'INR').toUpperCase()) || 'INR';

  let totalSpendCents = 0;
  let myShareCents = 0;
  let myPaidCents = 0;
  let billCount = 0;
  let topBill: { title: string; cents: number; group: string } | null = null;
  const catTotals: Record<string, { cents: number; count: number }> = {};

  for (const exp of validExpenses) {
    const cents = Math.max(0, Math.round(Number(exp.total_cents || 0)));
    totalSpendCents += cents;
    billCount += 1;

    const gName = groupMap[exp.group_id]?.name || 'Group';
    if (!topBill || cents > topBill.cents) {
      topBill = { title: exp.title || 'Expense', cents, group: gName };
    }

    const cat = classifyTitle(String(exp.title || ''));
    if (!catTotals[cat]) catTotals[cat] = { cents: 0, count: 0 };
    catTotals[cat].cents += cents;
    catTotals[cat].count += 1;

    for (const ent of entriesByExpense[exp.id] || []) {
      if (myMemberIds.has(ent.member_id)) {
        myPaidCents += Math.max(0, Math.round(Number(ent.paid_cents || 0)));
        myShareCents += Math.max(0, Math.round(Number(ent.owed_cents || 0)));
      }
    }
  }

  const categories = Object.entries(catTotals)
    .map(([category, info]) => {
      const pct =
        totalSpendCents > 0 ? Math.round((info.cents / totalSpendCents) * 100) : 0;
      const majorAmount = Number((info.cents / 100).toFixed(2));
      return {
        category,
        name: category,
        label: category,
        cents: info.cents,
        totalCents: info.cents,
        spentCents: info.cents,
        totalSpentCents: info.cents,
        amountCents: info.cents,
        spendCents: info.cents,
        categoryCents: info.cents,
        total: majorAmount,
        amount: majorAmount,
        count: info.count,
        billCount: info.count,
        expenseCount: info.count,
        itemCount: info.count,
        transactions: info.count,
        bills: info.count,
        percentage: pct,
        percent: pct,
      };
    })
    .sort((a, b) => b.totalCents - a.totalCents);

  const topCat = categories[0];
  const netDelta = myPaidCents - myShareCents;

  const summary =
    billCount === 0
      ? 'All ledgers are quiet—0 new bills were logged in the last 30 days.'
      : 'Across ' +
        billCount +
        ' bills in the last 30 days, total group spend reached ' +
        formatMoney(totalSpendCents, primaryCurrency) +
        (topCat
          ? ', led by ' + topCat.category + ' (' + topCat.percentage + '%).'
          : '.');

  const highlights: string[] = [];
  if (topBill) {
    highlights.push(
      'Largest single expense: "' +
        topBill.title +
        '" (' +
        formatMoney(topBill.cents, primaryCurrency) +
        ') in ' +
        topBill.group +
        '.'
    );
  }
  highlights.push(
    'Your personal share totaled ' +
      formatMoney(myShareCents, primaryCurrency) +
      ', while you fronted ' +
      formatMoney(myPaidCents, primaryCurrency) +
      '.'
  );
  if (topCat) {
    highlights.push(
      topCat.category +
        ' accounted for ' +
        formatMoney(topCat.totalCents, primaryCurrency) +
        ' across ' +
        topCat.count +
        (topCat.count === 1 ? ' bill.' : ' bills.')
    );
  }

  const recommendations: string[] = [
    netDelta >= 0
      ? 'You are net positive by ' +
        formatMoney(netDelta, primaryCurrency) +
        '—use Settle & Remind to collect open balances in one tap.'
      : 'You have ' +
        formatMoney(-netDelta, primaryCurrency) +
        ' in net share—LoopLess circular debt elimination minimizes your outgoing transfers.',
  ];

  const apiKey = (
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
    ''
  ).trim();

  if (apiKey && billCount > 0) {
    try {
      const prompt =
        'Return ONLY a raw JSON object with keys "summary" (string), "highlights" (string[]), and "recommendations" (string[]) summarizing these 30-day shared expenses: ' +
        JSON.stringify({
          currency: primaryCurrency,
          billCount,
          totalSpendCents,
          myShareCents,
          myPaidCents,
          categories,
          topBill,
        });

      const aiRes = await fetch(
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=' +
          encodeURIComponent(apiKey),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
          }),
        }
      );

      if (aiRes.ok) {
        const aiPayload = await aiRes.json();
        const rawText = String(
          aiPayload?.candidates?.[0]?.content?.parts?.[0]?.text || ''
        );
        const startIdx = rawText.indexOf('{');
        const endIdx = rawText.lastIndexOf('}');
        if (startIdx !== -1 && endIdx > startIdx) {
          const parsed = JSON.parse(rawText.slice(startIdx, endIdx + 1));
          if (parsed && typeof parsed.summary === 'string') {
            const aiHighlights = Array.isArray(parsed.highlights)
              ? parsed.highlights
              : highlights;
            const aiRecs = Array.isArray(parsed.recommendations)
              ? parsed.recommendations
              : recommendations;
            return NextResponse.json({
              summary: parsed.summary,
              digest: parsed.summary,
              overview: parsed.summary,
              narrative: parsed.summary,
              highlights: aiHighlights,
              insights: aiHighlights,
              bullets: aiHighlights,
              recommendations: aiRecs,
              tips: aiRecs,
              categories,
              totalSpendCents,
              myShareCents,
              myPaidCents,
              billCount,
              expenseCount: billCount,
              currency: primaryCurrency,
            });
          }
        }
      }
    } catch {
      // Fall back cleanly to deterministic FinTech digest
    }
  }

  return NextResponse.json({
    summary,
    digest: summary,
    overview: summary,
    narrative: summary,
    highlights,
    insights: highlights,
    bullets: highlights,
    recommendations,
    tips: recommendations,
    categories,
    totalSpendCents,
    myShareCents,
    myPaidCents,
    billCount,
    expenseCount: billCount,
    currency: primaryCurrency,
  });
}

export async function GET(request: NextRequest) {
  try {
    const groupId = request.nextUrl.searchParams.get('groupId');
    return await buildSpendDigest(groupId);
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Unexpected error generating spend digest.' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const raw = await request.text();
    let body: any = {};
    try {
      body = raw ? JSON.parse(raw) : {};
    } catch {
      body = {};
    }
    const groupId = body?.groupId || request.nextUrl.searchParams.get('groupId');
    return await buildSpendDigest(groupId);
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Unexpected error generating spend digest.' },
      { status: 500 }
    );
  }
}
