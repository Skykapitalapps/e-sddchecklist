import { useState, useEffect, useCallback } from 'react';
import { Navigate } from 'react-router-dom';
import api from '../api';

const OWNER = 'rudy.choufani@skykapital.com';
const ROLES = [
  { value: 'admin',        label: 'Administrator' },
  { value: 'viewer',       label: 'Viewer' },
  { value: 'submitter',    label: 'Grievance Submitter' },
  { value: 'auditor',      label: 'Auditor (Lender)' },
  { value: 'construction', label: 'Construction Progress' },
  { value: 'esg_officer',  label: 'ESG Officer' },
  { value: 'esg_global',   label: 'ESG Global' },
  { value: 'consultant',   label: 'Consultant (full map)' },
  { value: 'consultant_env',      label: 'Environmental Consultant' },
  { value: 'consultant_social',   label: 'Social Consultant' },
  { value: 'consultant_heritage', label: 'Cultural Heritage Consultant' },
  { value: 'consultant_hs',       label: 'Health & Safety Consultant' },
];
// A role is what an account is allowed to do. It is a category, not a verdict,
// so it gets no status ramp: an amber badge made an ESG officer look like a
// warning and a red one made the health and safety consultant look like a
// breach, when both are simply doing their job. Every role sits on the neutral
// ramp; the administrator keeps solid navy because that is the one role that
// can change anything, which is a fact about power and not about health. The
// `[&>span]:bg-*` class colours the dot that sits inside the badge.
const roleBadge = {
  admin:        'bg-[#152238] text-white ring-[#152238] [&>span]:bg-white',
  viewer:       'bg-[#faf3e0] text-[#1E1C10] ring-[#ebdcc0] [&>span]:bg-[#152238]',
  submitter:    'bg-[#faf3e0] text-[#1E1C10] ring-[#ebdcc0] [&>span]:bg-[#152238]',
  auditor:      'bg-[#faf3e0] text-[#1E1C10] ring-[#ebdcc0] [&>span]:bg-[#152238]',
  construction: 'bg-[#faf3e0] text-[#1E1C10] ring-[#ebdcc0] [&>span]:bg-[#152238]',
  esg_officer:  'bg-[#faf3e0] text-[#1E1C10] ring-[#ebdcc0] [&>span]:bg-[#152238]',
  esg_global:   'bg-[#faf3e0] text-[#1E1C10] ring-[#ebdcc0] [&>span]:bg-[#152238]',
  consultant:   'bg-[#faf3e0] text-[#1E1C10] ring-[#ebdcc0] [&>span]:bg-[#152238]',
  consultant_env:      'bg-[#faf3e0] text-[#1E1C10] ring-[#ebdcc0] [&>span]:bg-[#152238]',
  consultant_social:   'bg-[#faf3e0] text-[#1E1C10] ring-[#ebdcc0] [&>span]:bg-[#152238]',
  consultant_heritage: 'bg-[#faf3e0] text-[#1E1C10] ring-[#ebdcc0] [&>span]:bg-[#152238]',
  consultant_hs:       'bg-[#faf3e0] text-[#1E1C10] ring-[#ebdcc0] [&>span]:bg-[#152238]',
};

