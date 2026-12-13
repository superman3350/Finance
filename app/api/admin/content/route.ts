import { NextResponse } from 'next/server';
import { siteContentSchema } from '@/app/lib/cms-content';
import { getFirmUser, hasFirmRole, isSameOriginRequest } from '@/app/lib/admin-auth';
import { ensureCmsSchema, getCmsDatabase } from '@/app/lib/cms-db';
import { readLimitedText, RequestBodyTooLargeError } from '@/app/lib/request-body';

export const runtime = 'nodejs';

export async function PUT(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: 'Request origin could not be verified.' }, { status: 403 });
  }
  try {
    const user = await getFirmUser(request);
    if (!hasFirmRole(user, ['owner', 'admin'])) {
      return NextResponse.json({ error: 'Only the Owner or Admin can update site content.' }, { status: user ? 403 : 401 });
    }
  } catch (error) {
    console.error('Firm access check failed for site content:', error);
    return NextResponse.json({ error: 'Firm access is temporarily unavailable.' }, { status: 503 });
  }
  const contentLength = Number(request.headers.get('content-length') ?? '0');
  if (contentLength > 100_000) {
    return NextResponse.json({ error: 'The content document is too large.' }, { status: 413 });
  }

  let input: unknown;
  try {
    const rawBody = await readLimitedText(request, 100_000);
    input = JSON.parse(rawBody);
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) {
      return NextResponse.json({ error: 'The content document is too large.' }, { status: 413 });
    }
    return NextResponse.json({ error: 'A valid content document is required.' }, { status: 400 });
  }

  const parsed = siteContentSchema.safeParse(input);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Some content is invalid. Check that every field is filled in and uses a valid image URL.' },
      { status: 400 },
    );
  }

  try {
    const sql = getCmsDatabase();
    await ensureCmsSchema(sql);
    await sql`
      INSERT INTO cms_site_content (id, document, updated_at)
      VALUES (1, ${sql.json(parsed.data)}, NOW())
      ON CONFLICT (id)
      DO UPDATE SET document = EXCLUDED.document, updated_at = NOW()
    `;
    return NextResponse.json({ saved: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Failed to save CMS site content:', error);
    return NextResponse.json({ error: 'Site content could not be saved.' }, { status: 503 });
  }
}
