import { useState, useEffect, useCallback } from 'react';
import api from '../api';
import { Page, PageHeader, Card, Stat, Tabs, selectCls, inputCls, Empty } from '../components/ui';
import SecurityLog from '../components/SecurityLog';
import LockedAccounts from '../components/LockedAccounts';

/**
 * The platform operator's panel: the clients on the platform, what each one
 * can see, and what "progress" means in their sector.
 *
 * A client's own administrator runs their workspace through the normal
 * screens. This is the layer above that — only the owner reaches it.
 */

const MODULE_LABELS = {
  grievances: 'Grievances (GRM)',
  checklist:  'ESG Check-list',
  progress:   'Progress tracking',
  calendar:   'Calendar & deadlines',
  map:        'Site map',
  chat:       'Chat',
  capture:    'Field capture',
};

// Sectors that finance under IFC PS and the components their progress reports
// are built from. Starting points — every one is editable once created.
const SECTOR_PRESETS = {
  highway: { label: 'Highway / road', components: [] },   // already seeded from live data
  mining: {
    label: 'Mining',
    components: [
      ['Site preparation and access', 'Clearing, haul roads, site establishment'],
      ['Overburden removal', 'Stripping and stockpiling of overburden'],
      ['Extraction', 'Drilling, blasting, loading and hauling of ore'],
      ['Processing plant', 'Crushing, milling and beneficiation facilities'],
      ['Tailings storage facility', 'TSF construction, lining and monitoring'],
      ['Water management', 'Dewatering, containment and discharge controls'],
      ['Rehabilitation', 'Progressive rehabilitation and closure works'],
      ['Worker accommodation', 'Camp construction and services'],
    ],
  },
  power: {
    label: 'Power generation',
    components: [
      ['Site preparation', 'Clearing, grading and access roads'],
      ['Civil works', 'Foundations, buildings and drainage'],
      ['Generation equipment', 'Turbine, panel or boiler installation'],
      ['Grid connection', 'Substation, transmission line and interconnection'],
      ['Water and cooling systems', 'Intake, cooling and discharge infrastructure'],
      ['Commissioning', 'Testing, commissioning and handover'],
    ],
  },
  agribusiness: {
    label: 'Agribusiness',
    components: [
      ['Land preparation', 'Clearing, levelling and soil preparation'],
      ['Irrigation infrastructure', 'Boreholes, canals, pumps and distribution'],
      ['Planting and establishment', 'Nursery, planting and early maintenance'],
      ['Processing facility', 'Mill, storage and packing infrastructure'],
      ['Worker housing and welfare', 'Accommodation, water and sanitation'],
      ['Effluent and waste management', 'Treatment ponds and disposal controls'],
    ],
  },
  manufacturing: {
    label: 'Manufacturing / industrial',
    components: [
      ['Site works', 'Earthworks, foundations and site services'],
      ['Plant construction', 'Structures, cladding and internal fit-out'],
      ['Process equipment', 'Installation and mechanical completion'],
      ['Utilities', 'Power, water, steam and compressed air'],
      ['Emissions controls', 'Abatement, stacks and monitoring equipment'],
      ['Commissioning', 'Testing, commissioning and handover'],
    ],
  },
};

const emptyWorkspace = {
  name: '', slug: '', sector: '', client_name: '',
  primary_color: '#152238', logo_url: '',
  modules: Object.keys(MODULE_LABELS),
};

