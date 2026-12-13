import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getFirmUser, hasFirmRole, isSameOriginRequest } from '@/app/lib/admin-auth';
import { ensureCmsSchema, getCmsDatabase } from '@/app/lib/cms-db';

export const runtime = 'nodejs';

const updateSchema = z.object({
  status: z.enum(['new', 'reviewing', 'contacted', 'closed']),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: 'Request origin could not be verified.' }, { status: 403 });
  }
  try {
    const user = await getFirmUser(request);
    if (!hasFirmRole(user, ['owner', 'admin'])) {
      return NextResponse.json({ error: 'Only the Owner or Admin can update enquiries.' }, { status: user ? 403 : 401 });
    }
  } catch (error) {
    console.error('Firm access check failed for booking update:', error);
    return NextResponse.json({ error: 'Firm access is temporarily unavailable.' }, { status: 503 });
  }

  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: 'Booking not found.' }, { status: 404 });
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ error: 'A valid booking status is required.' }, { status: 400 });
  }
  const result = updateSchema.safeParse(input);
  if (!result.success) {
    return NextResponse.json({ error: 'Choose a valid booking status.' }, { status: 400 });
  }

  try {
    const sql = getCmsDatabase();
    await ensureCmsSchema(sql);
    const [booking] = await sql<{ id: string }[]>`
      UPDATE cms_bookings
      SET status = ${result.data.status}
      WHERE id = ${id}
      RETURNING id
    `;
    if (!booking) return NextResponse.json({ error: 'Booking not found.' }, { status: 404 });
    return NextResponse.json({ updated: true });
  } catch (error) {
    console.error('Failed to update booking status:', error);
    return NextResponse.json({ error: 'Booking status could not be updated.' }, { status: 503 });
  }
}
