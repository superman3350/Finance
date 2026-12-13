'use client';

import { FormEvent, useEffect, useState } from 'react';
import type { FirmRole } from '@/app/lib/admin-auth';

type WorkspaceTab = 'people' | 'targets' | 'clients' | 'matters';
type FirmPerson = {
  id: string;
  email: string;
  full_name: string;
  role: FirmRole;
  active: boolean;
};
type FirmClient = {
  id: string;
  user_id: string;
  full_name: string;
  email: string;
  phone: string;
  assigned_lawyer_id: string | null;
  assigned_lawyer: string | null;
};
type FirmTarget = {
  id: string;
  user_id: string | null;
  staff_name: string | null;
  period: string;
  metric: 'consultations' | 'matters_closed' | 'revenue';
  target_value: string;
  actual_value: string;
};
type FirmMatter = {
  id: string;
  client_id: string;
  client_name: string;
  lawyer_id: string | null;
  lawyer_name: string | null;
  title: string;
  practice_area: string;
  status: 'open' | 'in_progress' | 'awaiting_client' | 'closed';
};

const roleLabels: Record<FirmRole, string> = {
  owner: 'Owner',
  admin: 'Admin',
  management: 'Management',
  staff: 'Staff · Lawyer',
  client: 'Client',
};

async function apiRequest<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: 'no-store', ...init });
  const result = await response.json().catch(() => null) as T | { error?: string } | null;
  if (!response.ok) {
    throw new Error(result && typeof result === 'object' && 'error' in result && typeof result.error === 'string'
      ? result.error
      : `Request failed (${response.status}).`);
  }
  return result as T;
}

function jsonBody(value: unknown): RequestInit {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(value),
  };
}