export default function AdminPanel({ user }) {
  const [tab, setTab] = useState('workspaces');
  const [workspaces, setWorkspaces] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [lockedCount, setLockedCount] = useState(0);
  const [setupNeeded, setSetupNeeded] = useState(false);
  const [msg, setMsg] = useState(null);

  const [editing, setEditing] = useState(null);       // workspace being edited
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState(emptyWorkspace);
  const [saving, setSaving] = useState(false);

  const flash = (type, text) => { setMsg({ type, text }); setTimeout(() => setMsg(null), 4500); };

  const load = useCallback(async () => {
    try {
      const [w, t, u] = await Promise.all([
        api.get('/admin/workspaces'),
        api.get('/admin/templates').catch(() => ({ data: [] })),
        api.get('/users').catch(() => ({ data: [] })),
      ]);
      setWorkspaces(w.data); setTemplates(t.data); setUsers(u.data);
      // The red dot on the Locked accounts tab, before it is opened.
      api.get('/admin/account-locks')
        .then(r => setLockedCount((r.data?.accounts || []).filter(a => a.locked).length))
        .catch(() => setLockedCount(0));
      setSetupNeeded(false);
    } catch (e) {
      if (e.response?.data?.error === 'setup_required') setSetupNeeded(true);
      else flash('error', 'Could not load the admin panel.');
    }
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  function startCreate() {
    setForm({ ...emptyWorkspace });
    setCreating(true); setEditing(null);
  }
  function startEdit(w) {
    setForm({
      name: w.name || '', slug: w.slug || '', sector: w.sector || '',
      client_name: w.client_name || '', primary_color: w.primary_color || '#152238',
      logo_url: w.logo_url || '', modules: w.modules || [],
    });
    setEditing(w); setCreating(false);
  }

  async function saveWorkspace() {
    if (!form.name.trim()) { flash('error', 'Give the workspace a name.'); return; }
    setSaving(true);
    try {
      if (editing) {
        await api.patch(`/admin/workspaces/${editing.id}`, form);
        flash('success', `${form.name} updated.`);
      } else {
        const { data } = await api.post('/admin/workspaces', form);
        // A new sector gets its component list from the preset, so the client
        // has something to report against on day one.
        const preset = SECTOR_PRESETS[form.sector];
        if (preset?.components?.length && !templates.some(t => t.sector === form.sector)) {
          await api.post('/admin/templates', {
            name: preset.label, sector: form.sector,
            description: `Progress components for ${preset.label.toLowerCase()} projects.`,
            components: preset.components.map(([name, key_activities]) => ({ name, key_activities })),
          }).catch(() => {});
        }
        flash('success', `${data.name} created. Add its first user to let someone in.`);
      }
      setCreating(false); setEditing(null);
      await load();
    } catch (e) { flash('error', e.response?.data?.error || 'Could not save that.'); }
    setSaving(false);
  }

  async function toggleActive(w) {
    try {
      await api.patch(`/admin/workspaces/${w.id}`, { is_active: !w.is_active });
      flash('success', `${w.name} ${w.is_active ? 'deactivated' : 'reactivated'}.`);
      await load();
    } catch (e) { flash('error', e.response?.data?.error || 'Could not change that.'); }
  }

  async function removeWorkspace(w) {
    if (!window.confirm(`Remove "${w.name}"? Only possible while it holds no grievances.`)) return;
    try {
      await api.delete(`/admin/workspaces/${w.id}`);
      flash('success', 'Removed.');
      await load();
    } catch (e) { flash('error', e.response?.data?.error || 'Could not remove it.'); }
  }

  // Entrer chez un client : toutes les pages montrent alors SON espace, par
  // l'en-tete x-workspace-id (client/src/api.js, decide par server/workspace.js).
  // Rechargement complet plutot que navigation : chaque page refait ainsi ses
  // lectures dans le bon espace, sans garder en memoire celles de l'ancien.
  function enterWorkspace(w) {
    try {
      // Par onglet (sessionStorage) : voir le bandeau PilotBanner et api.js.
      sessionStorage.setItem('pilotWorkspace', String(w.id));
      sessionStorage.setItem('pilotWorkspaceName', w.name || w.slug || String(w.id));
    } catch { /* storage disabled */ }
    window.location.href = '/';
  }

  async function moveUser(username, workspace_id) {
    try {
      await api.patch(`/admin/users/${username}/workspace`, { workspace_id });
      flash('success', `${username} moved. Their lender scope was cleared — set it again in the new workspace.`);
      await load();
    } catch (e) { flash('error', e.response?.data?.error || 'Could not move that account.'); }
  }

  const wsName = id => workspaces.find(w => w.id === id)?.name || '—';

  if (setupNeeded) {
    return (
      <Page>
        <PageHeader title="Admin panel" subtitle="Clients, modules and sector templates" />
        <div className="rounded-xl border border-[#fde68a] bg-[#fffbeb] p-6">
          <p className="text-[13px] font-semibold text-[#d97706]">One setup step left</p>
          <p className="mt-1.5 text-[13px] text-[#d97706]">
            Run <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[12px] text-[#d97706] ring-1 ring-inset ring-[#fde68a]">scripts/add-workspaces.sql</code> in
            the Supabase SQL Editor, then reload this page.
          </p>
        </div>
      </Page>
    );
  }

  const TABS = [
    { key: 'workspaces', label: `Clients (${workspaces.length})` },
    { key: 'templates',  label: `Sector templates (${templates.length})` },
    { key: 'users',      label: `Users (${users.length})` },
    { key: 'locks',      label: lockedCount ? `Locked accounts (${lockedCount})` : 'Locked accounts',
      dot: lockedCount ? '#dc2626' : undefined },
    { key: 'security',   label: 'Security log' },
  ];

  return (
    <Page>
      <PageHeader title="Admin panel"
        subtitle="Every client on the platform, what they can see, and what progress means in their sector" />

      {msg && (
        <div className={`mb-4 flex items-center gap-2 rounded-xl border px-4 py-3 text-[13px] font-medium ${
          msg.type === 'error' ? 'border-[#fecaca] bg-[#fee2e2] text-[#dc2626]'
                               : 'border-[#a7f3d0] bg-[#ecfdf5] text-[#10b981]'}`}>
          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${msg.type === 'error' ? 'bg-[#ef4444]' : 'bg-[#10b981]'}`} />
          {msg.text}
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-5 mb-6">
        <Stat label="Clients"     value={workspaces.filter(w => w.is_active !== false).length} />
        <Stat label="Grievances"  value={workspaces.reduce((a, w) => a + (w.counts?.grievances || 0), 0)} />
        <Stat label="Check-list items" value={workspaces.reduce((a, w) => a + (w.counts?.items || 0), 0)} />
        <Stat label="Accounts"    value={users.length} />
      </div>

      <Tabs tabs={TABS} active={tab} onChange={setTab} />

      {loading && <p className="py-12 text-center text-[13px] text-[#8c826e]">Loading…</p>}

      {/* ───────────────────────────── CLIENTS ───────────────────────────── */}
      {!loading && tab === 'workspaces' && (
        <div className="space-y-5 mt-5">
          <div className="flex justify-end">
            <button onClick={startCreate}
              className="rounded-lg bg-[#152238] px-3.5 py-2 text-[13px] font-semibold text-white shadow-sm transition hover:bg-[#1d2e49]">
              + New client workspace
            </button>
          </div>

          {workspaces.length === 0 && <Empty title="No workspaces yet." />}

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
            {workspaces.map(w => (
              <Card key={w.id}>
                <div className="p-6">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <span className="w-3 h-3 rounded-full flex-shrink-0"
                          style={{ background: w.primary_color || '#152238' }} />
                        <span className="font-mono text-[11px] text-[#8c826e]">{w.slug}</span>
                        {w.sector && <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#152238]/[0.07] text-[#152238]">{w.sector}</span>}
                        {/* Switched off, not broken: a dormant client is a state, not a failure, so it takes the neutral ramp. */}
                        {w.is_active === false && <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-medium bg-[#faf3e0] text-[#1E1C10] ring-1 ring-inset ring-[#ebdcc0]"><span className="h-1.5 w-1.5 rounded-full bg-[#152238]" />inactive</span>}
                      </div>
                      <p className="text-[16px] font-semibold text-[#1E1C10] leading-snug tracking-[-0.01em]">{w.name}</p>
                      {w.client_name && <p className="text-[13px] text-[#74777C] mt-1">{w.client_name}</p>}
                    </div>
                    <div className="text-right text-[12px] text-[#74777C] flex-shrink-0 space-y-1 tabular-nums">
                      <p><span className="font-semibold text-[#1E1C10]">{w.counts?.users || 0}</span> users</p>
                      <p><span className="font-semibold text-[#1E1C10]">{w.counts?.projects || 0}</span> projects</p>
                      <p><span className="font-semibold text-[#1E1C10]">{w.counts?.grievances || 0}</span> grievances</p>
                      <p><span className="font-semibold text-[#1E1C10]">{w.counts?.items || 0}</span> items</p>
                    </div>
                  </div>

                  {/* What the client bought, not how it is doing: a module being
                      switched on is a category, not a good outcome, so both states
                      sit on the neutral ramp and the strike-through does the work. */}
                  <div className="mt-4 flex flex-wrap gap-1.5">
                    {Object.keys(MODULE_LABELS).map(m => (
                      <span key={m} className={`px-2 py-0.5 rounded-full text-[11px] font-medium ring-1 ring-inset ${
                        (w.modules || []).includes(m)
                          ? 'bg-[#faf3e0] text-[#1E1C10] ring-[#ebdcc0]'
                          : 'bg-[#faf3e0] text-[#8c826e] ring-[#ebdcc0] line-through'}`}>
                        {MODULE_LABELS[m]}
                      </span>
                    ))}
                  </div>

                  <div className="mt-5 flex flex-wrap gap-2">
                    {/* Entrer chez ce client. Ambre comme le bandeau de pilotage :
                        la couleur suit l'etat qu'elle declenche. */}
                    <button onClick={() => enterWorkspace(w)}
                      className="rounded-lg bg-[#b45309] px-3.5 py-2 text-[13px] font-semibold text-white shadow-sm transition hover:bg-[#92400e]">Enter</button>
                    <button onClick={() => startEdit(w)}
                      className="rounded-lg bg-[#152238] px-3.5 py-2 text-[13px] font-semibold text-white shadow-sm transition hover:bg-[#1d2e49]">Configure</button>
                    <button onClick={() => toggleActive(w)}
                      className="rounded-lg border border-[#d9ccb2] bg-white px-3.5 py-2 text-[13px] font-semibold text-[#1E1C10] shadow-sm transition hover:bg-[#faf3e0]">
                      {w.is_active === false ? 'Reactivate' : 'Deactivate'}
                    </button>
                    {(w.counts?.grievances || 0) === 0 && (
                      <button onClick={() => removeWorkspace(w)}
                        className="ml-auto rounded-lg bg-[#dc2626] px-3.5 py-2 text-[13px] font-semibold text-white shadow-sm transition hover:bg-[#912018]">Remove</button>
                    )}
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* ──────────────────────── SECTOR TEMPLATES ───────────────────────── */}
      {!loading && tab === 'templates' && (
        <div className="space-y-5 mt-5">
          <p className="text-[13px] text-[#74777C]">
            What “progress” means in a sector. A client's Progress tab reports against the
            components of the template matching its sector.
          </p>
          {templates.length === 0 && <Empty title="No templates yet" hint="Create a client in a sector and its template is seeded automatically." />}
          {templates.map(t => (
            <Card key={t.id}>
              <div className="p-6">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div>
                    <p className="text-[15px] font-semibold text-[#1E1C10] tracking-[-0.01em]">{t.name}</p>
                    <p className="text-[12px] text-[#8c826e] mt-1">
                      <span className="font-mono">{t.sector}</span>
                      {t.description ? ` · ${t.description}` : ''}
                    </p>
                  </div>
                  <span className="text-[12px] text-[#74777C] tabular-nums">{t.components.length} components</span>
                </div>
                <ol className="mt-4 divide-y divide-[#e5dcbf]">
                  {t.components.map(c => (
                    <li key={c.id} className="py-2.5 flex gap-3">
                      <span className="text-[12px] font-mono text-[#8c826e] w-6 flex-shrink-0 tabular-nums">{c.sort_order}</span>
                      <div className="min-w-0">
                        <p className="text-[13px] font-semibold text-[#1E1C10]">{c.name}</p>
                        {c.key_activities && <p className="text-[12px] text-[#74777C] mt-0.5">{c.key_activities}</p>}
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* ───────────────────────────── USERS ─────────────────────────────── */}
      {!loading && tab === 'locks' && <LockedAccounts onCount={setLockedCount} />}
      {!loading && tab === 'security' && <SecurityLog />}

      {!loading && tab === 'users' && (
        <div className="mt-5">
          <p className="text-[13px] text-[#74777C] mb-4">
            Which client each account belongs to. Roles, passwords and lender scope stay on the
            User Access page — moving an account here clears its scope, because scope points at
            projects that live in the old workspace.
          </p>
          <Card>
            <div className="overflow-x-auto">
              <table className="min-w-full text-[13px]">
                <thead>
                  <tr className="border-b border-[#ebdcc0] bg-[#faf3e0] text-left">
                    {['Account', 'Role', 'Workspace', 'Move to'].map(h => (
                      <th key={h} className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#74777C]">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e5dcbf]">
                  {users.map(u => (
                    <tr key={u.username} className="transition hover:bg-[#efe8d5]">
                      <td className="px-4 py-3 text-[13px] text-[#1E1C10]">{u.username}</td>
                      <td className="px-4 py-3 text-[13px] text-[#74777C]">{u.role}</td>
                      <td className="px-4 py-3 text-[13px] font-medium text-[#1E1C10]">{wsName(u.workspace_id)}</td>
                      <td className="px-4 py-3">
                        {u.username === user?.username ? (
                          <span className="text-[12px] text-[#8c826e]">your own account</span>
                        ) : (
                          <select value="" className={selectCls}
                            onChange={e => e.target.value && moveUser(u.username, Number(e.target.value))}>
                            <option value="">Move…</option>
                            {workspaces.filter(w => w.id !== u.workspace_id)
                              .map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
                          </select>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* ─────────────────────── CONFIGURE MODAL ─────────────────────────── */}
      {(creating || editing) && (
        <div className="fixed inset-0 bg-[#1E1C10]/40 z-50 flex items-center justify-center p-4"
          onClick={() => { setCreating(false); setEditing(null); }}>
          <div className="bg-white rounded-xl border border-[#ebdcc0] shadow-[0_20px_40px_-12px_rgba(16,24,40,0.25)] w-full max-w-xl max-h-[90vh] overflow-y-auto"
            onClick={e => e.stopPropagation()}>
            <div className="px-6 pt-5 pb-4 border-b border-[#e5dcbf]">
              <p className="text-[17px] font-semibold text-[#1E1C10] tracking-[-0.01em]">
                {editing ? `Configure ${editing.name}` : 'New client workspace'}
              </p>
              <p className="text-[13px] text-[#74777C] mt-1">
                Its own projects, grievances, check-list and users — separate from every other client.
              </p>
            </div>

            <div className="px-6 py-6 space-y-5">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-medium text-[#8c826e] uppercase tracking-[0.08em] mb-1.5">Workspace name</label>
                  <input className={inputCls + ' w-full'} value={form.name} placeholder="e.g. Kamoa — Copper"
                    onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#8c826e] uppercase tracking-[0.08em] mb-1.5">Short code</label>
                  <input className={inputCls + ' w-full'} value={form.slug} placeholder="kamoa" disabled={!!editing}
                    onChange={e => setForm(f => ({ ...f, slug: e.target.value }))} />
                  {editing && <p className="text-[12px] text-[#74777C] mt-1.5">Fixed once created.</p>}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-medium text-[#8c826e] uppercase tracking-[0.08em] mb-1.5">Sector</label>
                  <select className={selectCls + ' w-full'} value={form.sector}
                    onChange={e => setForm(f => ({ ...f, sector: e.target.value }))}>
                    <option value="">Choose a sector…</option>
                    {Object.entries(SECTOR_PRESETS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                    {templates.filter(t => !SECTOR_PRESETS[t.sector])
                      .map(t => <option key={t.sector} value={t.sector}>{t.name}</option>)}
                  </select>
                  <p className="text-[12px] text-[#74777C] mt-1.5">Decides the progress components.</p>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#8c826e] uppercase tracking-[0.08em] mb-1.5">Borrower / client name</label>
                  <input className={inputCls + ' w-full'} value={form.client_name} placeholder="Shown on forms and exports"
                    onChange={e => setForm(f => ({ ...f, client_name: e.target.value }))} />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#8c826e] uppercase tracking-[0.08em] mb-1.5">Modules</label>
                <div className="grid grid-cols-2 gap-2">
                  {Object.entries(MODULE_LABELS).map(([k, label]) => (
                    <label key={k} className="flex items-center gap-2 px-3 py-2 text-[13px] text-[#1E1C10] rounded-lg hover:bg-[#faf3e0] cursor-pointer">
                      <input type="checkbox" className="accent-[#152238]"
                        checked={(form.modules || []).includes(k)}
                        onChange={e => setForm(f => ({
                          ...f,
                          modules: e.target.checked
                            ? [...(f.modules || []), k]
                            : (f.modules || []).filter(m => m !== k),
                        }))} />
                      {label}
                    </label>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-medium text-[#8c826e] uppercase tracking-[0.08em] mb-1.5">Primary colour</label>
                  <div className="flex gap-2 items-center">
                    <input type="color" value={form.primary_color} className="w-10 h-9 rounded-lg border border-[#d9ccb2] bg-white shadow-sm"
                      onChange={e => setForm(f => ({ ...f, primary_color: e.target.value }))} />
                    <input className={inputCls + ' w-full'} value={form.primary_color}
                      onChange={e => setForm(f => ({ ...f, primary_color: e.target.value }))} />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#8c826e] uppercase tracking-[0.08em] mb-1.5">Logo URL</label>
                  <input className={inputCls + ' w-full'} value={form.logo_url} placeholder="https://…"
                    onChange={e => setForm(f => ({ ...f, logo_url: e.target.value }))} />
                </div>
              </div>
            </div>

            <div className="px-6 py-5 border-t border-[#e5dcbf] flex gap-3 justify-end">
              <button onClick={() => { setCreating(false); setEditing(null); }}
                className="rounded-lg border border-[#d9ccb2] bg-white px-3.5 py-2 text-[13px] font-semibold text-[#1E1C10] shadow-sm transition hover:bg-[#faf3e0]">Cancel</button>
              <button onClick={saveWorkspace} disabled={saving}
                className="rounded-lg bg-[#152238] px-3.5 py-2 text-[13px] font-semibold text-white shadow-sm transition hover:bg-[#1d2e49] disabled:opacity-50">
                {saving ? 'Saving…' : editing ? 'Save changes' : 'Create workspace'}
              </button>
            </div>
          </div>
        </div>
      )}
    </Page>
  );
}
