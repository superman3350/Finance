# Oluokun Law website

The site includes a public consultation form, a role-based firm workspace, and a website content manager.

## Local setup

1. Create a Neon project and copy its pooled connection string into `NEON_DATABASE_URL` in the deployment environment. Keep the connection string private. The application also accepts `POSTGRES_URL` or `DATABASE_URL` for local development and other PostgreSQL hosts. Neon connections use TLS; set `POSTGRES_SSL=disable` only for a local PostgreSQL server without TLS.
2. Set `CMS_ADMIN_EMAIL`, `CMS_ADMIN_PASSWORD` and `CMS_SESSION_SECRET` (at least 32 characters). The configured account is bootstrapped as the first Owner on its first successful sign-in. Use a unique password of at least 12 characters for production.
3. Configure an S3-compatible bucket and set `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` and `S3_PUBLIC_BASE_URL`. Set `S3_ENDPOINT` for compatible services (leave it empty for AWS S3). The public base URL must serve uploaded object keys and use HTTPS in production.
4. Install dependencies with `pnpm install`, then start the app with `pnpm dev`.

For local development, the existing Windows PostgreSQL instance stores its binaries and data under `%LOCALAPPDATA%\HussainiLaw\PostgreSQL`. Start it after a Windows restart with `.\scripts\start-local-postgres.ps1`. Set `POSTGRES_SSL=disable` locally. In production, set `NEON_DATABASE_URL` in the hosting provider's environment settings rather than committing it. Tables are created automatically on the first API request against the configured database.

The firm workspace is available at `/admin`. Accounts are created by the Owner or Admin; there is no public registration. Roles and access are enforced by the server, not only hidden in the interface:

| Role | Responsibilities and access |
| --- | --- |
| Owner | Sets firm-wide and individual targets, reviews progress, manages all workspaces, and can administer accounts. |
| Admin | Creates, deactivates and assigns accounts/roles; manages site content, media and consultation enquiries. Only the Owner can grant Admin or Owner access. |
| Management | Reviews lawyer accounts, client/matter assignments and firm targets; can update performance progress and manage legal matters. |
| Staff | Lawyers see their own targets and only clients/matters assigned to them; they can update their own progress and matter statuses. |
| Client | Can view only their own client profile and legal matters. Client accounts are created by authorised firm staff. |

Owner/Admin also have access to:

- Editable homepage copy and links through a validated JSON content document.
- An upload library for JPG, PNG, WebP, GIF, AVIF, MP4, WebM and PDF files (maximum 10 MB per file). Images can be assigned to the homepage hero or about section.
- A private consultation enquiry inbox, with status tracking.

Firm accounts and clients live in the `cms_users` and `cms_clients` tables; lawyer targets and legal matters live in `cms_targets` and `cms_matters`. Account passwords are stored as salted scrypt hashes. Role changes and deactivation are checked against the database on each authenticated request, so access revocation takes effect immediately.

Public consultation requests are stored in PostgreSQL. They are not emailed automatically; staff should review the inbox. The enquiry form advises visitors not to include sensitive case details.

Uploaded media is intended for public website display. Configure the bucket or CDN for public reads and restrict its secret credentials to server-side upload/delete operations. Do not upload client documents or confidential material. Use a private, access-controlled system for legal matter files.

Admin sessions use an HTTP-only, same-site cookie and expire after eight hours. Use strong unique credentials and a random session secret. For production legal operations, add provider-level MFA, login and public-form rate limiting, database backups, a reviewed privacy notice and a documented retention policy before launch.

## API routes

- `POST /api/bookings` — validate and save a consultation enquiry.
- `GET /api/content` — return published homepage content.
- `/api/admin/login`, `/api/admin/logout`, `/api/admin/session` — staff session endpoints.
- `PUT /api/admin/content` — publish validated homepage content.
- `GET/POST/DELETE /api/admin/media` — manage public media uploads.
- `GET /api/admin/bookings` and `PATCH /api/admin/bookings/:id` — review enquiries and update their status.
- `GET/POST/PATCH /api/admin/users` — manage firm accounts and roles (Owner/Admin).
- `GET/POST/PATCH /api/admin/targets` — view, set and update firm performance targets.
- `GET/POST /api/admin/clients` — access role-scoped client profiles and assign lawyers.
- `GET/POST /api/admin/matters` and `PATCH /api/admin/matters/:id` — manage role-scoped legal matters.
