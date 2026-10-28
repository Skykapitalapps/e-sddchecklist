import { useState, useEffect, useCallback } from 'react';
import api from '../api';
import { Page, PageHeader, Card, Stat, Tabs, selectCls, inputCls, Empty } from '../components/ui';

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
  primary_color: '#1a3c5e', logo_url: '',
  modules: Object.keys(MODULE_LABELS),
};

export default function AdminPanel({ user }) {
  const [tab, setTab] = useState('workspaces');
  const [workspaces, setWorkspaces] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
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
      client_name: w.client_name || '', primary_color: w.primary_color || '#1a3c5e',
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
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5">
          <p className="text-sm font-bold text-amber-800">One setup step left</p>
          <p className="text-sm text-amber-700 mt-1">
            Run <code className="font-mono bg-amber-100 px-1 rounded">scripts/add-workspaces.sql</code> in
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
  ];

  return (
    <Page>
      <PageHeader title="Admin panel"
        subtitle="Every client on the platform, what they can see, and what progress means in their sector" />

      {msg && (
        <div className={`mb-4 px-4 py-2.5 rounded-xl text-sm font-semibold ${
          msg.type === 'error' ? 'bg-red-50 text-red-700 border border-red-200'
                               : 'bg-green-50 text-green-700 border border-green-200'}`}>
          {msg.text}
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
        <Stat label="Clients"     value={workspaces.filter(w => w.is_active !== false).length} />
        <Stat label="Grievances"  value={workspaces.reduce((a, w) => a + (w.counts?.grievances || 0), 0)} />
        <Stat label="Check-list items" value={workspaces.reduce((a, w) => a + (w.counts?.items || 0), 0)} />
        <Stat label="Accounts"    value={users.length} />
      </div>

      <Tabs tabs={TABS} active={tab} onChange={setTab} />

      {loading && <p className="text-center py-12 text-gray-400">Loading…</p>}

      {/* ───────────────────────────── CLIENTS ───────────────────────────── */}
      {!loading && tab === 'workspaces' && (
        <div className="space-y-4 mt-4">
          <div className="flex justify-end">
            <button onClick={startCreate}
              className="px-4 py-2 text-sm font-bold bg-[#1a3c5e] text-white rounded-xl hover:bg-[#122d47]">
              + New client workspace
            </button>
          </div>

          {workspaces.length === 0 && <Empty title="No workspaces yet." />}

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {workspaces.map(w => (
              <Card key={w.id}>
                <div className="p-5">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <span className="w-3 h-3 rounded-full flex-shrink-0"
                          style={{ background: w.primary_color || '#1a3c5e' }} />
                        <span className="font-mono text-[11px] text-gray-400">{w.slug}</span>
                        {w.sector && <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#1a3c5e]/10 text-[#1a3c5e]">{w.sector}</span>}
                        {w.is_active === false && <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-gray-200 text-gray-600">inactive</span>}
                      </div>
                      <p className="text-[17px] font-bold text-[#1a3c5e] leading-snug">{w.name}</p>
                      {w.client_name && <p className="text-sm text-gray-500 mt-0.5">{w.client_name}</p>}
                    </div>
                    <div className="text-right text-xs text-gray-500 flex-shrink-0 space-y-0.5">
                      <p><span className="font-bold text-gray-700">{w.counts?.users || 0}</span> users</p>
                      <p><span className="font-bold text-gray-700">{w.counts?.projects || 0}</span> projects</p>
                      <p><span className="font-bold text-gray-700">{w.counts?.grievances || 0}</span> grievances</p>
                      <p><span className="font-bold text-gray-700">{w.counts?.items || 0}</span> items</p>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {Object.keys(MODULE_LABELS).map(m => (
                      <span key={m} className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                        (w.modules || []).includes(m)
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-gray-100 text-gray-400 line-through'}`}>
                        {MODULE_LABELS[m]}
                      </span>
                    ))}
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <button onClick={() => startEdit(w)}
                      className="px-3 py-1.5 text-xs font-bold bg-[#1a3c5e] text-white rounded-lg hover:bg-[#122d47]">Configure</button>
                    <button onClick={() => toggleActive(w)}
                      className="px-3 py-1.5 text-xs font-bold text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50">
                      {w.is_active === false ? 'Reactivate' : 'Deactivate'}
                    </button>
                    {(w.counts?.grievances || 0) === 0 && (
                      <button onClick={() => removeWorkspace(w)}
                        className="ml-auto px-3 py-1.5 text-xs font-bold text-red-600 border border-red-200 rounded-lg hover:bg-red-50">Remove</button>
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
        <div className="space-y-4 mt-4">
          <p className="text-sm text-gray-500">
            What “progress” means in a sector. A client's Progress tab reports against the
            components of the template matching its sector.
          </p>
          {templates.length === 0 && <Empty title="No templates yet" hint="Create a client in a sector and its template is seeded automatically." />}
          {templates.map(t => (
            <Card key={t.id}>
              <div className="p-5">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div>
                    <p className="text-base font-bold text-[#1a3c5e]">{t.name}</p>
                    <p className="text-xs text-gray-400 mt-0.5">
                      <span className="font-mono">{t.sector}</span>
                      {t.description ? ` · ${t.description}` : ''}
                    </p>
                  </div>
                  <span className="text-xs text-gray-500">{t.components.length} components</span>
                </div>
                <ol className="mt-3 divide-y divide-gray-50">
                  {t.components.map(c => (
                    <li key={c.id} className="py-2 flex gap-3">
                      <span className="text-xs font-mono text-gray-400 w-6 flex-shrink-0">{c.sort_order}</span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-gray-800">{c.name}</p>
                        {c.key_activities && <p className="text-xs text-gray-500 mt-0.5">{c.key_activities}</p>}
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
      {!loading && tab === 'users' && (
        <div className="mt-4">
          <p className="text-sm text-gray-500 mb-3">
            Which client each account belongs to. Roles, passwords and lender scope stay on the
            User Access page — moving an account here clears its scope, because scope points at
            projects that live in the old workspace.
          </p>
          <Card>
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="bg-gray-50/80 border-b border-gray-100 text-left">
                    {['Account', 'Role', 'Workspace', 'Move to'].map(h => (
                      <th key={h} className="px-4 py-3 text-xs font-bold text-gray-400 uppercase tracking-wider">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {users.map(u => (
                    <tr key={u.username} className="hover:bg-amber-50/20">
                      <td className="px-4 py-2.5 text-sm text-gray-800">{u.username}</td>
                      <td className="px-4 py-2.5 text-xs text-gray-500">{u.role}</td>
                      <td className="px-4 py-2.5 text-xs font-semibold text-[#1a3c5e]">{wsName(u.workspace_id)}</td>
                      <td className="px-4 py-2.5">
                        {u.username === user?.username ? (
                          <span className="text-xs text-gray-400">your own account</span>
                        ) : (
                          <select value="" className={selectCls + ' text-xs'}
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
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4"
          onClick={() => { setCreating(false); setEditing(null); }}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto"
            onClick={e => e.stopPropagation()}>
            <div className="px-6 pt-5 pb-4 border-b border-gray-100">
              <p className="text-base font-black text-[#1a3c5e]">
                {editing ? `Configure ${editing.name}` : 'New client workspace'}
              </p>
              <p className="text-xs text-gray-400 mt-0.5">
                Its own projects, grievances, check-list and users — separate from every other client.
              </p>
            </div>

            <div className="px-6 py-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-1.5">Workspace name</label>
                  <input className={inputCls + ' w-full'} value={form.name} placeholder="e.g. Kamoa — Copper"
                    onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-1.5">Short code</label>
                  <input className={inputCls + ' w-full'} value={form.slug} placeholder="kamoa" disabled={!!editing}
                    onChange={e => setForm(f => ({ ...f, slug: e.target.value }))} />
                  {editing && <p className="text-[11px] text-gray-400 mt-1">Fixed once created.</p>}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-1.5">Sector</label>
                  <select className={selectCls + ' w-full'} value={form.sector}
                    onChange={e => setForm(f => ({ ...f, sector: e.target.value }))}>
                    <option value="">Choose a sector…</option>
                    {Object.entries(SECTOR_PRESETS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                    {templates.filter(t => !SECTOR_PRESETS[t.sector])
                      .map(t => <option key={t.sector} value={t.sector}>{t.name}</option>)}
                  </select>
                  <p className="text-[11px] text-gray-400 mt-1">Decides the progress components.</p>
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-1.5">Borrower / client name</label>
                  <input className={inputCls + ' w-full'} value={form.client_name} placeholder="Shown on forms and exports"
                    onChange={e => setForm(f => ({ ...f, client_name: e.target.value }))} />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-1.5">Modules</label>
                <div className="grid grid-cols-2 gap-1.5">
                  {Object.entries(MODULE_LABELS).map(([k, label]) => (
                    <label key={k} className="flex items-center gap-2 px-3 py-1.5 text-sm text-gray-700 rounded-lg hover:bg-amber-50 cursor-pointer">
                      <input type="checkbox" className="accent-[#1a3c5e]"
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

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-1.5">Primary colour</label>
                  <div className="flex gap-2 items-center">
                    <input type="color" value={form.primary_color} className="w-10 h-9 rounded border border-gray-200"
                      onChange={e => setForm(f => ({ ...f, primary_color: e.target.value }))} />
                    <input className={inputCls + ' w-full'} value={form.primary_color}
                      onChange={e => setForm(f => ({ ...f, primary_color: e.target.value }))} />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-1.5">Logo URL</label>
                  <input className={inputCls + ' w-full'} value={form.logo_url} placeholder="https://…"
                    onChange={e => setForm(f => ({ ...f, logo_url: e.target.value }))} />
                </div>
              </div>
            </div>

            <div className="px-6 pb-5 flex gap-3 justify-end">
              <button onClick={() => { setCreating(false); setEditing(null); }}
                className="px-4 py-2 text-sm font-semibold text-gray-600 border border-gray-200 rounded-xl hover:bg-gray-50">Cancel</button>
              <button onClick={saveWorkspace} disabled={saving}
                className="px-4 py-2 text-sm font-bold bg-[#1a3c5e] text-white rounded-xl hover:bg-[#122d47] disabled:opacity-50">
                {saving ? 'Saving…' : editing ? 'Save changes' : 'Create workspace'}
              </button>
            </div>
          </div>
        </div>
      )}
    </Page>
  );
}
