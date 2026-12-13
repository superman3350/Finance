'use client';

import { FormEvent, useEffect, useState, type ReactNode } from 'react';
import {
  ArrowUpTrayIcon,
  ArrowUturnLeftIcon,
  ArrowUpRightIcon,
  DocumentTextIcon,
  PhotoIcon,
  PowerIcon,
  Squares2X2Icon,
} from '@heroicons/react/24/outline';
import { defaultSiteContent, siteContentSchema, type SiteContent } from '@/app/lib/cms-content';
import FirmWorkspace from '@/app/ui/admin/firm-workspace';
import type { FirmRole } from '@/app/lib/admin-auth';

type MediaItem = {
  id: string;
  public_url: string;
  filename: string;
  content_type: string;
  size_bytes: string;
  created_at: string;
};

type Booking = {
  id: string;
  created_at: string;
  name: string;
  email: string;
  phone: string;
  practice_area: string;
  message: string;
  status: 'new' | 'reviewing' | 'contacted' | 'closed';
};

type Tab = 'content' | 'media' | 'bookings' | 'people' | 'targets' | 'clients' | 'matters';

const userRoleLabels: Record<FirmRole, string> = {
  owner: 'Owner workspace',
  admin: 'Admin workspace',
  management: 'Management workspace',
  staff: 'Lawyer workspace',
  client: 'Client workspace',
};

const tabTitles: Record<Tab, string> = {
  content: 'Site content',
  media: 'Media library',
  bookings: 'Consultation enquiries',
  people: 'Firm accounts',
  targets: 'Targets and progress',
  clients: 'Client directory',
  matters: 'Legal matters',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function updateAtPath(
  value: unknown,
  path: Array<string | number>,
  nextValue: string,
): unknown {
  if (path.length === 0) return nextValue;
  const [key, ...remaining] = path;
  if (Array.isArray(value) && typeof key === 'number') {
    const updated = [...value];
    updated[key] = updateAtPath(updated[key], remaining, nextValue);
    return updated;
  }
  if (isRecord(value) && typeof key === 'string') {
    return { ...value, [key]: updateAtPath(value[key], remaining, nextValue) };
  }
  return value;
}

function fieldLabel(value: string) {
  return value
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/^./, (character) => character.toUpperCase());
}

function ContentField({
  value,
  path,
  label,
  onChange,
}: {
  value: unknown;
  path: Array<string | number>;
  label: string;
  onChange: (path: Array<string | number>, value: string) => void;
}): ReactNode {
  if (Array.isArray(value)) {
    return (
      <fieldset className="admin-content-array">
        <legend>{label}</legend>
        <div className="admin-array-items">
          {value.map((entry, index) => (
            <div className="admin-array-item" key={`${label}-${index}`}>
              <span className="admin-array-index">{label} {index + 1}</span>
              <ContentField
                value={entry}
                path={[...path, index]}
                label={`${label} ${index + 1}`}
                onChange={onChange}
              />
            </div>
          ))}
        </div>
      </fieldset>
    );
  }

  if (isRecord(value)) {
    const isTopLevel = path.length === 1;
    return (
      <details className="admin-content-group" open={isTopLevel}>
        <summary>{label}</summary>
        <div className="admin-content-fields">
          {Object.entries(value).map(([key, child]) => (
            <ContentField
              value={child}
              path={[...path, key]}
              label={fieldLabel(key)}
              onChange={onChange}
              key={key}
            />
          ))}
        </div>
      </details>
    );
  }

  if (typeof value !== 'string') return null;

  const id = `content-${path.join('-')}`;
  if (path.at(-1) === 'icon') {
    return (
      <label className="admin-content-field" htmlFor={id}>
        <span>{label}</span>
        <select id={id} value={value} onChange={(event) => onChange(path, event.target.value)}>
          <option value="family">Family</option>
          <option value="property">Property</option>
          <option value="business">Business</option>
          <option value="estates">Wills &amp; estates</option>
        </select>
      </label>
    );
  }

  const useTextarea =
    value.length > 110 || /description|tagline|promise|^note$/i.test(String(path.at(-1)));
  return (
    <label className={`admin-content-field${useTextarea ? ' is-textarea' : ''}`} htmlFor={id}>
      <span>{label}</span>
      {useTextarea ? (
        <textarea
          id={id}
          rows={3}
          value={value}
          onChange={(event) => onChange(path, event.target.value)}
        />
      ) : (
        <input
          id={id}
          type="text"
          value={value}
          onChange={(event) => onChange(path, event.target.value)}
        />
      )}
    </label>
  );
}