// Plain-English guide shown in the User Access page
const ROLE_GUIDE = [
  { value: 'admin',        label: 'Administrator', desc: 'Full access to everything — dashboards, data room, calendar, timeline, grievances, construction progress and the map. Can edit anywhere. Only the owner can manage users.' },
  { value: 'viewer',       label: 'Viewer', desc: 'Read-only. Can see the ESG check-list, grievances dashboard, calendar and site map, but cannot change anything. For stakeholders who should look, not edit.' },
  { value: 'submitter',    label: 'Grievance Submitter', desc: 'Sees only the grievances pages and can log/submit new grievances. For staff whose only job is recording grievances.' },
  { value: 'auditor',      label: 'Auditor (Lender)', desc: 'Sees only the grievances dashboard, read-only, and is locked to ONE project / sub-section you choose. For external lenders auditing a specific section.' },
  { value: 'construction', label: 'Construction Progress', desc: 'Sees the construction progress matrix and the site map. Views construction data and can edit the map. For the construction / PM team.' },
  { value: 'esg_officer',  label: 'ESG Officer', desc: 'Sees only the ESG Check-list. Creates ESAPs and RFI rounds, adds items, assigns them to people with deadlines and updates their status. Covers every project. Cannot manage users or change the project list.' },
  { value: 'esg_global',   label: 'ESG Global', desc: 'Sees only the Global ESG Dashboard, and only to read it — the map of yards, the Overview, HSE, Environment, Workforce and Communities tabs, and the PDF and SMR exports. Community figures appear as the dashboard\'s own cards and charts; the Grievance Tracker itself is not available, so there is no register to open, log into, edit or close. Nothing else at all: no check-list, monitoring, construction, site map, data room, chat or user management. For lenders and head-office readers who need the whole picture and should change nothing.' },
  { value: 'consultant',   label: 'Consultant (full map)', desc: 'Sees only the site map. Can add, edit, import and delete roads and extraction points of any category. For a lead consultant curating the map.' },
  { value: 'consultant_env',      label: 'Environmental Consultant', desc: 'Field account — sees only the “Capture Extraction” screen. Submits GPS points locked to the Environmental category (green). No map access.' },
  { value: 'consultant_social',   label: 'Social Consultant', desc: 'Field account — GPS capture only, locked to the Social category (blue).' },
  { value: 'consultant_heritage', label: 'Cultural Heritage Consultant', desc: 'Field account — GPS capture only, locked to the Cultural Heritage category (amber).' },
  { value: 'consultant_hs',       label: 'Health & Safety Consultant', desc: 'Field account — GPS capture only, locked to the Health & Safety category (red).' },
];

