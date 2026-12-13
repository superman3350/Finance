import { NextResponse } from 'next/server';
import { expiredSessionCookie, isSameOriginRequest } from '@/app/lib/admin-auth';

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: 'Request origin could not be verified.' }, { status: 403 });
  }

  return NextResponse.json(
    { authenticated: false },
    { headers: { 'Set-Cookie': expiredSessionCookie(), 'Cache-Control': 'no-store' } },
  );
}
