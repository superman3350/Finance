import { NextResponse } from 'next/server';
import { z } from 'zod';
import { ensureCmsSchema, getCmsDatabase } from '@/app/lib/cms-db';
import { readLimitedText, RequestBodyTooLargeError } from '@/app/lib/request-body';

export const runtime = 'nodejs';

const bookingSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(254),
  phone: z.string().trim().max(80).optional().default(''),
  practice: z.string().trim().min(1).max(100),
  message: z.string().trim().min(5).max(3000),
  consent: z.literal(true),
  website: z.string().max(200).optional().default(''),
});

export async function POST(request: Request) {
  const contentLength = Number(request.headers.get('content-length') ?? '0');
  if (contentLength > 16_384) {
    return NextResponse.json({ error: 'The enquiry is too large.' }, { status: 413 });
  }

  let rawBody: string;
  try {
    rawBody = await readLimitedText(request, 16_384);
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) {
      return NextResponse.json({ error: 'The enquiry is too large.' }, { status: 413 });
    }
    return NextResponse.json({ error: 'The enquiry could not be read.' }, { status: 400 });
  }

  let input: unknown;
  try {
    input = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: 'A valid JSON enquiry is required.' }, { status: 400 });
  }

  const result = bookingSchema.safeParse(input);
  if (!result.success) {
    return NextResponse.json(
      { error: 'Please check the required fields and try again.', fields: result.error.flatten().fieldErrors },
      { status: 400 },
    );
  }

  if (result.data.website) {
    return NextResponse.json({ received: true }, { status: 201 });
  }

  try {
    const sql = getCmsDatabase();
    await ensureCmsSchema(sql);
    const [booking] = await sql<{ id: string; created_at: Date }[]>`
      INSERT INTO cms_bookings (name, email, phone, practice_area, message)
      VALUES (
        ${result.data.name},
        ${result.data.email},
        ${result.data.phone},
        ${result.data.practice},
        ${result.data.message}
      )
      RETURNING id, created_at
    `;
    return NextResponse.json(
      { received: true, reference: booking.id, createdAt: booking.created_at },
      { status: 201, headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    console.error('Failed to save booking enquiry:', error);
    return NextResponse.json(
      { error: 'We could not save your enquiry right now. Please call or email our team.' },
      { status: 503 },
    );
  }
}
