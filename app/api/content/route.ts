import { NextResponse } from 'next/server';
import { defaultSiteContent, parseSiteContent } from '@/app/lib/cms-content';
import { ensureCmsSchema, getCmsDatabase, hasCmsDatabaseConfigured } from '@/app/lib/cms-db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  if (!hasCmsDatabaseConfigured()) {
    return NextResponse.json(defaultSiteContent, {
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  try {
    const sql = getCmsDatabase();
    await ensureCmsSchema(sql);
    const [row] = await sql<{ document: unknown }[]>`
      SELECT document FROM cms_site_content WHERE id = 1
    `;
    return NextResponse.json(row ? parseSiteContent(row.document) : defaultSiteContent, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    console.error('Failed to load public site content:', error);
    return NextResponse.json({ error: 'Site content is temporarily unavailable.' }, { status: 503 });
  }
}