export default function FirmWorkspace({ tab, role, onMessage }: {
  tab: WorkspaceTab;
  role: FirmRole;
  onMessage: (message: string) => void;
}) {
  const [people, setPeople] = useState<FirmPerson[]>([]);
  const [clients, setClients] = useState<FirmClient[]>([]);
  const [targets, setTargets] = useState<FirmTarget[]>([]);
  const [matters, setMatters] = useState<FirmMatter[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const canManageAccess = role === 'owner' || role === 'admin';
  const canManageMatters = ['owner', 'admin', 'management', 'staff'].includes(role);
  const canUpdateProgress = ['owner', 'management', 'staff'].includes(role);

  async function load() {
    setLoading(true);
    setError('');
    try {
      if (tab === 'people') {
        setPeople(await apiRequest<FirmPerson[]>('/api/admin/users'));
      } else if (tab === 'targets') {
        const [targetRows, staffRows] = await Promise.all([
          apiRequest<FirmTarget[]>('/api/admin/targets'),
          role === 'owner' ? apiRequest<FirmPerson[]>('/api/admin/users') : Promise.resolve([]),
        ]);
        setTargets(targetRows);
        setPeople(staffRows.filter((person) => person.role === 'staff' && person.active));
      } else if (tab === 'clients') {
        const [clientRows, staffRows] = await Promise.all([
          apiRequest<FirmClient[]>('/api/admin/clients'),
          ['owner', 'admin', 'management'].includes(role)
            ? apiRequest<FirmPerson[]>('/api/admin/users')
            : Promise.resolve([]),
        ]);
        setClients(clientRows);
        setPeople(staffRows.filter((person) => person.role === 'staff' && person.active));
      } else {
        const [matterRows, clientRows, staffRows] = await Promise.all([
          apiRequest<FirmMatter[]>('/api/admin/matters'),
          apiRequest<FirmClient[]>('/api/admin/clients'),
          role === 'owner' || role === 'admin' || role === 'management'
            ? apiRequest<FirmPerson[]>('/api/admin/users')
            : Promise.resolve([]),
        ]);
        setMatters(matterRows);
        setClients(clientRows);
        setPeople(staffRows.filter((person) => person.role === 'staff' && person.active));
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Firm workspace could not be loaded.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [tab, role]);

  async function submitAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    try {
      await apiRequest('/api/admin/users', jsonBody({
        email: data.get('email'),
        fullName: data.get('fullName'),
        password: data.get('password'),
        role: data.get('role'),
        phone: data.get('phone') ?? '',
        assignedLawyerId: data.get('assignedLawyerId') || undefined,
      }));
      form.reset();
      onMessage('Firm account created successfully.');
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Firm account could not be created.');
    }
  }

  async function updatePerson(person: FirmPerson, values: { role?: FirmRole; active?: boolean }) {
    try {
      await apiRequest('/api/admin/users', {
        ...jsonBody({ id: person.id, ...values }),
        method: 'PATCH',
      });
      onMessage('Firm account updated.');
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Firm account could not be updated.');
    }
  }

  async function submitTarget(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    try {
      await apiRequest('/api/admin/targets', jsonBody({
        userId: data.get('userId') || null,
        period: `${data.get('period')}-01`,
        metric: data.get('metric'),
        targetValue: Number(data.get('targetValue')),
      }));
      form.reset();
      onMessage('Target set for the selected period.');
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Target could not be set.');
    }
  }

  async function updateTarget(target: FirmTarget, form: HTMLFormElement) {
    const actualValue = Number(new FormData(form).get('actualValue'));
    try {
      await apiRequest('/api/admin/targets', {
        ...jsonBody({ id: target.id, actualValue }),
        method: 'PATCH',
      });
      onMessage('Target progress updated.');
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Target progress could not be updated.');
    }
  }

  async function submitMatter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    try {
      await apiRequest('/api/admin/matters', jsonBody({
        clientId: data.get('clientId'),
        lawyerId: data.get('lawyerId') || null,
        title: data.get('title'),
        practiceArea: data.get('practiceArea'),
      }));
      form.reset();
      onMessage('Legal matter created.');
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Legal matter could not be created.');
    }
  }

  async function assignLawyer(client: FirmClient, assignedLawyerId: string) {
    try {
      await apiRequest('/api/admin/clients', jsonBody({
        userId: client.user_id,
        assignedLawyerId: assignedLawyerId || null,
        phone: client.phone,
      }));
      onMessage('Client lawyer assignment updated.');
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Client assignment could not be updated.');
    }
  }

  async function updateMatter(matter: FirmMatter, status: FirmMatter['status']) {
    try {
      await apiRequest(`/api/admin/matters/${matter.id}`, {
        ...jsonBody({ status }),
        method: 'PATCH',
      });
      onMessage('Matter status updated.');
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Matter status could not be updated.');
    }
  }

  const heading = {
    people: ['Access control', 'Firm accounts'],
    targets: ['Performance', 'Targets and progress'],
    clients: ['Client services', 'Client directory'],
    matters: ['Legal work', 'Matter workspace'],
  }[tab];

  return (
    <section className="admin-panel">
      <div className="admin-panel-heading">
        <div>
          <p className="admin-eyebrow">{heading[0]} · {roleLabels[role]}</p>
          <h2>{heading[1]}</h2>
        </div>
        <button type="button" className="admin-refresh" onClick={() => void load()} disabled={loading}>Refresh</button>
      </div>
      {error && <p className="admin-alert admin-alert-error" role="alert">{error}</p>}
      {loading ? <div className="admin-empty-state">Loading firm workspace…</div> : null}

      {!loading && tab === 'people' && (
        <>
          {canManageAccess && (
            <form className="firm-form" onSubmit={submitAccount}>
              <h3>Create an account</h3>
              <div className="firm-form-grid">
                <label>Full name<input name="fullName" minLength={2} maxLength={120} required /></label>
                <label>Email<input name="email" type="email" maxLength={254} required /></label>
                <label>Temporary password<input name="password" type="password" minLength={12} maxLength={256} autoComplete="new-password" required /></label>
                <label>Role<select name="role" defaultValue="staff">
                  {role === 'owner' && <option value="admin">Admin</option>}
                  <option value="management">Management</option>
                  <option value="staff">Staff · Lawyer</option>
                  <option value="client">Client</option>
                </select></label>
                <label>Phone (client)<input name="phone" maxLength={80} /></label>
                {role === 'owner' || role === 'admin' ? (
                  <label>Assign client to lawyer
                    <select name="assignedLawyerId" defaultValue="">
                      <option value="">Not assigned</option>
                      {people.filter((person) => person.role === 'staff' && person.active).map((person) => (
                        <option value={person.id} key={person.id}>{person.full_name}</option>
                      ))}
                    </select>
                  </label>
                ) : null}
              </div>
              <button className="admin-primary-button" type="submit">Create account</button>
              <p className="admin-privacy-note">New accounts receive role-scoped access. Share temporary passwords securely and ask users to change them.</p>
            </form>
          )}
          <div className="firm-list">
            {people.map((person) => (
              <article className="firm-list-card" key={person.id}>
                <div><strong>{person.full_name}</strong><span>{person.email}</span></div>
                <span className={`firm-role-badge role-${person.role}`}>{roleLabels[person.role]}</span>
                <span className={person.active ? 'firm-active' : 'firm-inactive'}>{person.active ? 'Active' : 'Inactive'}</span>
                {canManageAccess && person.role !== 'owner' && (
                  <>
                    <select
                      aria-label={`Change role for ${person.full_name}`}
                      value={person.role}
                      onChange={(event) => void updatePerson(person, { role: event.target.value as FirmRole })}
                    >
                      {role === 'owner' && <option value="admin">Admin</option>}
                      <option value="management">Management</option>
                      <option value="staff">Staff · Lawyer</option>
                      <option value="client">Client</option>
                    </select>
                    <button className="firm-secondary-button" type="button" onClick={() => void updatePerson(person, { active: !person.active })}>
                      {person.active ? 'Deactivate' : 'Reactivate'}
                    </button>
                  </>
                )}
              </article>
            ))}
            {people.length === 0 && <div className="admin-empty-state">No accounts to show.</div>}
          </div>
        </>
      )}

      {!loading && tab === 'targets' && (
        <>
          {role === 'owner' && (
            <form className="firm-form" onSubmit={submitTarget}>
              <h3>Set a target</h3>
              <div className="firm-form-grid">
                <label>For<select name="userId" defaultValue=""><option value="">Whole firm</option>
                  {people.map((person) => <option value={person.id} key={person.id}>{person.full_name}</option>)}
                </select></label>
                <label>Month<input name="period" type="month" required /></label>
                <label>Measure<select name="metric"><option value="consultations">Consultations</option><option value="matters_closed">Matters closed</option><option value="revenue">Revenue</option></select></label>
                <label>Target value<input name="targetValue" type="number" min="0" step="0.01" required /></label>
              </div>
              <button className="admin-primary-button" type="submit">Set target</button>
            </form>
          )}
          <div className="firm-list">
            {targets.map((target) => (
              <article className="firm-target-card" key={target.id}>
                <div><strong>{target.staff_name ?? 'Whole firm'} · {target.metric.replace('_', ' ')}</strong><span>{target.period.slice(0, 7)}</span></div>
                <span>Target: {target.target_value}</span>
                {canUpdateProgress ? (
                  <form className="firm-progress-form" onSubmit={(event) => { event.preventDefault(); void updateTarget(target, event.currentTarget); }}>
                    <label>Actual<input name="actualValue" type="number" min="0" step="0.01" defaultValue={target.actual_value} /></label>
                    <button className="firm-secondary-button" type="submit">Update</button>
                  </form>
                ) : <span>Actual: {target.actual_value}</span>}
              </article>
            ))}
            {targets.length === 0 && <div className="admin-empty-state">No targets have been set for this team.</div>}
          </div>
        </>
      )}

      {!loading && tab === 'clients' && (
        <div className="firm-list">
          {clients.map((client) => (
            <article className="firm-list-card" key={client.id}>
              <div><strong>{client.full_name}</strong><span>{client.email}</span></div>
              <span>{client.phone || 'No phone on file'}</span>
              {['owner', 'admin', 'management'].includes(role) ? (
                <label className="firm-assignment-field">Assigned lawyer
                  <select
                    aria-label={`Assign lawyer to ${client.full_name}`}
                    value={client.assigned_lawyer_id ?? ''}
                    onChange={(event) => void assignLawyer(client, event.target.value)}
                  >
                    <option value="">Unassigned</option>
                    {people.map((person) => <option value={person.id} key={person.id}>{person.full_name}</option>)}
                  </select>
                </label>
              ) : <span>Lawyer: {client.assigned_lawyer ?? 'Unassigned'}</span>}
            </article>
          ))}
          {clients.length === 0 && <div className="admin-empty-state">No client profiles are assigned or available.</div>}
          {canManageAccess && <p className="admin-privacy-note">Create a Client account under Firm accounts to add a client profile.</p>}
        </div>
      )}

      {!loading && tab === 'matters' && (
        <>
          {canManageMatters && clients.length > 0 && (
            <form className="firm-form" onSubmit={submitMatter}>
              <h3>Open a matter</h3>
              <div className="firm-form-grid">
                <label>Client<select name="clientId" required><option value="">Select client</option>
                  {clients.map((client) => <option value={client.id} key={client.id}>{client.full_name}</option>)}
                </select></label>
                {role !== 'staff' && <label>Assign lawyer<select name="lawyerId" defaultValue=""><option value="">Unassigned</option>
                  {people.map((person) => <option value={person.id} key={person.id}>{person.full_name}</option>)}
                </select></label>}
                <label>Matter title<input name="title" minLength={2} maxLength={160} required /></label>
                <label>Practice area<input name="practiceArea" minLength={2} maxLength={120} required /></label>
              </div>
              <button className="admin-primary-button" type="submit">Create matter</button>
            </form>
          )}
          <div className="firm-list">
            {matters.map((matter) => (
              <article className="firm-matter-card" key={matter.id}>
                <div><strong>{matter.title}</strong><span>{matter.client_name} · {matter.practice_area} · Lawyer: {matter.lawyer_name ?? 'Unassigned'}</span></div>
                {role === 'client' ? <span className="firm-role-badge">{matter.status.replace('_', ' ')}</span> : (
                  <select aria-label={`Update status for ${matter.title}`} value={matter.status} onChange={(event) => void updateMatter(matter, event.target.value as FirmMatter['status'])}>
                    <option value="open">Open</option><option value="in_progress">In progress</option>
                    <option value="awaiting_client">Awaiting client</option><option value="closed">Closed</option>
                  </select>
                )}
              </article>
            ))}
            {matters.length === 0 && <div className="admin-empty-state">No legal matters to show.</div>}
          </div>
        </>
      )}
    </section>
  );
}
