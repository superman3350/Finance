import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getFirmUser, hasFirmRole, isSameOriginRequest } from '@/app/lib/admin-auth';
import { ensureCmsSchema, getCmsDatabase } from '@/app/lib/cms-db';
import { readLimitedText, RequestBodyTooLargeError } from '@/app/lib/request-body';

export const runtime = 'nodejs';

const updateSchema = z.object({
  status: z.enum(['open', 'in_progress', 'awaiting_client', 'closed']),
});

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: 'Request origin could not be verified.' }, { status: 403 });
  }
  try {
    const user = await getFirmUser(request);
    if (!hasFirmRole(user, ['owner', 'admin', 'management', 'staff'])) {
      return NextResponse.json({ error: 'You cannot update legal matters.' }, { status: user ? 403 : 401 });
    }
    let input: unknown;
    try {
      input = JSON.parse(await readLimitedText(request, 4_000));
    } catch (error) {
      return NextResponse.json(
        { error: error instanceof RequestBodyTooLargeError ? 'The matter update is too large.' : 'A valid matter status is required.' },
        { status: error instanceof RequestBodyTooLargeError ? 413 : 400 },
      );
    }
    const parsed = updateSchema.safeParse(input);
    if (!parsed.success) return NextResponse.json({ error: 'Choose a valid matter status.' }, { status: 400 });
    const { id } = await context.params;
    if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: 'Matter not found.' }, { status: 404 });

    const sql = getCmsDatabase();
    await ensureCmsSchema(sql);
    const [matter] = await sql`
      UPDATE cms_matters
      SET status = ${parsed.data.status}, updated_at = NOW()
      WHERE id = ${id}
        AND (${user.role !== 'staff'} OR lawyer_id = ${user.id})
      RETURNING id, status, updated_at
    `;
    if (!matter) return NextResponse.json({ error: 'Matter not found or not assigned to you.' }, { status: 404 });
    return NextResponse.json(matter, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Failed to update legal matter:', error);
    return NextResponse.json({ error: 'The legal matter could not be updated.' }, { status: 503 });
  }
}
