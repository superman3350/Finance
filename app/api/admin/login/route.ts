import { NextResponse } from 'next/server';
import {
  authenticateFirmUser,
  createAdminSession,
  isSameOriginRequest,
  sessionCookie,
} from '@/app/lib/admin-auth';
import { readLimitedText, RequestBodyTooLargeError } from '@/app/lib/request-body';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: 'Request origin could not be verified.' }, { status: 403 });
  }
  const contentLength = Number(request.headers.get('content-length') ?? '0');
  if (contentLength > 4096) {
    return NextResponse.json({ error: 'The login request is too large.' }, { status: 413 });
  }

  let input: unknown;
  try {
    const rawBody = await readLimitedText(request, 4096);
    input = JSON.parse(rawBody);
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) {
      return NextResponse.json({ error: 'The login request is too large.' }, { status: 413 });
    }
    return NextResponse.json({ error: 'A valid login request is required.' }, { status: 400 });
  }

  if (
    typeof input !== 'object' ||
    input === null ||
    !('email' in input) ||
    !('password' in input) ||
    typeof input.email !== 'string' ||
    typeof input.password !== 'string' ||
    input.email.length > 254 ||
    input.password.length > 256
  ) {
    return NextResponse.json({ error: 'Enter a valid email address and password.' }, { status: 400 });
  }

  let user;
  try {
    user = await authenticateFirmUser(input.email, input.password);
  } catch (error) {
    console.error('Firm account sign-in failed:', error);
    return NextResponse.json({ error: 'Sign-in is temporarily unavailable.' }, { status: 503 });
  }
  if (!user) {
    return NextResponse.json({ error: 'Email or password is incorrect.' }, { status: 401 });
  }

  return NextResponse.json(
    { authenticated: true, user: { id: user.id, email: user.email, name: user.full_name, role: user.role } },
    {
      headers: {
        'Cache-Control': 'no-store',
        'Set-Cookie': sessionCookie(createAdminSession(user)),
      },
    },
  );
}
