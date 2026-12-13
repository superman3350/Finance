import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getFirmUser, hasFirmRole, isSameOriginRequest } from '@/app/lib/admin-auth';
import { ensureCmsSchema, getCmsDatabase } from '@/app/lib/cms-db';
import { readLimitedText, RequestBodyTooLargeError } from '@/app/lib/request-body';

export const runtime = 'nodejs';

const clientSchema = z.object({
  userId: z.string().uuid(),
  assignedLawyerId: z.string().uuid().nullable(),
  phone: z.string().trim().max(80).default(''),
});

export async function GET(request: Request) {
  try {
    const user = await getFirmUser(request);
    if (!hasFirmRole(user, ['owner', 'admin', 'management', 'staff', 'client'])) {
      return NextResponse.json({ error: 'You do not have access to client records.' }, { status: 401 });
    }
    const sql = getCmsDatabase();
    await ensureCmsSchema(sql);
    const clients = await sql`
      SELECT c.id, c.user_id, u.full_name, u.email, c.phone, c.assigned_lawyer_id,
             lawyer.full_name AS assigned_lawyer, c.created_at, c.updated_at
      FROM cms_clients c
      JOIN cms_users u ON u.id = c.user_id
      LEFT JOIN cms_users lawyer ON lawyer.id = c.assigned_lawyer_id
      WHERE
        (${user.role === 'client'} = FALSE OR c.user_id = ${user.id})
        AND (${user.role !== 'staff'} = TRUE OR c.assigned_lawyer_id = ${user.id})
      ORDER BY c.updated_at DESC
    `;
    return NextResponse.json(clients, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Failed to load client records:', error);
    return NextResponse.json({ error: 'Client records are temporarily unavailable.' }, { status: 503 });
  }
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: 'Request origin could not be verified.' }, { status: 403 });
  }
  try {
    const actor = await getFirmUser(request);
    if (!hasFirmRole(actor, ['owner', 'admin', 'management'])) {
      return NextResponse.json({ error: 'Only Admin or Management can create client profiles.' }, { status: actor ? 403 : 401 });
    }
    let input: unknown;
    try {
      input = JSON.parse(await readLimitedText(request, 8_000));
    } catch (error) {
      return NextResponse.json(
        { error: error instanceof RequestBodyTooLargeError ? 'The client request is too large.' : 'A valid client profile is required.' },
        { status: error instanceof RequestBodyTooLargeError ? 413 : 400 },
      );
    }
    const parsed = clientSchema.safeParse(input);
    if (!parsed.success) return NextResponse.json({ error: 'Provide a valid client account, phone and lawyer assignment.' }, { status: 400 });

    const sql = getCmsDatabase();
    await ensureCmsSchema(sql);
    const [clientAccount] = await sql`
      SELECT id FROM cms_users WHERE id = ${parsed.data.userId} AND role = 'client' AND active = TRUE
    `;
    if (!clientAccount) return NextResponse.json({ error: 'An active Client account is required.' }, { status: 404 });
    if (parsed.data.assignedLawyerId) {
      const [lawyer] = await sql`
        SELECT id FROM cms_users WHERE id = ${parsed.data.assignedLawyerId} AND role = 'staff' AND active = TRUE
      `;
      if (!lawyer) return NextResponse.json({ error: 'Choose an active Staff account as the lawyer.' }, { status: 400 });
    }
    const [client] = await sql`
      INSERT INTO cms_clients (user_id, assigned_lawyer_id, phone)
      VALUES (${parsed.data.userId}, ${parsed.data.assignedLawyerId}, ${parsed.data.phone})
      ON CONFLICT (user_id) DO UPDATE SET
        assigned_lawyer_id = EXCLUDED.assigned_lawyer_id,
        phone = EXCLUDED.phone,
        updated_at = NOW()
      RETURNING id, user_id, phone, assigned_lawyer_id, created_at, updated_at
    `;
    return NextResponse.json(client, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Failed to create client profile:', error);
    return NextResponse.json({ error: 'The client profile could not be saved.' }, { status: 503 });
  }
}
