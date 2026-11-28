import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

const GEMINI_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-3.6-flash',
  'gemini-3.8-flash',
];

async function callGeminiModel(
  model: string,
  apiKey: string,
  prompt: string,
  mimeType: string,
  imageBase64: string
) {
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
          contents: [
            {
              parts: [
                { text: prompt },
                {
                  inlineData: {
                    mimeType,
                    data: imageBase64,
                  },
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: 'application/json',
            responseSchema: {
              type: 'OBJECT',
              properties: {
                merchantName: {
                  type: 'STRING',
                  description: 'Store or restaurant name, or short bill title',
                },
                items: {
                  type: 'ARRAY',
                  items: {
                    type: 'OBJECT',
                    properties: {
                      name: { type: 'STRING' },
                      quantity: { type: 'NUMBER' },
                      totalPrice: { type: 'NUMBER' },
                    },
                    required: ['name', 'quantity', 'totalPrice'],
                  },
                },
                taxOrExtra: {
                  type: 'NUMBER',
                  description:
                    'Net receipt-level tax, GST, service fee, or tip minus discounts',
                },
              },
              required: ['merchantName', 'items', 'taxOrExtra'],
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
    const imageBase64 = String(body.imageBase64 || '');
    const mimeType = String(body.mimeType || 'image/jpeg');
    const currency = String(body.currency || 'INR');

    if (!imageBase64) {
      return NextResponse.json(
        { error: 'No receipt image provided.' },
        { status: 400 }
      );
    }

    const prompt =
      'You are a precision receipt-scanning FinTech agent. Analyze this bill/receipt photo and extract every purchased line item cleanly. ' +
      'Rules: ' +
      '1) Return clean human-readable item names (e.g., "Chocolate", "Biscuits", "Ice Cream"). ' +
      '2) For each item, "totalPrice" must be the final line-item price in ' +
      currency +
      ' (quantity * unit price, before receipt-level tax/tip). ' +
      '3) Put receipt-level GST, VAT, CGST+SGST, service charge, delivery fee, or tip (minus any receipt-level discount) into "taxOrExtra". If none, set "taxOrExtra" to 0. ' +
      '4) Do NOT include subtotals, grand totals, cash tendered, or change rows as line items.';

    let lastError = 'All Gemini vision models are temporarily busy.';

    for (const model of GEMINI_MODELS) {
      try {
        console.log('[scan-receipt] Trying model:', model);
        const { ok, status, payload } = await callGeminiModel(
          model,
          apiKey,
          prompt,
          mimeType,
          imageBase64
        );

        if (!ok) {
          lastError =
            payload?.error?.message ||
            'Model ' + model + ' returned HTTP ' + status;
          console.warn('[scan-receipt] Fallback from ' + model + ':', lastError);
          if ([404, 429, 500, 502, 503, 504].includes(status)) {
            continue;
          }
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
        console.log('[scan-receipt] Success with model:', model);
        return NextResponse.json(parsed);
      } catch (err: any) {
        lastError =
          err?.name === 'AbortError'
            ? model + ' timed out'
            : err?.message || 'Network error';
        console.warn('[scan-receipt] Error on ' + model + ':', lastError);
      }
    }

    return NextResponse.json({ error: lastError }, { status: 503 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Unexpected receipt scanning error.' },
      { status: 500 }
    );
  }
}
