import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getFirmUser, hasFirmRole, isSameOriginRequest } from '@/app/lib/admin-auth';
import { ensureCmsSchema, getCmsDatabase } from '@/app/lib/cms-db';
import { readLimitedText, RequestBodyTooLargeError } from '@/app/lib/request-body';

export const runtime = 'nodejs';

const createSchema = z.object({
  userId: z.string().uuid().nullable(),
  period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-01$/),
  metric: z.enum(['consultations', 'matters_closed', 'revenue']),
  targetValue: z.number().finite().nonnegative().max(999999999),
});

const progressSchema = z.object({
  id: z.string().uuid(),
  actualValue: z.number().finite().nonnegative().max(999999999),
});

export async function GET(request: Request) {
  try {
    const user = await getFirmUser(request);
    if (!hasFirmRole(user, ['owner', 'admin', 'management', 'staff'])) {
      return NextResponse.json({ error: 'You do not have access to targets.' }, { status: user ? 403 : 401 });
    }
    const sql = getCmsDatabase();
    await ensureCmsSchema(sql);
    const targets = await sql`
      SELECT t.id, t.user_id, u.full_name AS staff_name, t.period, t.metric,
             t.target_value, t.actual_value, t.updated_at
      FROM cms_targets t
      LEFT JOIN cms_users u ON u.id = t.user_id
      WHERE ${user.role === 'staff'} = FALSE OR t.user_id = ${user.id}
      ORDER BY t.period DESC, t.metric, staff_name
    `;
    return NextResponse.json(targets, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Failed to load firm targets:', error);
    return NextResponse.json({ error: 'Targets are temporarily unavailable.' }, { status: 503 });
  }
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: 'Request origin could not be verified.' }, { status: 403 });
  }
  try {
    const owner = await getFirmUser(request);
    if (owner?.role !== 'owner') {
      return NextResponse.json({ error: 'Only the Owner can set firm targets.' }, { status: owner ? 403 : 401 });
    }
    let input: unknown;
    try {
      input = JSON.parse(await readLimitedText(request, 8_000));
    } catch (error) {
      return NextResponse.json(
        { error: error instanceof RequestBodyTooLargeError ? 'The target request is too large.' : 'A valid target is required.' },
        { status: error instanceof RequestBodyTooLargeError ? 413 : 400 },
      );
    }
    const parsed = createSchema.safeParse(input);
    if (!parsed.success) return NextResponse.json({ error: 'Provide a valid month, metric and non-negative target.' }, { status: 400 });

    const sql = getCmsDatabase();
    await ensureCmsSchema(sql);
    if (parsed.data.userId) {
      const [staff] = await sql`
        SELECT id FROM cms_users WHERE id = ${parsed.data.userId} AND role = 'staff' AND active = TRUE
      `;
      if (!staff) return NextResponse.json({ error: 'Targets can only be assigned to active Staff accounts.' }, { status: 400 });
    }
    const [existing] = await sql`
      SELECT id FROM cms_targets
      WHERE user_id IS NOT DISTINCT FROM ${parsed.data.userId}::uuid
        AND period = ${parsed.data.period}::date
        AND metric = ${parsed.data.metric}
    `;
    if (existing) return NextResponse.json({ error: 'A target already exists for that person, month and metric.' }, { status: 409 });
    const [target] = await sql`
      INSERT INTO cms_targets (user_id, period, metric, target_value, created_by)
      VALUES (
        ${parsed.data.userId},
        ${parsed.data.period},
        ${parsed.data.metric},
        ${parsed.data.targetValue},
        ${owner.id}
      )
      RETURNING id, user_id, period, metric, target_value, actual_value, updated_at
    `;
    return NextResponse.json(target, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23505') {
      return NextResponse.json({ error: 'A target already exists for that person, month and metric.' }, { status: 409 });
    }
    console.error('Failed to create firm target:', error);
    return NextResponse.json({ error: 'The target could not be created.' }, { status: 503 });
  }
}

export async function PATCH(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: 'Request origin could not be verified.' }, { status: 403 });
  }
  try {
    const user = await getFirmUser(request);
    if (!hasFirmRole(user, ['owner', 'management', 'staff'])) {
      return NextResponse.json({ error: 'You cannot update target progress.' }, { status: user ? 403 : 401 });
    }
    let input: unknown;
    try {
      input = JSON.parse(await readLimitedText(request, 8_000));
    } catch (error) {
      return NextResponse.json(
        { error: error instanceof RequestBodyTooLargeError ? 'The progress request is too large.' : 'A valid progress update is required.' },
        { status: error instanceof RequestBodyTooLargeError ? 413 : 400 },
      );
    }
    const parsed = progressSchema.safeParse(input);
    if (!parsed.success) return NextResponse.json({ error: 'Provide a valid target and non-negative actual value.' }, { status: 400 });

    const sql = getCmsDatabase();
    await ensureCmsSchema(sql);
    const [target] = await sql`
      UPDATE cms_targets
      SET actual_value = ${parsed.data.actualValue}, updated_at = NOW()
      WHERE id = ${parsed.data.id}
        AND (${user.role !== 'staff'} OR user_id = ${user.id})
      RETURNING id, user_id, actual_value, updated_at
    `;
    if (!target) return NextResponse.json({ error: 'Target not found or not assigned to you.' }, { status: 404 });
    return NextResponse.json(target, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Failed to update target progress:', error);
    return NextResponse.json({ error: 'Target progress could not be updated.' }, { status: 503 });
  }
}