// Ticking a project grants the whole project (every section, including ones
// added later). To grant only certain sections, leave the project unticked and
// tick the sections underneath it.
function ScopePicker({ projects, projectIds, subIds, onChange, compact }) {
  const [open, setOpen] = useState(false);

  function toggleProject(id) {
    const has = projectIds.includes(id);
    const proj = projects.find(p => p.id === id);
    const ownSubIds = (proj?.grv_sub_sections || []).map(s => s.id);
    onChange({
      projectIds: has ? projectIds.filter(x => x !== id) : [...projectIds, id],
      // Selecting a whole project makes its individual sections redundant
      subIds: has ? subIds : subIds.filter(x => !ownSubIds.includes(x)),
    });
  }
  function toggleSub(id) {
    onChange({
      projectIds,
      subIds: subIds.includes(id) ? subIds.filter(x => x !== id) : [...subIds, id],
    });
  }

  const parts = [];
  projects.forEach(p => {
    if (projectIds.includes(p.id)) parts.push(`${p.name} (all)`);
    else {
      const picked = (p.grv_sub_sections || []).filter(s => subIds.includes(s.id));
      if (picked.length) parts.push(`${p.name}: ${picked.map(s => s.name).join(', ')}`);
    }
  });
  const summary = parts.length === 0 ? 'Nothing selected'
    : parts.join(' · ').length <= 48 ? parts.join(' · ')
    : `${projectIds.length} project${projectIds.length !== 1 ? 's' : ''}, ${subIds.length} section${subIds.length !== 1 ? 's' : ''}`;

  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen(o => !o)}
        className={`border rounded-lg bg-white shadow-sm transition hover:bg-[#faf3e0] text-left flex items-center justify-between gap-2 ${compact ? 'px-2.5 py-1.5 text-[12px] border-[#d9ccb2] min-w-[190px]' : 'px-3 py-2 text-[13px] border-[#d9ccb2] min-w-[240px]'}`}>
        <span className={parts.length ? 'text-[#1E1C10] font-medium' : 'text-[#8c826e]'}>{summary}</span>
        <span className="text-[#8c826e] text-[10px]">▾</span>
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute z-40 mt-1.5 w-72 max-h-80 overflow-y-auto bg-white border border-[#ebdcc0] rounded-xl shadow-[0_1px_2px_rgba(16,24,40,0.04),0_8px_24px_-6px_rgba(16,24,40,0.12)] p-2">
            <p className="px-2 py-1.5 text-[11.5px] text-[#74777C] leading-snug">
              Tick a project for full access, or tick only the sections needed.
            </p>
            {projects.map(p => {
              const whole = projectIds.includes(p.id);
              return (
                <div key={p.id} className="mb-1.5">
                  <label className="flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-[#faf3e0] cursor-pointer">
                    <input type="checkbox" checked={whole} onChange={() => toggleProject(p.id)} className="accent-[#152238]" />
                    <span className="text-[13px] font-semibold text-[#1E1C10]">{p.name}</span>
                    <span className="text-[10.5px] uppercase tracking-[0.06em] text-[#8c826e]">whole project</span>
                  </label>
                  <div className="ml-6 border-l border-[#e5dcbf] pl-2">
                    {(p.grv_sub_sections || []).length === 0 && (
                      <p className="px-2 py-1 text-[11.5px] text-[#8c826e]">no sections</p>
                    )}
                    {(p.grv_sub_sections || []).map(s => (
                      <label key={s.id}
                        className={`flex items-center gap-2 px-2 py-1.5 rounded-md text-[13px] ${whole ? 'opacity-40 cursor-not-allowed' : 'hover:bg-[#faf3e0] cursor-pointer'}`}>
                        <input type="checkbox" disabled={whole}
                          checked={whole || subIds.includes(s.id)}
                          onChange={() => toggleSub(s.id)} className="accent-[#152238]" />
                        <span className="text-[#1E1C10]">{s.name}</span>
                      </label>
                    ))}
                  </div>
                </div>
              );
            })}
            {(projectIds.length > 0 || subIds.length > 0) && (
              <button type="button" onClick={() => onChange({ projectIds: [], subIds: [] })}
                className="w-full mt-1 px-2 py-1.5 text-[12px] font-semibold text-[#dc2626] hover:bg-[#fee2e2] rounded-md text-left">
                Clear all
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export default function UserAccess({ user }) {
  const [users, setUsers] = useState([]);
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState(null);

  // New user form
  const EMPTY_NU = { username: '', password: '', role: 'viewer', projectIds: [], subIds: [] };
  const [nu, setNu] = useState(EMPTY_NU);
  const [creating, setCreating] = useState(false);

  // Reset-password modal
  const [resetTarget, setResetTarget] = useState(null);
  const [resetPwd, setResetPwd] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [uRes, pRes] = await Promise.all([api.get('/users'), api.get('/grv-projects')]);
      setUsers(uRes.data);
      setProjects(pRes.data);
    } catch {}
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  // True once scripts/add-auditor-multi-scope.sql has been run in Supabase
  const multiScopeEnabled = users.some(u => u.multi_scope_enabled);

  // Guard: only owner
  if (user && user.username !== OWNER) return <Navigate to="/" />;

  function flash(type, text) { setMsg({ type, text }); setTimeout(() => setMsg(null), 4000); }

  async function createUser(e) {
    e.preventDefault();
    if (nu.role === 'auditor' && !nu.projectIds.length && !nu.subIds.length) {
      flash('error', 'Choose at least one project or section for the auditor.'); return;
    }
    setCreating(true);
    try {
      await api.post('/users', {
        username: nu.username, password: nu.password, role: nu.role,
        scope_project_ids:     nu.role === 'auditor' ? nu.projectIds : [],
        scope_sub_section_ids: nu.role === 'auditor' ? nu.subIds : [],
      });
      flash('success', `User "${nu.username.toLowerCase()}" created.`);
      setNu(EMPTY_NU);
      load();
    } catch (err) { flash('error', err.response?.data?.error || 'Could not create user.'); }
    setCreating(false);
  }

  async function changeRole(u, role) {
    try {
      const body = { role };
      // Auditor needs a scope — default to the first project if none set yet
      if (role === 'auditor' && !u.scope_project_ids?.length && !u.scope_sub_section_ids?.length) {
        body.scope_project_ids = projects[0] ? [projects[0].id] : [];
        body.scope_sub_section_ids = [];
      }
      await api.patch(`/users/${encodeURIComponent(u.username)}`, body);
      load();
    } catch (err) { flash('error', err.response?.data?.error || 'Could not update role.'); }
  }

  async function changeScope(u, { projectIds, subIds }) {
    try {
      await api.patch(`/users/${encodeURIComponent(u.username)}`, {
        scope_project_ids: projectIds, scope_sub_section_ids: subIds,
      });
      load();
    } catch (err) { flash('error', err.response?.data?.error || 'Could not update scope.'); }
  }

  async function resetPassword() {
    try {
      await api.patch(`/users/${encodeURIComponent(resetTarget.username)}`, { new_password: resetPwd });
      flash('success', `Password reset for "${resetTarget.username}".`);
      setResetTarget(null); setResetPwd('');
    } catch (err) { flash('error', err.response?.data?.error || 'Could not reset password.'); }
  }

  // Lost phone and lost backup codes: they sign in with the password alone
  // next time (an admin is asked to set it up again at once).
  async function resetTwoStep(u) {
    if (!window.confirm(`Reset two-step sign-in for ${u.username}? Their open sessions will be signed out.`)) return;
    try {
      await api.delete(`/users/${encodeURIComponent(u.username)}/mfa`);
      flash('success', `Two-step sign-in reset for "${u.username}".`);
      load();
    } catch (err) { flash('error', err.response?.data?.error || 'Could not reset two-step sign-in.'); }
  }

  async function deleteUser() {
    try {
      await api.delete(`/users/${encodeURIComponent(deleteTarget.username)}`);
      flash('success', `User "${deleteTarget.username}" deleted.`);
      setDeleteTarget(null); load();
    } catch (err) { flash('error', err.response?.data?.error || 'Could not delete user.'); setDeleteTarget(null); }
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <h1 className="text-[22px] font-semibold text-[#1E1C10] leading-tight tracking-[-0.02em] mb-1.5">User Access</h1>
      <p className="text-[13px] text-[#74777C] mb-6">Create accounts, set roles, reset passwords. Restricted to the owner account.</p>

      {/* Role reference */}
      <details className="mb-6 bg-white border border-[#ebdcc0] rounded-xl shadow-[0_1px_2px_rgba(16,24,40,0.04),0_1px_3px_rgba(16,24,40,0.06)] overflow-hidden">
        <summary className="cursor-pointer px-6 py-4 text-[13px] font-semibold text-[#1E1C10] select-none">
          ℹ️ What does each role do?
        </summary>
        <div className="px-6 pb-5 pt-1 divide-y divide-[#e5dcbf]">
          {ROLE_GUIDE.map(r => (
            <div key={r.label} className="py-3 flex gap-3">
              <span className={`inline-flex flex-shrink-0 h-fit items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-medium ring-1 ring-inset ${roleBadge[r.value] || 'bg-[#faf3e0] text-[#1E1C10] ring-[#ebdcc0] [&>span]:bg-[#152238]'}`}><span className="h-1.5 w-1.5 rounded-full bg-current" />{r.label}</span>
              <p className="text-[12.5px] text-[#74777C] leading-relaxed">{r.desc}</p>
            </div>
          ))}
        </div>
      </details>

      {msg && (
        <div className={`mb-5 flex items-center gap-2 px-4 py-3 rounded-xl border text-[13px] font-medium ${msg.type === 'success' ? 'bg-[#ecfdf5] text-[#10b981] border-[#a7f3d0]' : 'bg-[#fee2e2] text-[#dc2626] border-[#fecaca]'}`}>
          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${msg.type === 'success' ? 'bg-[#10b981]' : 'bg-[#ef4444]'}`} />
          {msg.text}
        </div>
      )}

      {/* Create user */}
      <div className="bg-white rounded-xl border border-[#ebdcc0] shadow-[0_1px_2px_rgba(16,24,40,0.04),0_1px_3px_rgba(16,24,40,0.06)] p-6 mb-6">
        <p className="text-[11px] font-medium text-[#8c826e] uppercase tracking-[0.08em] mb-5">Add New User</p>
        <form onSubmit={createUser} className="flex flex-wrap gap-4 items-end">
          <div className="flex-1 min-w-[200px]">
            <label className="block text-[11px] font-medium text-[#8c826e] uppercase tracking-[0.08em] mb-1.5">Username / Email</label>
            <input value={nu.username} onChange={e => setNu(s => ({ ...s, username: e.target.value }))} required
              placeholder="name@company.com"
              className="w-full rounded-lg border border-[#d9ccb2] bg-white px-3 py-2 text-[13px] text-[#1E1C10] shadow-sm placeholder:text-[#8c826e] focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10" />
          </div>
          <div className="min-w-[160px]">
            <label className="block text-[11px] font-medium text-[#8c826e] uppercase tracking-[0.08em] mb-1.5">Temporary Password</label>
            <input type="text" value={nu.password} onChange={e => setNu(s => ({ ...s, password: e.target.value }))} required minLength={10}
              placeholder="min 10 characters"
              className="w-full rounded-lg border border-[#d9ccb2] bg-white px-3 py-2 text-[13px] text-[#1E1C10] shadow-sm placeholder:text-[#8c826e] focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10" />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-[#8c826e] uppercase tracking-[0.08em] mb-1.5">Role</label>
            <select value={nu.role} onChange={e => setNu(s => ({ ...s, role: e.target.value, projectIds: [], subIds: [] }))}
              className="rounded-lg border border-[#d9ccb2] bg-white px-3 py-2 text-[13px] font-medium text-[#1E1C10] shadow-sm focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10">
              {ROLES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
          </div>
          {nu.role === 'auditor' && (
            <div>
              <label className="block text-[11px] font-medium text-[#8c826e] uppercase tracking-[0.08em] mb-1.5">Projects &amp; Sections *</label>
              <ScopePicker projects={projects} projectIds={nu.projectIds} subIds={nu.subIds}
                onChange={({ projectIds, subIds }) => setNu(s => ({ ...s, projectIds, subIds }))} />
            </div>
          )}
          <button type="submit" disabled={creating}
            className="rounded-lg bg-[#152238] px-3.5 py-2 text-[13px] font-semibold text-white shadow-sm transition hover:bg-[#1d2e49] disabled:opacity-50">
            {creating ? 'Adding…' : '+ Add User'}
          </button>
        </form>
        {nu.role === 'auditor' && (
          <p className="mt-4 text-[12.5px] leading-relaxed text-[#1d4ed8] bg-[#eff6ff] border border-[#bfdbfe] rounded-lg px-3.5 py-2.5">
            🔒 Auditor accounts (for lenders) see <strong>only the Grievances dashboard</strong>, read-only, restricted to the projects and sections ticked above. You can grant several — for example all of one project plus a single section of another.
          </p>
        )}
        {nu.role === 'auditor' && users.length > 0 && !multiScopeEnabled && (
          <p className="mt-2.5 text-[12.5px] leading-relaxed text-[#d97706] bg-[#fffbeb] border border-[#fde68a] rounded-lg px-3.5 py-2.5">
            ⚠️ Only <strong>one</strong> project or section can be saved until the database migration is run
            (<code>scripts/add-auditor-multi-scope.sql</code> in the Supabase SQL Editor).
          </p>
        )}
        {/* These three notes explain what a role can reach. That is a reference,
            not a result: green read as approval of the choice. They take the blue
            of plain information, the same as the auditor note above. */}
        {nu.role === 'construction' && (
          <p className="mt-4 text-[12.5px] leading-relaxed text-[#1d4ed8] bg-[#eff6ff] border border-[#bfdbfe] rounded-lg px-3.5 py-2.5">
            🏗️ Construction accounts see <strong>only the Construction Progress tab</strong>, read-only.
          </p>
        )}
        {nu.role === 'consultant' && (
          <p className="mt-4 text-[12.5px] leading-relaxed text-[#1d4ed8] bg-[#eff6ff] border border-[#bfdbfe] rounded-lg px-3.5 py-2.5">
            🧭 Consultant accounts see <strong>only the Site Map</strong>. They can add/edit roads and extraction sites (environmental, social, cultural heritage…) but cannot access other tabs.
          </p>
        )}
        {nu.role?.startsWith('consultant_') && (
          <p className="mt-4 text-[12.5px] leading-relaxed text-[#1d4ed8] bg-[#eff6ff] border border-[#bfdbfe] rounded-lg px-3.5 py-2.5">
            📍 Field consultant accounts see <strong>only the Capture Extraction screen</strong> (no map). On site they tap “Use my current location” and submit — every point is locked to their category colour.
          </p>
        )}
      </div>

      {/* Users list */}
      <div className="bg-white rounded-xl border border-[#ebdcc0] shadow-[0_1px_2px_rgba(16,24,40,0.04),0_1px_3px_rgba(16,24,40,0.06)] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#ebdcc0]">
          <span className="text-[13px] font-semibold text-[#1E1C10] tabular-nums">{users.length} user{users.length !== 1 ? 's' : ''}</span>
        </div>
        <table className="min-w-full text-[13px]">
          <thead>
            <tr className="border-b border-[#ebdcc0] bg-[#faf3e0] text-left">
              {['Username', 'Role', 'Scope', 'Actions'].map(h => (
                <th key={h} className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#74777C]">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#e5dcbf]">
            {loading && <tr><td colSpan={4} className="px-4 py-12 text-center text-[13px] text-[#8c826e]">Loading…</td></tr>}
            {!loading && users.map(u => {
              const isOwner = u.username === OWNER;
              return (
                <tr key={u.username} className="transition hover:bg-[#efe8d5]">
                  <td className="px-4 py-3 text-[13px] font-medium text-[#1E1C10] break-all">
                    {u.username}
                    {isOwner && <span className="ml-2 text-[10px] font-semibold uppercase tracking-[0.06em] text-white bg-[#152238] px-2 py-0.5 rounded-full">OWNER</span>}
                    {u.mfa === true && <span title="Two-step sign-in is on" className="ml-2 inline-block whitespace-nowrap text-[10px] font-semibold uppercase tracking-[0.06em] text-[#047857] bg-[#ecfdf5] ring-1 ring-inset ring-[#a7f3d0] px-2 py-0.5 rounded-full">2-step</span>}
                    {u.mfa === false && u.mfa_required && <span title="Will be asked to set up two-step sign-in at the next sign-in" className="ml-2 inline-block whitespace-nowrap text-[10px] font-semibold uppercase tracking-[0.06em] text-[#a16207] bg-[#fffbeb] ring-1 ring-inset ring-[#fde68a] px-2 py-0.5 rounded-full">2-step pending</span>}
                  </td>
                  <td className="px-4 py-3">
                    {isOwner ? (
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-medium ring-1 ring-inset ${roleBadge.admin}`}><span className="h-1.5 w-1.5 rounded-full bg-current" />Administrator</span>
                    ) : (
                      <select value={u.role} onChange={e => changeRole(u, e.target.value)}
                        className={`px-2.5 py-1 rounded-full text-[11.5px] font-medium border-0 ring-1 ring-inset cursor-pointer ${roleBadge[u.role] || 'bg-[#faf3e0] text-[#1E1C10] ring-[#ebdcc0]'}`}>
                        {ROLES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
                      </select>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {u.role === 'auditor' ? (
                      <ScopePicker compact projects={projects}
                        projectIds={u.scope_project_ids || []} subIds={u.scope_sub_section_ids || []}
                        onChange={sel => changeScope(u, sel)} />
                    ) : (
                      <span className="text-[13px] text-[#8c826e]">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex gap-2">
                      <button onClick={() => { setResetTarget(u); setResetPwd(''); }}
                        className="rounded-lg border border-[#d9ccb2] bg-white px-3.5 py-2 text-[13px] font-semibold text-[#1E1C10] shadow-sm transition hover:bg-[#faf3e0]">
                        Reset Password
                      </button>
                      {u.mfa === true && !isOwner && (
                        <button onClick={() => resetTwoStep(u)}
                          className="rounded-lg border border-[#d9ccb2] bg-white px-3.5 py-2 text-[13px] font-semibold text-[#1E1C10] shadow-sm transition hover:bg-[#faf3e0]">
                          Reset 2-step
                        </button>
                      )}
                      {!isOwner && (
                        <button onClick={() => setDeleteTarget(u)}
                          className="rounded-lg bg-[#dc2626] px-3.5 py-2 text-[13px] font-semibold text-white shadow-sm transition hover:bg-[#912018]">
                          Delete
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Reset password modal */}
      {resetTarget && (
        <div className="fixed inset-0 bg-[#1E1C10]/40 z-50 flex items-center justify-center p-4" onClick={() => setResetTarget(null)}>
          <div className="bg-white rounded-xl border border-[#ebdcc0] shadow-[0_20px_40px_-12px_rgba(16,24,40,0.25)] w-full max-w-md p-6" onClick={e => e.stopPropagation()}>
            <h3 className="text-[17px] font-semibold text-[#1E1C10] tracking-[-0.01em] mb-1.5">Reset Password</h3>
            <p className="text-[13px] text-[#74777C] mb-5 break-all">{resetTarget.username}</p>
            <input type="text" value={resetPwd} onChange={e => setResetPwd(e.target.value)} autoFocus minLength={10}
              placeholder="New password (min 10 characters)"
              className="w-full rounded-lg border border-[#d9ccb2] bg-white px-3 py-2 text-[13px] text-[#1E1C10] shadow-sm mb-5 placeholder:text-[#8c826e] focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10" />
            <div className="flex gap-3 justify-end">
              <button onClick={() => setResetTarget(null)} className="rounded-lg border border-[#d9ccb2] bg-white px-3.5 py-2 text-[13px] font-semibold text-[#1E1C10] shadow-sm transition hover:bg-[#faf3e0]">Cancel</button>
              <button onClick={resetPassword} disabled={resetPwd.length < 10}
                className="rounded-lg bg-[#152238] px-3.5 py-2 text-[13px] font-semibold text-white shadow-sm transition hover:bg-[#1d2e49] disabled:opacity-50">Reset</button>
            </div>
          </div>
        </div>
      )}

      {/* Delete modal */}
      {deleteTarget && (
        <div className="fixed inset-0 bg-[#1E1C10]/40 z-50 flex items-center justify-center p-4" onClick={() => setDeleteTarget(null)}>
          <div className="bg-white rounded-xl border border-[#ebdcc0] shadow-[0_20px_40px_-12px_rgba(16,24,40,0.25)] w-full max-w-sm p-6" onClick={e => e.stopPropagation()}>
            <h3 className="text-[17px] font-semibold text-[#1E1C10] tracking-[-0.01em] mb-2">Delete User</h3>
            <p className="text-[13px] text-[#1E1C10] leading-relaxed mb-6">Delete <strong className="break-all font-semibold text-[#1E1C10]">{deleteTarget.username}</strong>? They will lose access immediately.</p>
            <div className="flex gap-3 justify-end">
              <button onClick={() => setDeleteTarget(null)} className="rounded-lg border border-[#d9ccb2] bg-white px-3.5 py-2 text-[13px] font-semibold text-[#1E1C10] shadow-sm transition hover:bg-[#faf3e0]">Cancel</button>
              <button onClick={deleteUser} className="rounded-lg bg-[#dc2626] px-3.5 py-2 text-[13px] font-semibold text-white shadow-sm transition hover:bg-[#912018]">Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