async function responseError(response: Response) {
  const result = (await response.json().catch(() => null)) as { error?: string } | null;
  return result?.error ?? `Request failed (${response.status}).`;
}

async function loadWorkspace() {
  const responses = await Promise.all([
    fetch('/api/content', { cache: 'no-store' }),
    fetch('/api/admin/media', { cache: 'no-store' }),
    fetch('/api/admin/bookings', { cache: 'no-store' }),
  ]);
  const failed = responses.find((response) => !response.ok);
  if (failed) throw new Error(await responseError(failed));

  const [content, media, bookings] = await Promise.all([
    responses[0].json() as Promise<SiteContent>,
    responses[1].json() as Promise<MediaItem[]>,
    responses[2].json() as Promise<Booking[]>,
  ]);
  return { content, media, bookings };
}

export default function AdminConsole() {
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [email, setEmail] = useState('');
  const [userRole, setUserRole] = useState<FirmRole | null>(null);
  const [password, setPassword] = useState('');
  const [contentDraft, setContentDraft] = useState<unknown>(defaultSiteContent);
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [activeTab, setActiveTab] = useState<Tab>('content');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function refreshWorkspace(role = userRole) {
    if (role !== 'owner' && role !== 'admin') return;
    setBusy(true);
    setError('');
    try {
      const workspace = await loadWorkspace();
      setContentDraft(workspace.content);
      setMedia(workspace.media);
      setBookings(workspace.bookings);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The CMS could not be loaded.');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    let active = true;
    fetch('/api/admin/session', { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error(await responseError(response));
        return (await response.json()) as {
          authenticated: boolean;
          email: string | null;
          role: FirmRole | null;
        };
      })
      .then(async (session) => {
        if (!active) return;
        setAuthenticated(session.authenticated);
        setEmail(session.email ?? '');
        setUserRole(session.role);
        if (session.authenticated && session.role) {
          setActiveTab(
            session.role === 'owner' || session.role === 'admin'
              ? 'content'
              : session.role === 'client'
                ? 'clients'
                : 'targets',
          );
          await refreshWorkspace(session.role);
        }
      })
      .catch((reason: unknown) => {
        if (active) {
          setAuthenticated(false);
          setError(reason instanceof Error ? reason.message : 'The admin session could not be checked.');
        }
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const response = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      if (!response.ok) throw new Error(await responseError(response));
      const result = (await response.json()) as { user: { role: FirmRole } };
      setAuthenticated(true);
      setUserRole(result.user.role);
      setActiveTab(
        result.user.role === 'owner' || result.user.role === 'admin'
          ? 'content'
          : result.user.role === 'client'
            ? 'clients'
            : 'targets',
      );
      setPassword('');
      await refreshWorkspace(result.user.role);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to sign in.');
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/admin/logout', { method: 'POST' });
      if (!response.ok) throw new Error(await responseError(response));
      setAuthenticated(false);
      setUserRole(null);
      setMedia([]);
      setBookings([]);
      setMessage('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to sign out.');
    } finally {
      setBusy(false);
    }
  }

  async function handleContentSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    const parsedContent = siteContentSchema.safeParse(contentDraft);
    if (!parsedContent.success) {
      setError('Some content is incomplete or invalid. Check the content structure and image URLs.');
      setBusy(false);
      return;
    }

    try {
      const response = await fetch('/api/admin/content', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsedContent.data),
      });
      if (!response.ok) throw new Error(await responseError(response));
      setContentDraft(parsedContent.data);
      setMessage('Site content saved. Changes are now live.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Site content could not be saved.');
    } finally {
      setBusy(false);
    }
  }

  async function handleMediaUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const file = new FormData(form).get('file');
    if (!(file instanceof File) || file.size === 0) {
      setError('Choose a media file first.');
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    const body = new FormData();
    body.set('file', file);
    try {
      const response = await fetch('/api/admin/media', { method: 'POST', body });
      if (!response.ok) throw new Error(await responseError(response));
      const item = (await response.json()) as MediaItem;
      setMedia((current) => [item, ...current]);
      form.reset();
      setMessage('Media uploaded successfully.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Media could not be uploaded.');
    } finally {
      setBusy(false);
    }
  }

  async function handleMediaDelete(item: MediaItem) {
    if (!window.confirm(`Permanently delete "${item.filename}" from the media library?`)) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const response = await fetch('/api/admin/media', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: item.id }),
      });
      if (!response.ok) throw new Error(await responseError(response));
      setMedia((current) => current.filter((entry) => entry.id !== item.id));
      setMessage('Media deleted.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Media could not be deleted.');
    } finally {
      setBusy(false);
    }
  }

  async function handleBookingStatus(booking: Booking, status: Booking['status']) {
    setError('');
    setMessage('');
    try {
      const response = await fetch(`/api/admin/bookings/${booking.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      if (!response.ok) throw new Error(await responseError(response));
      setBookings((current) =>
        current.map((entry) => (entry.id === booking.id ? { ...entry, status } : entry)),
      );
      setMessage('Booking status updated.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Booking status could not be updated.');
    }
  }

  async function handleCopyUrl(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setMessage('Media URL copied.');
      setError('');
    } catch {
      setError('The media URL could not be copied. Select and copy the URL manually.');
    }
  }

  function applyMediaToContent(item: MediaItem, field: 'hero' | 'about') {
    const parsedContent = siteContentSchema.safeParse(contentDraft);
    if (!parsedContent.success) {
      setError('Correct any invalid content fields before applying a media item.');
      return;
    }

    const updated: SiteContent = {
      ...parsedContent.data,
      [field]: { ...parsedContent.data[field], imageUrl: item.public_url },
    };
    setContentDraft(updated);
    setActiveTab('content');
    setMessage(`"${item.filename}" is selected for the ${field === 'hero' ? 'hero' : 'about'} image. Save content to publish it.`);
    setError('');
  }

  if (authenticated === null) {
    return <main className="admin-loading"><span className="admin-spinner" /> Checking secure admin session…</main>;
  }

  if (!authenticated) {
    return (
      <main className="admin-login-page">
        <a className="admin-back-link" href="/">← Back to Oluokun Law</a>
        <form className="admin-login-card" onSubmit={handleLogin}>
          <div className="admin-login-mark">OL</div>
          <p className="admin-eyebrow">Oluokun Law · Website management</p>
          <h1>Firm sign in</h1>
          <p className="admin-login-description">Sign in to access your role-specific Oluokun Law workspace.</p>
          <label htmlFor="admin-email">Email address</label>
          <input
            id="admin-email"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
          <label htmlFor="admin-password">Password</label>
          <input
            id="admin-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
          {error && <p className="admin-alert admin-alert-error" role="alert">{error}</p>}
          <button type="submit" className="admin-primary-button" disabled={busy}>
            {busy ? 'Signing in…' : 'Sign in securely'}
          </button>
          <p className="admin-privacy-note">Access is restricted to authorised staff. Sessions expire after 8 hours.</p>
        </form>
      </main>
    );
  }

  return (
    <main className="admin-shell">
      <aside className="admin-sidebar">
        <a className="admin-brand" href="/">
          <span className="admin-logo">OL</span>
          <span><strong>OLUOKUN</strong><small>LAW · SITE MANAGER</small></span>
        </a>
        <div className="admin-side-label">Workspace</div>
        <nav className="admin-side-nav" aria-label="CMS sections">
          {(userRole === 'owner' || userRole === 'admin') && (
            <>
              <button className={activeTab === 'content' ? 'selected' : ''} onClick={() => setActiveTab('content')}>
                <DocumentTextIcon /> Site content
              </button>
              <button className={activeTab === 'media' ? 'selected' : ''} onClick={() => setActiveTab('media')}>
                <PhotoIcon /> Media library <span>{media.length}</span>
              </button>
              <button className={activeTab === 'bookings' ? 'selected' : ''} onClick={() => setActiveTab('bookings')}>
                <Squares2X2Icon /> Enquiries <span>{bookings.filter((booking) => booking.status === 'new').length}</span>
              </button>
            </>
          )}
          {(userRole === 'owner' || userRole === 'admin' || userRole === 'management') && (
            <button className={activeTab === 'people' ? 'selected' : ''} onClick={() => setActiveTab('people')}>
              <Squares2X2Icon /> Firm accounts
            </button>
          )}
          {userRole !== 'client' && (
            <button className={activeTab === 'targets' ? 'selected' : ''} onClick={() => setActiveTab('targets')}>
              <Squares2X2Icon /> Targets
            </button>
          )}
          <button className={activeTab === 'clients' ? 'selected' : ''} onClick={() => setActiveTab('clients')}>
            <Squares2X2Icon /> Clients
          </button>
          <button className={activeTab === 'matters' ? 'selected' : ''} onClick={() => setActiveTab('matters')}>
            <Squares2X2Icon /> Matters
          </button>
        </nav>
        <div className="admin-sidebar-bottom">
          <a href="/" target="_blank" rel="noreferrer"><ArrowUpRightIcon /> View live website</a>
          <button onClick={handleLogout} disabled={busy}><PowerIcon /> Sign out</button>
        </div>
      </aside>

      <section className="admin-main">
        <header className="admin-topbar">
          <div>
            <span className="admin-topbar-kicker">Oluokun Law / {userRole ? userRoleLabels[userRole] : 'Workspace'}</span>
            <h1>{tabTitles[activeTab]}</h1>
          </div>
          <div className="admin-topbar-actions">
            <span className="admin-session-email">{email || 'Authorised staff'}</span>
            {(userRole === 'owner' || userRole === 'admin') && (
              <button type="button" className="admin-refresh" onClick={() => void refreshWorkspace()} disabled={busy}>
                <ArrowUturnLeftIcon /> Refresh
              </button>
            )}
          </div>
        </header>

        <div className="admin-content">
          {error && <p className="admin-alert admin-alert-error" role="alert">{error}</p>}
          {message && <p className="admin-alert admin-alert-success" role="status">{message}</p>}

          {activeTab === 'content' && (
            <section className="admin-panel">
              <div className="admin-panel-heading">
                <div>
                  <p className="admin-eyebrow">Homepage editor</p>
                  <h2>Manage your website copy</h2>
                  <p>Edit the homepage copy and links below. Uploaded media can be assigned from the media library.</p>
                </div>
                <span className="admin-status-pill"><span /> Live site</span>
              </div>
              <div className="admin-editor-hint">
                <strong>Published site copy</strong>
                <span>Edit the page text, practice areas, contact details and footer links. Use the media library to change homepage images.</span>
              </div>
              <form onSubmit={handleContentSave} className="admin-content-form">
                {isRecord(contentDraft) && Object.entries(contentDraft).map(([key, value]) => (
                  <ContentField
                    value={value}
                    path={[key]}
                    label={fieldLabel(key)}
                    onChange={(path, nextValue) => setContentDraft((current: unknown) => updateAtPath(current, path, nextValue))}
                    key={key}
                  />
                ))}
                <div className="admin-editor-footer">
                  <span>Content is validated before publishing · Changes are public immediately</span>
                  <button type="submit" className="admin-primary-button" disabled={busy}>
                    {busy ? 'Saving…' : 'Save and publish'}
                  </button>
                </div>
              </form>
              <div className="admin-content-links">
                <button type="button" onClick={() => setActiveTab('media')}><PhotoIcon /> Open media library</button>
                <a href="/" target="_blank" rel="noreferrer"><ArrowUpRightIcon /> Preview website</a>
              </div>
            </section>
          )}

          {activeTab === 'media' && (
            <section className="admin-panel">
              <div className="admin-panel-heading">
                <div>
                  <p className="admin-eyebrow">Images · video · documents</p>
                  <h2>Media library</h2>
                  <p>Upload approved website media and assign an image to the homepage hero or about section.</p>
                </div>
              </div>
              <form className="admin-upload-form" onSubmit={handleMediaUpload}>
                <label className="admin-upload-zone">
                  <ArrowUpTrayIcon />
                  <strong>Choose a file to upload</strong>
                  <span>JPG, PNG, WebP, GIF, AVIF, MP4, WebM or PDF · maximum 10 MB</span>
                  <input
                    type="file"
                    name="file"
                    accept="image/jpeg,image/png,image/webp,image/gif,image/avif,video/mp4,video/webm,application/pdf"
                    required
                  />
                </label>
                <button className="admin-primary-button" type="submit" disabled={busy}>Upload media</button>
              </form>
              {media.length === 0 ? (
                <div className="admin-empty-state"><PhotoIcon /><strong>Your media library is empty</strong><span>Uploaded files will appear here.</span></div>
              ) : (
                <div className="admin-media-grid">
                  {media.map((item) => (
                    <article className="admin-media-card" key={item.id}>
                      {item.content_type.startsWith('image/') ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={item.public_url} alt={item.filename} />
                      ) : item.content_type.startsWith('video/') ? (
                        <video src={item.public_url} controls preload="metadata" />
                      ) : (
                        <div className="admin-media-document"><DocumentTextIcon /><span>PDF document</span></div>
                      )}
                      <div className="admin-media-info">
                        <strong title={item.filename}>{item.filename}</strong>
                        <span>{(Number(item.size_bytes) / (1024 * 1024)).toFixed(2)} MB · {new Date(item.created_at).toLocaleDateString()}</span>
                      </div>
                      <div className="admin-media-actions">
                        {item.content_type.startsWith('image/') && (
                          <>
                            <button onClick={() => applyMediaToContent(item, 'hero')}>Use as hero</button>
                            <button onClick={() => applyMediaToContent(item, 'about')}>Use in about</button>
                          </>
                        )}
                        <button onClick={() => handleCopyUrl(item.public_url)}>Copy URL</button>
                        <button className="danger" onClick={() => handleMediaDelete(item)}>Delete</button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}

          {activeTab === 'bookings' && (
            <section className="admin-panel">
              <div className="admin-panel-heading">
                <div>
                  <p className="admin-eyebrow">Private staff inbox</p>
                  <h2>Consultation enquiries</h2>
                  <p>Booking submissions are stored securely in PostgreSQL and visible only to signed-in staff.</p>
                </div>
                <span className="admin-status-pill">{bookings.length} recent enquiries</span>
              </div>
              {bookings.length === 0 ? (
                <div className="admin-empty-state"><Squares2X2Icon /><strong>No enquiries yet</strong><span>New consultation requests will show up here.</span></div>
              ) : (
                <div className="admin-booking-list">
                  {bookings.map((booking) => (
                    <article className="admin-booking-card" key={booking.id}>
                      <div className="admin-booking-header">
                        <div>
                          <span className={`booking-status status-${booking.status}`}>{booking.status}</span>
                          <h3>{booking.name}</h3>
                          <span>{booking.practice_area} · {new Date(booking.created_at).toLocaleString()}</span>
                        </div>
                        <select
                          aria-label={`Update status for ${booking.name}`}
                          value={booking.status}
                          onChange={(event) => handleBookingStatus(booking, event.target.value as Booking['status'])}
                        >
                          <option value="new">New</option>
                          <option value="reviewing">Reviewing</option>
                          <option value="contacted">Contacted</option>
                          <option value="closed">Closed</option>
                        </select>
                      </div>
                      <p className="admin-booking-message">{booking.message}</p>
                      <div className="admin-booking-contact">
                        <a href={`mailto:${booking.email}`}>{booking.email}</a>
                        {booking.phone && <a href={`tel:${booking.phone}`}>{booking.phone}</a>}
                      </div>
                    </article>
                  ))}
                </div>
              )}
              {bookings.length === 200 && <p className="admin-list-limit">Showing the latest 200 enquiries.</p>}
            </section>
          )}
          {userRole && ['people', 'targets', 'clients', 'matters'].includes(activeTab) && (
            <FirmWorkspace
              tab={activeTab as 'people' | 'targets' | 'clients' | 'matters'}
              role={userRole}
              onMessage={setMessage}
            />
          )}
        </div>
      </section>
    </main>
  );
}
