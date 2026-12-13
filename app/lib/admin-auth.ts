import { randomBytes, scryptSync, timingSafeEqual, createHmac } from 'node:crypto';
import { ensureCmsSchema, getCmsDatabase } from '@/app/lib/cms-db';

export const ADMIN_COOKIE = 'hussaini_cms_session';
const SESSION_TTL_SECONDS = 60 * 60 * 8;

export const firmRoles = ['owner', 'admin', 'management', 'staff', 'client'] as const;
export type FirmRole = (typeof firmRoles)[number];

export type FirmUser = {
  id: string;
  email: string;
  full_name: string;
  role: FirmRole;
};

export function hasFirmRole(user: FirmUser | null, roles: readonly FirmRole[]): user is FirmUser {
  return Boolean(user && roles.includes(user.role));
}

function sessionSecret() {
  const secret = process.env.CMS_SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error('CMS_SESSION_SECRET must contain at least 32 characters.');
  }
  return secret;
}

function safeEqual(left: string, right: string) {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

function sign(payload: string) {
  return createHmac('sha256', sessionSecret()).update(payload).digest('base64url');
}

export function hashPassword(password: string) {
  const salt = randomBytes(16).toString('base64url');
  const hash = scryptSync(password, salt, 64).toString('base64url');
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password: string, encoded: string) {
  const [algorithm, salt, expected] = encoded.split('$');
  if (algorithm !== 'scrypt' || !salt || !expected) return false;
  const actual = scryptSync(password, salt, 64);
  const expectedBuffer = Buffer.from(expected, 'base64url');
  return actual.length === expectedBuffer.length && timingSafeEqual(actual, expectedBuffer);
}

export async function authenticateFirmUser(email: string, password: string): Promise<FirmUser | null> {
  if (!process.env.CMS_SESSION_SECRET || process.env.CMS_SESSION_SECRET.length < 32) return null;
  const normalizedEmail = email.trim().toLowerCase();
  const sql = getCmsDatabase();
  await ensureCmsSchema(sql);
  const [user] = await sql<(FirmUser & { password_hash: string; active: boolean })[]>`
    SELECT id, email, full_name, role, password_hash, active
    FROM cms_users
    WHERE email = ${normalizedEmail}
  `;

  const configuredEmail = process.env.CMS_ADMIN_EMAIL?.trim().toLowerCase();
  if (
    configuredEmail &&
    process.env.CMS_ADMIN_PASSWORD &&
    safeEqual(normalizedEmail, configuredEmail) &&
    safeEqual(password, process.env.CMS_ADMIN_PASSWORD)
  ) {
    if (!user) {
      const fullName = normalizedEmail.split('@')[0] || 'Firm Owner';
      const [owner] = await sql<FirmUser[]>`
        INSERT INTO cms_users (email, full_name, password_hash, role, active)
        VALUES (${configuredEmail}, ${fullName}, ${hashPassword(password)}, 'owner', TRUE)
        ON CONFLICT (email) DO NOTHING
        RETURNING id, email, full_name, role
      `;
      if (owner) return owner;
    }
  }

  if (!user || !user.active || !verifyPassword(password, user.password_hash)) return null;
  return { id: user.id, email: user.email, full_name: user.full_name, role: user.role };
}

export function createAdminSession(user: Pick<FirmUser, 'id' | 'email'>) {
  const payload = Buffer.from(
    JSON.stringify({
      userId: user.id,
      email: user.email.trim().toLowerCase(),
      expiresAt: Date.now() + SESSION_TTL_SECONDS * 1000,
    }),
  ).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

export async function getFirmUser(request: Request): Promise<FirmUser | null> {
  const cookieHeader = request.headers.get('cookie') ?? '';
  const cookie = cookieHeader
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${ADMIN_COOKIE}=`));
  const token = cookie?.slice(ADMIN_COOKIE.length + 1);
  if (!token) return null;

  const [payload, signature, extra] = token.split('.');
  if (!payload || !signature || extra) return null;

  let expectedSignature: string;
  try {
    expectedSignature = sign(payload);
  } catch {
    return null;
  }
  if (!safeEqual(signature, expectedSignature)) return null;

  let claims: { userId?: unknown; email?: unknown; expiresAt?: unknown };
  try {
    claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (
    typeof claims.userId !== 'string' ||
    typeof claims.email !== 'string' ||
    typeof claims.expiresAt !== 'number' ||
    claims.expiresAt <= Date.now()
  ) {
    return null;
  }

  const sql = getCmsDatabase();
  await ensureCmsSchema(sql);
  const [user] = await sql<FirmUser[]>`
    SELECT id, email, full_name, role
    FROM cms_users
    WHERE id = ${claims.userId}
      AND email = ${claims.email}
      AND active = TRUE
  `;
  return user ?? null;
}

export function isSameOriginRequest(request: Request) {
  const origin = request.headers.get('origin');
  const host = request.headers.get('host');
  if (!origin || !host) return false;

  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function sessionCookie(token: string) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${ADMIN_COOKIE}=${token}; HttpOnly; Path=/; SameSite=Strict; Max-Age=${SESSION_TTL_SECONDS}${secure}`;
}

export function expiredSessionCookie() {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${ADMIN_COOKIE}=; HttpOnly; Path=/; SameSite=Strict; Max-Age=0${secure}`;
}
