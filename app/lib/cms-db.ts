import postgres from 'postgres';
import { defaultSiteContent } from '@/app/lib/cms-content';

let connection: ReturnType<typeof postgres> | undefined;
let schemaReady: Promise<void> | undefined;

export function hasCmsDatabaseConfigured() {
  return Boolean(process.env.NEON_DATABASE_URL || process.env.DATABASE_URL || process.env.POSTGRES_URL);
}

export function getCmsDatabase() {
  const url = process.env.NEON_DATABASE_URL || process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!url) {
    throw new Error('Set NEON_DATABASE_URL, POSTGRES_URL or DATABASE_URL.');
  }

  if (!connection) {
    connection = postgres(url, {
      ssl: process.env.POSTGRES_SSL === 'disable' ? false : 'require',
      max: 5,
    });
  }

  return connection;
}

export async function ensureCmsSchema(sql: ReturnType<typeof postgres>) {
  if (!schemaReady) {
    schemaReady = (async () => {
      await sql`
        CREATE TABLE IF NOT EXISTS cms_bookings (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          name TEXT NOT NULL,
          email TEXT NOT NULL,
          phone TEXT NOT NULL DEFAULT '',
          practice_area TEXT NOT NULL,
          message TEXT NOT NULL,
          consent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          status TEXT NOT NULL DEFAULT 'new'
            CHECK (status IN ('new', 'reviewing', 'contacted', 'closed'))
        )
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS cms_bookings_created_at_idx
        ON cms_bookings (created_at DESC)
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS cms_site_content (
          id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
          document JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        INSERT INTO cms_site_content (id, document)
        VALUES (1, ${sql.json(defaultSiteContent)})
        ON CONFLICT (id) DO NOTHING
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS cms_media (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          object_key TEXT NOT NULL UNIQUE,
          public_url TEXT NOT NULL,
          filename TEXT NOT NULL,
          content_type TEXT NOT NULL,
          size_bytes BIGINT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS cms_media_created_at_idx
        ON cms_media (created_at DESC)
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS cms_users (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          email TEXT NOT NULL UNIQUE,
          full_name TEXT NOT NULL,
          password_hash TEXT NOT NULL,
          role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'management', 'staff', 'client')),
          active BOOLEAN NOT NULL DEFAULT TRUE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS cms_targets (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id UUID REFERENCES cms_users(id) ON DELETE CASCADE,
          period DATE NOT NULL,
          metric TEXT NOT NULL CHECK (metric IN ('consultations', 'matters_closed', 'revenue')),
          target_value NUMERIC(12,2) NOT NULL CHECK (target_value >= 0),
          actual_value NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (actual_value >= 0),
          created_by UUID NOT NULL REFERENCES cms_users(id),
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (user_id, period, metric)
        )
      `;
      await sql`
        CREATE UNIQUE INDEX IF NOT EXISTS cms_targets_firm_target_unique
        ON cms_targets (period, metric)
        WHERE user_id IS NULL
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS cms_clients (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id UUID NOT NULL UNIQUE REFERENCES cms_users(id) ON DELETE CASCADE,
          assigned_lawyer_id UUID REFERENCES cms_users(id) ON DELETE SET NULL,
          phone TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS cms_matters (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          client_id UUID NOT NULL REFERENCES cms_clients(id) ON DELETE CASCADE,
          lawyer_id UUID REFERENCES cms_users(id) ON DELETE SET NULL,
          title TEXT NOT NULL,
          practice_area TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'open'
            CHECK (status IN ('open', 'in_progress', 'awaiting_client', 'closed')),
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS cms_matters_lawyer_id_idx
        ON cms_matters (lawyer_id, updated_at DESC)
      `;
    })().catch((error: unknown) => {
      schemaReady = undefined;
      throw error;
    });
  }

  await schemaReady;
}
