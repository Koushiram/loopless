import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

const GEMINI_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-3.6-flash',
  'gemini-3.8-flash',
];

async function callGeminiText(model: string, apiKey: string, prompt: string) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 14000);

  try {
    const res = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/' +
        model +
        ':generateContent',
      {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: 'application/json',
            responseSchema: {
              type: 'OBJECT',
              properties: {
                title: {
                  type: 'STRING',
                  description: 'Short merchant or expense title (e.g., "Swiggy Dinner", "Airport Cab")',
                },
                totalAmount: {
                  type: 'NUMBER',
                  description: 'Total bill amount in the group currency',
                },
                paidByMemberId: {
                  type: 'STRING',
                  description: 'Exact memberId from the provided list who paid the bill',
                },
                splitType: {
                  type: 'STRING',
                  enum: ['EQUAL', 'RATIO', 'EXACT'],
                },
                reasoning: {
                  type: 'STRING',
                  description: 'One-sentence explanation of how the split was calculated',
                },
                shares: {
                  type: 'ARRAY',
                  items: {
                    type: 'OBJECT',
                    properties: {
                      memberId: { type: 'STRING' },
                      owedAmount: {
                        type: 'NUMBER',
                        description: 'Final amount this member owes in group currency (0 if excluded)',
                      },
                      note: {
                        type: 'STRING',
                        description: 'Short label for what this member had or their share',
                      },
                    },
                    required: ['memberId', 'owedAmount', 'note'],
                  },
                },
              },
              required: [
                'title',
                'totalAmount',
                'paidByMemberId',
                'splitType',
                'reasoning',
                'shares',
              ],
            },
          },
        }),
      }
    );

    const payload = await res.json();
    return { ok: res.ok, status: res.status, payload };
  } finally {
    clearTimeout(timeout);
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

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey || apiKey.includes('PASTE_YOUR')) {
      return NextResponse.json(
        { error: 'GEMINI_API_KEY is missing in .env.local.' },
        { status: 500 }
      );
    }

    const body = await req.json();
    const transcript = String(body.transcript || '').trim();
    const currency = String(body.currency || 'INR');
    const members = Array.isArray(body.members) ? body.members : [];

    if (!transcript) {
      return NextResponse.json(
        { error: 'Say or type how you want to split the expense first.' },
        { status: 400 }
      );
    }

    if (members.length === 0) {
      return NextResponse.json(
        { error: 'No group members found to split with.' },
        { status: 400 }
      );
    }

    const memberRoster = members
      .map(
        (m: any) =>
          '- memberId: "' +
          m.id +
          '", name: "' +
          m.displayName +
          '", email: "' +
          m.email +
          '"' +
          (m.isCurrentUser ? ' (THIS IS THE CURRENT SPEAKER / "I" / "ME")' : '')
      )
      .join('\n');

    const prompt =
      'You are LoopLess Speak-to-Split, an expert FinTech expense-parsing agent. Convert the user\'s spoken or written sentence into an exact mathematical expense split.\n\n' +
      'Currency: ' +
      currency +
      '\nGroup Members:\n' +
      memberRoster +
      '\n\nUser Input: "' +
      transcript.replace(/"/g, "'") +
      '"\n\nStrict Calculation Rules:\n' +
      '1) Match names case-insensitively or by first name/nickname. "I", "me", or "my" maps to the member marked THIS IS THE CURRENT SPEAKER.\n' +
      '2) If no payer is explicitly mentioned, default paidByMemberId to the current speaker.\n' +
      '3) If some members have specific item prices (e.g., "Karthik had biryani for 420") and the remainder is split equally among everyone or specific people, calculate each person\'s exact total owedAmount so the sum of all owedAmount values equals totalAmount.\n' +
      '4) Include an entry in "shares" for EVERY memberId in the Group Members list (set owedAmount to 0 for anyone excluded from the expense).\n' +
      '5) If any tax, tip, or delivery fee is mentioned, distribute it accurately according to the user\'s instructions or proportionally.';

    let lastError = 'All Gemini models are temporarily busy.';

    for (const model of GEMINI_MODELS) {
      try {
        const { ok, status, payload } = await callGeminiText(model, apiKey, prompt);
        if (!ok) {
          lastError =
            payload?.error?.message || 'Model ' + model + ' returned HTTP ' + status;
          if ([404, 429, 500, 502, 503, 504].includes(status)) continue;
          return NextResponse.json({ error: lastError }, { status: 502 });
        }

        const rawText = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!rawText) {
          lastError = 'Empty response from ' + model;
          continue;
        }

        const cleanedJson = rawText
          .replace(/^\`\`\`json\s*|\s*\`\`\`$/g, '')
          .trim();
        const parsed = JSON.parse(cleanedJson);
        return NextResponse.json(parsed);
      } catch (err: any) {
        lastError =
          err?.name === 'AbortError'
            ? model + ' timed out'
            : err?.message || 'Network error';
      }
    }

    return NextResponse.json({ error: lastError }, { status: 503 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to parse spoken split.' },
      { status: 500 }
    );
  }
}
