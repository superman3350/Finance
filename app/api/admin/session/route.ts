import { NextResponse } from 'next/server';
import { getFirmUser } from '@/app/lib/admin-auth';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  try {
    const user = await getFirmUser(request);
    return NextResponse.json(
      {
        authenticated: Boolean(user),
        email: user?.email ?? null,
        name: user?.full_name ?? null,
        role: user?.role ?? null,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    console.error('Firm session could not be checked:', error);
    return NextResponse.json({ error: 'Firm session is temporarily unavailable.' }, { status: 503 });
  }
}
