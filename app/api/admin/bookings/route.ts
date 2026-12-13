import { NextResponse } from 'next/server';
import { getFirmUser, hasFirmRole } from '@/app/lib/admin-auth';
import { ensureCmsSchema, getCmsDatabase } from '@/app/lib/cms-db';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  try {
    const user = await getFirmUser(request);
    if (!hasFirmRole(user, ['owner', 'admin'])) {
      return NextResponse.json({ error: 'Only the Owner or Admin can view enquiries.' }, { status: user ? 403 : 401 });
    }
  } catch (error) {
    console.error('Firm access check failed for booking enquiries:', error);
    return NextResponse.json({ error: 'Firm access is temporarily unavailable.' }, { status: 503 });
  }

  try {
    const sql = getCmsDatabase();
    await ensureCmsSchema(sql);
    const bookings = await sql<
      {
        id: string;
        created_at: Date;
        name: string;
        email: string;
        phone: string;
        practice_area: string;
        message: string;
        status: 'new' | 'reviewing' | 'contacted' | 'closed';
      }[]
    >`
      SELECT id, created_at, name, email, phone, practice_area, message, status
      FROM cms_bookings
      ORDER BY created_at DESC
      LIMIT 200
    `;
    return NextResponse.json(bookings, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Failed to load booking enquiries:', error);
    return NextResponse.json({ error: 'Booking enquiries are temporarily unavailable.' }, { status: 503 });
  }
}
