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
const roleBadge = {
  admin:        'bg-[#152238] text-white',
  viewer:       'bg-blue-100 text-blue-700',
  submitter:    'bg-amber-100 text-amber-700',
  auditor:      'bg-purple-100 text-purple-700',
  construction: 'bg-green-100 text-green-700',
  esg_officer:  'bg-indigo-100 text-indigo-700',
  esg_global:   'bg-sky-100 text-sky-700',
  consultant:   'bg-teal-100 text-teal-700',
  consultant_env:      'bg-green-100 text-green-700',
  consultant_social:   'bg-blue-100 text-blue-700',
  consultant_heritage: 'bg-amber-100 text-amber-700',
  consultant_hs:       'bg-red-100 text-red-700',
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
        className={`border rounded-lg bg-white text-left flex items-center justify-between gap-2 ${compact ? 'px-2 py-1 text-xs border-gray-200 min-w-[190px]' : 'px-3 py-2 text-sm border-gray-200 min-w-[240px]'}`}>
        <span className={parts.length ? 'text-gray-800 font-medium' : 'text-gray-400'}>{summary}</span>
        <span className="text-gray-400 text-xs">▾</span>
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute z-40 mt-1 w-72 max-h-80 overflow-y-auto bg-white border border-gray-200 rounded-xl shadow-lg p-2">
            <p className="px-2 py-1 text-[11px] text-gray-400 leading-snug">
              Tick a project for full access, or tick only the sections needed.
            </p>
            {projects.map(p => {
              const whole = projectIds.includes(p.id);
              return (
                <div key={p.id} className="mb-1.5">
                  <label className="flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-amber-50 cursor-pointer">
                    <input type="checkbox" checked={whole} onChange={() => toggleProject(p.id)} className="accent-[#152238]" />
                    <span className="text-sm font-bold text-gray-800">{p.name}</span>
                    <span className="text-[10px] text-gray-400">whole project</span>
                  </label>
                  <div className="ml-6 border-l border-gray-100 pl-2">
                    {(p.grv_sub_sections || []).length === 0 && (
                      <p className="px-2 py-1 text-[11px] text-gray-300 italic">no sections</p>
                    )}
                    {(p.grv_sub_sections || []).map(s => (
                      <label key={s.id}
                        className={`flex items-center gap-2 px-2 py-1 rounded-md text-sm ${whole ? 'opacity-40 cursor-not-allowed' : 'hover:bg-amber-50 cursor-pointer'}`}>
                        <input type="checkbox" disabled={whole}
                          checked={whole || subIds.includes(s.id)}
                          onChange={() => toggleSub(s.id)} className="accent-[#152238]" />
                        <span className="text-gray-700">{s.name}</span>
                      </label>
                    ))}
                  </div>
                </div>
              );
            })}
            {(projectIds.length > 0 || subIds.length > 0) && (
              <button type="button" onClick={() => onChange({ projectIds: [], subIds: [] })}
                className="w-full mt-1 px-2 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 rounded-md text-left">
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

  async function deleteUser() {
    try {
      await api.delete(`/users/${encodeURIComponent(deleteTarget.username)}`);
      flash('success', `User "${deleteTarget.username}" deleted.`);
      setDeleteTarget(null); load();
    } catch (err) { flash('error', err.response?.data?.error || 'Could not delete user.'); setDeleteTarget(null); }
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <h1 className="text-2xl font-black text-[#152238] mb-1">User Access</h1>
      <p className="text-sm text-gray-500 mb-4">Create accounts, set roles, reset passwords. Restricted to the owner account.</p>

      {/* Role reference */}
      <details className="mb-6 bg-white border border-[#ebdcc0] rounded-xl shadow-sm overflow-hidden">
        <summary className="cursor-pointer px-5 py-3 text-sm font-bold text-[#152238] select-none">
          ℹ️ What does each role do?
        </summary>
        <div className="px-5 pb-4 pt-1 divide-y divide-gray-50">
          {ROLE_GUIDE.map(r => (
            <div key={r.label} className="py-2.5 flex gap-3">
              <span className={`flex-shrink-0 h-fit px-2 py-0.5 rounded-full text-[11px] font-bold ${roleBadge[r.value] || 'bg-gray-100 text-gray-600'}`}>{r.label}</span>
              <p className="text-xs text-gray-600 leading-relaxed">{r.desc}</p>
            </div>
          ))}
        </div>
      </details>

      {msg && (
        <div className={`mb-5 px-4 py-3 rounded-xl text-sm font-semibold ${msg.type === 'success' ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>
          {msg.text}
        </div>
      )}

      {/* Create user */}
      <div className="bg-white rounded-xl shadow-sm border border-[#ebdcc0] p-6 mb-6">
        <p className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-4">Add New User</p>
        <form onSubmit={createUser} className="flex flex-wrap gap-3 items-end">
          <div className="flex-1 min-w-[200px]">
            <label className="block text-xs font-bold text-gray-500 mb-1">Username / Email</label>
            <input value={nu.username} onChange={e => setNu(s => ({ ...s, username: e.target.value }))} required
              placeholder="name@company.com"
              className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#152238]" />
          </div>
          <div className="min-w-[160px]">
            <label className="block text-xs font-bold text-gray-500 mb-1">Temporary Password</label>
            <input type="text" value={nu.password} onChange={e => setNu(s => ({ ...s, password: e.target.value }))} required minLength={8}
              placeholder="min 8 characters"
              className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#152238]" />
          </div>
          <div>
            <label className="block text-xs font-bold text-gray-500 mb-1">Role</label>
            <select value={nu.role} onChange={e => setNu(s => ({ ...s, role: e.target.value, projectIds: [], subIds: [] }))}
              className="px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#152238]">
              {ROLES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
          </div>
          {nu.role === 'auditor' && (
            <div>
              <label className="block text-xs font-bold text-gray-500 mb-1">Projects &amp; Sections *</label>
              <ScopePicker projects={projects} projectIds={nu.projectIds} subIds={nu.subIds}
                onChange={({ projectIds, subIds }) => setNu(s => ({ ...s, projectIds, subIds }))} />
            </div>
          )}
          <button type="submit" disabled={creating}
            className="px-4 py-2 bg-[#152238] text-white text-sm font-bold rounded-lg hover:bg-[#1d2e49] disabled:opacity-50 transition-colors">
            {creating ? 'Adding…' : '+ Add User'}
          </button>
        </form>
        {nu.role === 'auditor' && (
          <p className="mt-3 text-xs text-purple-600 bg-purple-50 border border-purple-100 rounded-lg px-3 py-2">
            🔒 Auditor accounts (for lenders) see <strong>only the Grievances dashboard</strong>, read-only, restricted to the projects and sections ticked above. You can grant several — for example all of one project plus a single section of another.
          </p>
        )}
        {nu.role === 'auditor' && users.length > 0 && !multiScopeEnabled && (
          <p className="mt-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            ⚠️ Only <strong>one</strong> project or section can be saved until the database migration is run
            (<code>scripts/add-auditor-multi-scope.sql</code> in the Supabase SQL Editor).
          </p>
        )}
        {nu.role === 'construction' && (
          <p className="mt-3 text-xs text-green-700 bg-green-50 border border-green-100 rounded-lg px-3 py-2">
            🏗️ Construction accounts see <strong>only the Construction Progress tab</strong>, read-only.
          </p>
        )}
        {nu.role === 'consultant' && (
          <p className="mt-3 text-xs text-teal-700 bg-teal-50 border border-teal-100 rounded-lg px-3 py-2">
            🧭 Consultant accounts see <strong>only the Site Map</strong>. They can add/edit roads and extraction sites (environmental, social, cultural heritage…) but cannot access other tabs.
          </p>
        )}
        {nu.role?.startsWith('consultant_') && (
          <p className="mt-3 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
            📍 Field consultant accounts see <strong>only the Capture Extraction screen</strong> (no map). On site they tap “Use my current location” and submit — every point is locked to their category colour.
          </p>
        )}
      </div>

      {/* Users list */}
      <div className="bg-white rounded-xl shadow-sm border border-[#ebdcc0] overflow-hidden">
        <div className="px-5 py-3 border-b border-gray-100">
          <span className="text-sm font-semibold text-gray-700">{users.length} user{users.length !== 1 ? 's' : ''}</span>
        </div>
        <table className="min-w-full text-sm">
          <thead>
            <tr className="bg-gray-50/80 border-b border-gray-100 text-left">
              {['Username', 'Role', 'Scope', 'Actions'].map(h => (
                <th key={h} className="px-5 py-3 text-xs font-bold text-gray-400 uppercase tracking-wider">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {loading && <tr><td colSpan={4} className="px-5 py-10 text-center text-gray-400">Loading…</td></tr>}
            {!loading && users.map(u => {
              const isOwner = u.username === OWNER;
              return (
                <tr key={u.username} className="hover:bg-amber-50/20">
                  <td className="px-5 py-3 font-medium text-gray-800 break-all">
                    {u.username}
                    {isOwner && <span className="ml-2 text-[10px] font-bold text-[#FFD700] bg-[#152238] px-1.5 py-0.5 rounded">OWNER</span>}
                  </td>
                  <td className="px-5 py-3">
                    {isOwner ? (
                      <span className={`inline-flex px-2.5 py-1 rounded-full text-xs font-bold ${roleBadge.admin}`}>Administrator</span>
                    ) : (
                      <select value={u.role} onChange={e => changeRole(u, e.target.value)}
                        className={`px-2.5 py-1 rounded-full text-xs font-bold border-0 cursor-pointer ${roleBadge[u.role] || ''}`}>
                        {ROLES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
                      </select>
                    )}
                  </td>
                  <td className="px-5 py-3">
                    {u.role === 'auditor' ? (
                      <ScopePicker compact projects={projects}
                        projectIds={u.scope_project_ids || []} subIds={u.scope_sub_section_ids || []}
                        onChange={sel => changeScope(u, sel)} />
                    ) : (
                      <span className="text-xs text-gray-300">—</span>
                    )}
                  </td>
                  <td className="px-5 py-3">
                    <div className="flex gap-2">
                      <button onClick={() => { setResetTarget(u); setResetPwd(''); }}
                        className="px-2.5 py-1 text-xs font-semibold bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200">
                        Reset Password
                      </button>
                      {!isOwner && (
                        <button onClick={() => setDeleteTarget(u)}
                          className="px-2.5 py-1 text-xs font-semibold bg-red-50 text-red-600 rounded-lg hover:bg-red-100">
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
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={() => setResetTarget(null)}>
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-6" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-gray-900 mb-1">Reset Password</h3>
            <p className="text-sm text-gray-500 mb-4 break-all">{resetTarget.username}</p>
            <input type="text" value={resetPwd} onChange={e => setResetPwd(e.target.value)} autoFocus minLength={8}
              placeholder="New password (min 8 characters)"
              className="w-full px-4 py-2.5 border border-gray-200 rounded-lg mb-4 focus:outline-none focus:ring-2 focus:ring-[#152238]" />
            <div className="flex gap-3 justify-end">
              <button onClick={() => setResetTarget(null)} className="px-4 py-2 text-sm font-semibold text-gray-600 border border-gray-200 rounded-xl hover:bg-gray-50">Cancel</button>
              <button onClick={resetPassword} disabled={resetPwd.length < 8}
                className="px-4 py-2 text-sm font-bold bg-[#152238] text-white rounded-xl hover:bg-[#1d2e49] disabled:opacity-50">Reset</button>
            </div>
          </div>
        </div>
      )}

      {/* Delete modal */}
      {deleteTarget && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={() => setDeleteTarget(null)}>
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm p-6" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-gray-900 mb-2">Delete User</h3>
            <p className="text-sm text-gray-600 mb-5">Delete <strong className="break-all">{deleteTarget.username}</strong>? They will lose access immediately.</p>
            <div className="flex gap-3 justify-end">
              <button onClick={() => setDeleteTarget(null)} className="px-4 py-2 text-sm font-semibold text-gray-600 border border-gray-200 rounded-xl hover:bg-gray-50">Cancel</button>
              <button onClick={deleteUser} className="px-4 py-2 text-sm font-bold bg-red-600 text-white rounded-xl hover:bg-red-700">Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
