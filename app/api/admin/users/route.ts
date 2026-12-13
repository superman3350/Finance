import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getFirmUser, hasFirmRole, hashPassword, type FirmRole } from '@/app/lib/admin-auth';
import { ensureCmsSchema, getCmsDatabase } from '@/app/lib/cms-db';
import { isSameOriginRequest } from '@/app/lib/admin-auth';
import { readLimitedText, RequestBodyTooLargeError } from '@/app/lib/request-body';

export const runtime = 'nodejs';

const createSchema = z.object({
  email: z.string().trim().email().max(254),
  fullName: z.string().trim().min(2).max(120),
  password: z.string().min(12).max(256),
  role: z.enum(['admin', 'management', 'staff', 'client']),
  phone: z.string().trim().max(80).optional().default(''),
  assignedLawyerId: z.string().uuid().optional(),
});

const updateSchema = z.object({
  id: z.string().uuid(),
  role: z.enum(['owner', 'admin', 'management', 'staff', 'client']).optional(),
  fullName: z.string().trim().min(2).max(120).optional(),
  password: z.string().min(12).max(256).optional(),
  active: z.boolean().optional(),
}).refine((value) => Object.keys(value).some((key) => key !== 'id'), {
  message: 'Provide at least one account field to update.',
});

async function readJson(request: Request, limit: number): Promise<unknown> {
  const contentLength = Number(request.headers.get('content-length') ?? '0');
  if (contentLength > limit) throw new RequestBodyTooLargeError();
  return JSON.parse(await readLimitedText(request, limit));
}

export async function GET(request: Request) {
  try {
    const user = await getFirmUser(request);
    if (!hasFirmRole(user, ['owner', 'admin', 'management'])) {
      return NextResponse.json({ error: 'You do not have access to firm accounts.' }, { status: user ? 403 : 401 });
    }
    const sql = getCmsDatabase();
    await ensureCmsSchema(sql);
    const users = await sql`
      SELECT id, email, full_name, role, active, created_at
      FROM cms_users
      WHERE ${user.role === 'management'} = FALSE OR role = 'staff'
      ORDER BY role, full_name
    `;
    return NextResponse.json(users, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Failed to load firm accounts:', error);
    return NextResponse.json({ error: 'Firm accounts are temporarily unavailable.' }, { status: 503 });
  }
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: 'Request origin could not be verified.' }, { status: 403 });
  }
  try {
    const actor = await getFirmUser(request);
    if (!hasFirmRole(actor, ['owner', 'admin'])) {
      return NextResponse.json({ error: 'Only the Owner or Admin can create firm accounts.' }, { status: actor ? 403 : 401 });
    }
    let input: unknown;
    try {
      input = await readJson(request, 12_000);
    } catch (error) {
      return NextResponse.json(
        { error: error instanceof RequestBodyTooLargeError ? 'The account request is too large.' : 'A valid account is required.' },
        { status: error instanceof RequestBodyTooLargeError ? 413 : 400 },
      );
    }
    const parsed = createSchema.safeParse(input);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Provide a valid email, name, role and password of at least 12 characters.' }, { status: 400 });
    }
    if (actor.role === 'admin' && parsed.data.role === 'admin') {
      return NextResponse.json({ error: 'Only the Owner can create another Admin account.' }, { status: 403 });
    }

    const sql = getCmsDatabase();
    await ensureCmsSchema(sql);
    const account = await sql.begin(async (transaction) => {
      if (parsed.data.assignedLawyerId) {
        const [lawyer] = await transaction`
          SELECT id FROM cms_users
          WHERE id = ${parsed.data.assignedLawyerId} AND role = 'staff' AND active = TRUE
        `;
        if (!lawyer) throw new Error('Assigned lawyer is not an active staff account.');
      }
      const [created] = await transaction`
        INSERT INTO cms_users (email, full_name, password_hash, role)
        VALUES (
          ${parsed.data.email.toLowerCase()},
          ${parsed.data.fullName},
          ${hashPassword(parsed.data.password)},
          ${parsed.data.role}
        )
        RETURNING id, email, full_name, role, active, created_at
      `;
      if (created.role === 'client') {
        await transaction`
          INSERT INTO cms_clients (user_id, assigned_lawyer_id, phone)
          VALUES (
            ${created.id},
            ${parsed.data.assignedLawyerId ?? null},
            ${parsed.data.phone}
          )
        `;
      }
      return created;
    });
    return NextResponse.json(account, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof Error && error.message.includes('Assigned lawyer')) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23505') {
      return NextResponse.json({ error: 'An account already exists for that email address.' }, { status: 409 });
    }
    console.error('Failed to create firm account:', error);
    return NextResponse.json({ error: 'The firm account could not be created.' }, { status: 503 });
  }
}

