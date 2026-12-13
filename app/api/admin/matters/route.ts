import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getFirmUser, hasFirmRole, isSameOriginRequest } from '@/app/lib/admin-auth';
import { ensureCmsSchema, getCmsDatabase } from '@/app/lib/cms-db';
import { readLimitedText, RequestBodyTooLargeError } from '@/app/lib/request-body';

export const runtime = 'nodejs';

const matterSchema = z.object({
  clientId: z.string().uuid(),
  lawyerId: z.string().uuid().nullable().optional(),
  title: z.string().trim().min(2).max(160),
  practiceArea: z.string().trim().min(2).max(120),
});

export async function GET(request: Request) {
  try {
    const user = await getFirmUser(request);
    if (!hasFirmRole(user, ['owner', 'admin', 'management', 'staff', 'client'])) {
      return NextResponse.json({ error: 'You do not have access to legal matters.' }, { status: 401 });
    }
    const sql = getCmsDatabase();
    await ensureCmsSchema(sql);
    const matters = await sql`
      SELECT m.id, m.client_id, c.user_id AS client_user_id, client.full_name AS client_name,
             m.lawyer_id, lawyer.full_name AS lawyer_name, m.title, m.practice_area,
             m.status, m.created_at, m.updated_at
      FROM cms_matters m
      JOIN cms_clients c ON c.id = m.client_id
      JOIN cms_users client ON client.id = c.user_id
      LEFT JOIN cms_users lawyer ON lawyer.id = m.lawyer_id
      WHERE
        (${user.role === 'client'} = FALSE OR c.user_id = ${user.id})
        AND (${user.role !== 'staff'} = TRUE OR m.lawyer_id = ${user.id})
      ORDER BY m.updated_at DESC
      LIMIT 500
    `;
    return NextResponse.json(matters, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Failed to load legal matters:', error);
    return NextResponse.json({ error: 'Legal matters are temporarily unavailable.' }, { status: 503 });
  }
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: 'Request origin could not be verified.' }, { status: 403 });
  }
  try {
    const actor = await getFirmUser(request);
    if (!hasFirmRole(actor, ['owner', 'admin', 'management', 'staff'])) {
      return NextResponse.json({ error: 'Only legal staff can create matters.' }, { status: actor ? 403 : 401 });
    }
    let input: unknown;
    try {
      input = JSON.parse(await readLimitedText(request, 8_000));
    } catch (error) {
      return NextResponse.json(
        { error: error instanceof RequestBodyTooLargeError ? 'The matter request is too large.' : 'A valid matter is required.' },
        { status: error instanceof RequestBodyTooLargeError ? 413 : 400 },
      );
    }
    const parsed = matterSchema.safeParse(input);
    if (!parsed.success) return NextResponse.json({ error: 'Provide a client, matter title and practice area.' }, { status: 400 });

    const sql = getCmsDatabase();
    await ensureCmsSchema(sql);
    const [client] = await sql`
      SELECT id, assigned_lawyer_id FROM cms_clients WHERE id = ${parsed.data.clientId}
    `;
    if (!client) return NextResponse.json({ error: 'Client profile not found.' }, { status: 404 });

    const assignedLawyerId = actor.role === 'staff' ? actor.id : parsed.data.lawyerId ?? null;
    if (actor.role === 'staff' && client.assigned_lawyer_id !== actor.id) {
      return NextResponse.json({ error: 'You can only create matters for clients assigned to you.' }, { status: 403 });
    }
    if (assignedLawyerId) {
      const [lawyer] = await sql`
        SELECT id FROM cms_users WHERE id = ${assignedLawyerId} AND role = 'staff' AND active = TRUE
      `;
      if (!lawyer) return NextResponse.json({ error: 'Choose an active Staff account as the lawyer.' }, { status: 400 });
    }
    const [matter] = await sql`
      INSERT INTO cms_matters (client_id, lawyer_id, title, practice_area)
      VALUES (
        ${parsed.data.clientId},
        ${assignedLawyerId},
        ${parsed.data.title},
        ${parsed.data.practiceArea}
      )
      RETURNING id, client_id, lawyer_id, title, practice_area, status, created_at, updated_at
    `;
    return NextResponse.json(matter, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Failed to create legal matter:', error);
    return NextResponse.json({ error: 'The legal matter could not be created.' }, { status: 503 });
  }
}
