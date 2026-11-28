import { NextResponse } from 'next/server';

const FALLBACK_USD_RATES: Record<string, number> = {
  USD: 1,
  INR: 86.5,
  EUR: 0.92,
  GBP: 0.79,
  THB: 34.2,
  AED: 3.6725,
  SGD: 1.34,
  JPY: 153.5,
  AUD: 1.54,
  CAD: 1.39,
  CHF: 0.88,
  MYR: 4.45,
  KRW: 1390,
  VND: 25400,
};

function getFallbackRate(from: string, to: string): number {
  const fromPerUsd = FALLBACK_USD_RATES[from] || 1;
  const toPerUsd = FALLBACK_USD_RATES[to] || 1;
  return Number((toPerUsd / fromPerUsd).toFixed(6));
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const from = String(searchParams.get('from') || 'USD').trim().toUpperCase();
  const to = String(searchParams.get('to') || 'INR').trim().toUpperCase();

  if (!from || !to) {
    return NextResponse.json(
      { error: 'Both "from" and "to" currency codes are required.' },
      { status: 400 }
    );
  }

  if (from === to) {
    return NextResponse.json({
      from,
      to,
      rate: 1,
      source: 'same-currency',
      updatedAt: new Date().toISOString(),
    });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);

  try {
    const res = await fetch(
      'https://open.er-api.com/v6/latest/' + encodeURIComponent(from),
      {
        signal: controller.signal,
        next: { revalidate: 3600 },
      }
    );

    if (res.ok) {
      const data = await res.json();
      const liveRate = Number(data?.rates?.[to]);
      if (liveRate && liveRate > 0) {
        return NextResponse.json({
          from,
          to,
          rate: Number(liveRate.toFixed(6)),
          source: 'live',
          updatedAt: data.time_last_update_utc || new Date().toISOString(),
        });
      }
    }
  } catch {
    // Fall back cleanly if offline or API rate-limited
  } finally {
    clearTimeout(timeout);
  }

  return NextResponse.json({
    from,
    to,
    rate: getFallbackRate(from, to),
    source: 'fallback',
    updatedAt: new Date().toISOString(),
  });
}