export async function PATCH(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: 'Request origin could not be verified.' }, { status: 403 });
  }
  try {
    const actor = await getFirmUser(request);
    if (!hasFirmRole(actor, ['owner', 'admin'])) {
      return NextResponse.json({ error: 'Only the Owner or Admin can update firm accounts.' }, { status: actor ? 403 : 401 });
    }
    let input: unknown;
    try {
      input = await readJson(request, 12_000);
    } catch (error) {
      return NextResponse.json(
        { error: error instanceof RequestBodyTooLargeError ? 'The account request is too large.' : 'A valid account update is required.' },
        { status: error instanceof RequestBodyTooLargeError ? 413 : 400 },
      );
    }
    const parsed = updateSchema.safeParse(input);
    if (!parsed.success) return NextResponse.json({ error: 'Provide a valid account update.' }, { status: 400 });
    if (actor.role === 'admin' && parsed.data.role && ['owner', 'admin'].includes(parsed.data.role)) {
      return NextResponse.json({ error: 'Only the Owner can assign Owner or Admin access.' }, { status: 403 });
    }
    if (actor.id === parsed.data.id && (parsed.data.active === false || parsed.data.role)) {
      return NextResponse.json({ error: 'You cannot deactivate or change your own account role.' }, { status: 400 });
    }

    const sql = getCmsDatabase();
    await ensureCmsSchema(sql);
    const [existing] = await sql<{ id: string; role: FirmRole }[]>`
      SELECT id, role FROM cms_users WHERE id = ${parsed.data.id}
    `;
    if (!existing) return NextResponse.json({ error: 'Firm account not found.' }, { status: 404 });
    if (existing.role === 'owner' && (parsed.data.role !== undefined || parsed.data.active === false)) {
      const [count] = await sql<{ count: number }[]>`
        SELECT COUNT(*)::int AS count FROM cms_users WHERE role = 'owner' AND active = TRUE
      `;
      if ((count?.count ?? 0) <= 1) {
        return NextResponse.json({ error: 'The last active Owner cannot be changed or deactivated.' }, { status: 409 });
      }
    }
    const [updated] = await sql`
      UPDATE cms_users
      SET
        full_name = COALESCE(${parsed.data.fullName ?? null}, full_name),
        role = COALESCE(${parsed.data.role ?? null}, role),
        active = COALESCE(${parsed.data.active ?? null}, active),
        password_hash = COALESCE(${parsed.data.password ? hashPassword(parsed.data.password) : null}, password_hash),
        updated_at = NOW()
      WHERE id = ${parsed.data.id}
      RETURNING id, email, full_name, role, active, created_at
    `;
    if (updated?.role === 'client') {
      await sql`
        INSERT INTO cms_clients (user_id)
        VALUES (${updated.id})
        ON CONFLICT (user_id) DO NOTHING
      `;
    }
    return NextResponse.json(updated, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Failed to update firm account:', error);
    return NextResponse.json({ error: 'The firm account could not be updated.' }, { status: 503 });
  }
}
