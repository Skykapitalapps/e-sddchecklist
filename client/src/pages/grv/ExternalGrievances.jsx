import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell,
} from 'recharts';
import api from '../../api';
import MultiSelectDropdown from '../../components/MultiSelectDropdown';

const NATURE_COLORS = [
  '#8B4513','#1a1a1a','#4169E1','#DAA520','#B22222',
  '#FF69B4','#708090','#9370DB','#A0522D','#2F4F4F','#191970',
];

// L3 and above: out of the project team's hands. The labels themselves come
// from /grievances/config so the filter offers exactly what the API accepts.
const ESCALATED_LEVELS = ['level_3_senior_management', 'level_4_external_mediator', 'level_5_federal_ministry_works'];

const STATUS_META = {
  open:   { bg: 'bg-blue-50',  text: 'text-blue-700',  label: 'Open'   },
  closed: { bg: 'bg-gray-100', text: 'text-gray-600',  label: 'Closed' },
};
const RISK_META = {
  high:   { bg: 'bg-red-100',   text: 'text-red-700',   label: 'High'   },
  medium: { bg: 'bg-amber-100', text: 'text-amber-700', label: 'Medium' },
  low:    { bg: 'bg-green-100', text: 'text-green-700', label: 'Low'    },
};

function Badge({ type, value }) {
  const meta = type === 'risk' ? RISK_META[value] : STATUS_META[value];
  if (!meta) return <span className="text-xs text-gray-400 capitalize">{value || '—'}</span>;
  return <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-semibold ${meta.bg} ${meta.text}`}>{meta.label}</span>;
}

// ── Follow-up rule ──────────────────────────────────────────────────────────
// "Untouched" means no edit since it was uploaded — closing, acknowledging or
// editing the record all count as follow-up and reset the clock (updated_at).
const FOLLOW_UP_DAYS = 14;
function daysSinceActivity(g) {
  const last = Math.max(
    g.created_at ? new Date(g.created_at).getTime() : 0,
    g.updated_at ? new Date(g.updated_at).getTime() : 0,
  );
  return last ? Math.floor((Date.now() - last) / 86400000) : 0;
}
// ONE rule for "needs follow-up", used by the banner, the KPI card, the list
// filter, the row badge and the exports — so the same grievance is never
// counted two different ways on the same screen. A grievance needs follow-up
// when it is still open AND either someone flagged it, or nothing has happened
// to it for 14 days. A closed grievance never needs follow-up.
const needsFollowUp = (g) =>
  g.status === 'open' && (g.follow_up_required || daysSinceActivity(g) >= FOLLOW_UP_DAYS);
const isStale = (g) => g.status === 'open' && daysSinceActivity(g) >= FOLLOW_UP_DAYS;

// ── Grievance forms ─────────────────────────────────────────────────────────
// The two signed papers behind every grievance: the form filled in when the
// complaint is received, and the one signed when it is resolved. Uploads go
// straight to storage through a short-lived signed URL, so a 20 MB scan never
// passes through the API.
const FORM_KINDS = [
  { type: 'grievance_form', label: 'Grievance form', hint: 'The form filled in and signed when the complaint was received.' },
  { type: 'closing_form',   label: 'Closing form',   hint: 'The form signed by the complainant when the grievance was resolved.' },
];
const ACCEPT = '.pdf,.docx,.xlsx,.png,.jpg,.jpeg,.zip';
const MAX_MB = 25;

function GrievanceForms({ grievance, canAttach, canRemove, only, onChange, compact }) {
  const [files, setFiles] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const { data } = await api.get(`/grievances/${grievance.id}/forms`);
      setFiles(data);
    } catch (e) {
      const d = e.response?.data;
      setError(d?.error === 'setup_required' ? d.message : 'Could not read the attached forms.');
      setFiles([]);
    }
  }, [grievance.id]);
  useEffect(() => { load(); }, [load]);

  async function upload(docType, file) {
    if (!file) return;
    if (file.size > MAX_MB * 1024 * 1024) { setError(`That file is larger than ${MAX_MB} MB.`); return; }
    setBusy(docType); setError('');
    try {
      const { data: slot } = await api.post(`/grievances/${grievance.id}/forms/request-upload`,
        { filename: file.name, doc_type: docType });
      const put = await fetch(slot.signedUrl, {
        method: 'PUT', body: file,
        headers: { 'content-type': file.type || 'application/octet-stream' },
      });
      if (!put.ok) throw new Error('upload failed');
      await api.post(`/grievances/${grievance.id}/forms/confirm-upload`,
        { storedPath: slot.storedPath, filename: file.name, doc_type: docType });
      await load();
      onChange?.();
    } catch (e) {
      const d = e.response?.data;
      setError(d?.error === 'setup_required' ? d.message : d?.error || 'Could not upload that file.');
    }
    setBusy('');
  }

  async function open(f) {
    try {
      const { data } = await api.get(`/grievances/${grievance.id}/forms/${f.id}/download`);
      window.open(data.signedUrl, '_blank', 'noopener');
    } catch { setError('Could not open that file.'); }
  }

  async function remove(f) {
    if (!window.confirm(`Remove "${f.filename}"?`)) return;
    try {
      await api.delete(`/grievances/${grievance.id}/forms/${f.id}`);
      await load();
      onChange?.();
    } catch { setError('Could not remove that file.'); }
  }

  const kinds = only ? FORM_KINDS.filter(k => k.type === only) : FORM_KINDS;

  return (
    <div className="space-y-3">
      {kinds.map(kind => {
        const mine = (files || []).filter(f => f.doc_type === kind.type);
        return (
          <div key={kind.type} className={`rounded-xl border ${mine.length ? 'border-gray-200 bg-white' : 'border-dashed border-gray-300 bg-gray-50/60'} px-4 py-3`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#1a3c5e]">
                  {kind.label}
                  {mine.length > 0
                    ? <span className="ml-2 px-1.5 py-0.5 rounded text-[10px] font-bold bg-green-100 text-green-700">uploaded</span>
                    : <span className="ml-2 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-700">missing</span>}
                </p>
                {!compact && <p className="text-[11px] text-gray-400 mt-0.5">{kind.hint}</p>}
              </div>
              {canAttach && (
                <label className="px-3 py-1.5 text-xs font-bold text-white bg-[#1a3c5e] rounded-lg hover:bg-[#122d47] cursor-pointer whitespace-nowrap">
                  {busy === kind.type ? 'Uploading…' : mine.length ? 'Add another' : 'Upload'}
                  <input type="file" accept={ACCEPT} className="hidden" disabled={!!busy}
                    onChange={e => { upload(kind.type, e.target.files?.[0]); e.target.value = ''; }} />
                </label>
              )}
            </div>

            {files === null && <p className="text-xs text-gray-400 mt-2">Loading…</p>}
            {mine.map(f => (
              <div key={f.id} className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                <button onClick={() => open(f)} className="font-semibold text-[#1a3c5e] hover:underline truncate max-w-[280px]">
                  📄 {f.filename}
                </button>
                <span className="text-gray-400">
                  {f.uploaded_by} · {new Date(f.uploaded_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                </span>
                {canRemove && (
                  <button onClick={() => remove(f)} className="ml-auto text-red-500 hover:text-red-700 font-semibold">Remove</button>
                )}
              </div>
            ))}
          </div>
        );
      })}
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}

function KPICard({ label, value, sub, borderColor, valueColor, icon }) {
  return (
    <div className="bg-white rounded-xl shadow-sm overflow-hidden">
      <div className={`h-1 ${borderColor}`} />
      <div className="p-5">
        <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{label}</p>
        <div className="flex items-end gap-2">
          {icon && <span className="text-lg mb-0.5">{icon}</span>}
          <p className={`text-4xl font-black ${valueColor}`}>{value ?? '—'}</p>
        </div>
        {sub && <p className="text-xs text-gray-400 mt-1.5 flex items-center gap-1">
          <span className={`w-2 h-2 rounded-full inline-block ${borderColor}`} />
          {sub}
        </p>}
      </div>
    </div>
  );
}

export default function ExternalGrievances({ user }) {
  const navigate = useNavigate();
  const isAdmin = user?.role === 'admin';
  const isAuditor = user?.role === 'auditor';
  // Submitters (grievance officers) may close/reopen grievances — the API
  // limits them to exactly that (status + resolving solution). Delete stays admin.
  const canClose = isAdmin || user?.role === 'submitter';

  const [tab, setTab] = useState('dashboard');
  const [grievances, setGrievances] = useState([]);
  const [stats, setStats] = useState(null);
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [closingId, setClosingId] = useState(null);

  // ESG Activities
  const [activities, setActivities] = useState([]);
  const emptyActivity = {
    activity_date: new Date().toISOString().split('T')[0],
    project_id: '', sub_section_id: '', community_name: '',
    title: '', description: '', participants: '', conducted_by: '',
  };
  const [activityModal, setActivityModal] = useState(false);
  const [actForm, setActForm] = useState(emptyActivity);
  const [actError, setActError] = useState('');
  const [actSaving, setActSaving] = useState(false);

  // Close modal state
  const [closeModal, setCloseModal] = useState(null); // grievance object to close
  const [closeSolution, setCloseSolution] = useState('');
  const [closeError, setCloseError] = useState('');
  const [closeHasForm, setCloseHasForm] = useState(false);

  // Filters — sub_section_ids is an array so several sub-sections can be picked at once
  const [filters, setFilters] = useState({
    project_id: '', sub_section_ids: [], escalation_level: '', from: '', to: '',
    risk_significance: '', nature_of_grievance: '',
  });
  const [search, setSearch] = useState('');
  // "Show only grievances late for follow-up" — set by the alert banner.
  const [lateOnly, setLateOnly] = useState(false);
  const [natureOptions, setNatureOptions] = useState([]);
  const [escalationLevels, setEscalationLevels] = useState([]);
  const [subDropdownOpen, setSubDropdownOpen] = useState(false);

  // Listed under their project, so the Kebbi sections stay together under
  // Sokoto Badagry instead of being scattered among LCCH's.
  const subGroups = projects
    .filter(p => !filters.project_id || p.id === parseInt(filters.project_id))
    .map(p => ({ label: p.name, options: (p.grv_sub_sections || []).map(s => ({ value: String(s.id), label: s.name })) }));

  const allSubSections = projects.flatMap(p => p.grv_sub_sections || []);

  const hasActiveFilters = Object.values(filters).some(v => Array.isArray(v) ? v.length > 0 : Boolean(v));

  // ── Report export (PDF / Excel) ───────────────────────────────────────────
  const [reportOpen, setReportOpen] = useState(false);
  const [reportBusy, setReportBusy] = useState('');   // '' | 'pdf' | 'excel'
  const [reportError, setReportError] = useState('');
  const [report, setReport] = useState({ project_id: '', sub_section_ids: [], from: '', to: '' });

  const reportSubGroups = projects
    .filter(p => !report.project_id || p.id === parseInt(report.project_id))
    .map(p => ({ label: p.name, options: (p.grv_sub_sections || []).map(s => ({ value: String(s.id), label: s.name })) }));

  function openReport() {
    // start from whatever is on screen, so "export what I'm looking at" is one click
    setReport({
      project_id: filters.project_id || '',
      sub_section_ids: filters.sub_section_ids || [],
      from: filters.from || '', to: filters.to || '',
    });
    setReportError('');
    setReportOpen(true);
  }

  async function makeReport(format) {
    setReportBusy(format); setReportError('');
    try {
      // Pull the rows fresh for exactly the chosen scope, rather than whatever
      // the screen happens to be filtered to.
      const params = new URLSearchParams();
      if (report.project_id) params.set('project_id', report.project_id);
      if (report.sub_section_ids.length) params.set('sub_section_id', report.sub_section_ids.join(','));
      if (report.from) params.set('from', report.from);
      if (report.to) params.set('to', report.to);
      const { data } = await api.get(`/grievances?${params}`);
      if (!data.length) { setReportError('No grievances match that selection.'); setReportBusy(''); return; }

      const proj = projects.find(p => p.id === Number(report.project_id));
      const names = projects.flatMap(p => p.grv_sub_sections || [])
        .filter(s => report.sub_section_ids.includes(String(s.id))).map(s => s.name);

      const args = {
        grievances: data,
        projectName: proj?.name || (report.project_id ? '' : 'All projects'),
        sectionNames: names,
        from: report.from, to: report.to,
        preparedBy: user?.username,
      };
      if (format === 'excel') {
        const { buildGrievanceWorkbook } = await import('../../lib/grievanceWorkbook');
        await buildGrievanceWorkbook(args);
      } else {
        const { buildGrievanceReport } = await import('../../lib/grievanceReport');
        await buildGrievanceReport(args);
      }
      setReportOpen(false);
    } catch (err) {
      setReportError('Could not build the export. Please try again.');
    }
    setReportBusy('');
  }

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      Object.entries(filters).forEach(([k, v]) => {
        if (Array.isArray(v)) { if (v.length) params.set('sub_section_id', v.join(',')); }
        else if (v) params.set(k, v);
      });
      if (search) params.set('search', search);
      // Activities share the project / sub-section / date filters
      const actParams = new URLSearchParams();
      ['project_id','from','to'].forEach(k => { if (filters[k]) actParams.set(k, filters[k]); });
      if (filters.sub_section_ids.length) actParams.set('sub_section_id', filters.sub_section_ids.join(','));
      const [gRes, sRes, pRes, aRes] = await Promise.all([
        api.get(`/grievances?${params}`),
        api.get('/grievances/stats/summary'),
        api.get('/grv-projects'),
        // Fail-soft so the page still works if the activities table isn't created yet
        api.get(`/esg-activities?${actParams}`).catch(() => ({ data: [] })),
      ]);
      setGrievances(gRes.data);
      setStats(sRes.data);
      setProjects(pRes.data);
      setActivities(aRes.data);
      // Only rebuild the nature list when no nature is selected, so the
      // dropdown keeps all choices while one of them is active.
      if (!filters.nature_of_grievance) {
        setNatureOptions([...new Set(gRes.data.map(g => g.nature_of_grievance).filter(Boolean))].sort());
      }
    } catch {}
    setLoading(false);
  }, [filters, search]);

  useEffect(() => { loadAll(); }, [loadAll]);
  // The escalation ladder comes from the API, so the filter and the detail
  // panel show exactly the levels the API accepts.
  useEffect(() => {
    api.get('/grievances/config')
      .then(r => setEscalationLevels(r.data.escalationLevels || []))
      .catch(() => {});
  }, []);

  function initiateClose(g) {
    if (g.status === 'open') {
      setCloseModal(g);
      setCloseSolution(g.proposed_resolution || '');
      setCloseHasForm(!!g.has_closing_form);
      setCloseError('');
    } else {
      // Reopen — no modal needed
      doToggleStatus(g, 'open', '');
    }
  }

  async function doToggleStatus(g, newStatus, solution) {
    setClosingId(g.id);
    try {
      const patch = { status: newStatus };
      if (newStatus === 'closed') {
        patch.resolving_solution = solution;
        patch.closed_at = new Date().toISOString();
      }
      await api.patch(`/grievances/${g.id}`, patch);
      setGrievances(prev => prev.map(x => x.id === g.id ? { ...x, ...patch } : x));
      if (selected?.id === g.id) setSelected(s => ({ ...s, ...patch }));
      loadAll();
    } catch (e) {
      setClosingId(null);
      // Hand the reason back rather than swallowing it — closing can now be
      // refused, and "nothing happened" is the worst possible answer.
      return e.response?.data?.error || 'Could not save that change.';
    }
    setClosingId(null);
    return null;
  }

  async function submitCloseModal() {
    if (!closeSolution.trim()) { setCloseError('Resolving solution is required.'); return; }
    if (!closeHasForm) { setCloseError('Upload the signed closing form before closing this grievance.'); return; }
    const g = closeModal;
    setCloseModal(null);
    const err = await doToggleStatus(g, 'closed', closeSolution.trim());
    // The server checks for the closing form too; if it refuses, reopen the
    // modal with the reason rather than failing silently.
    if (err) { setCloseModal(g); setCloseError(err); }
  }

  async function handleDelete(id) {
    if (!window.confirm('Delete this grievance?')) return;
    await api.delete(`/grievances/${id}`).catch(() => {});
    setSelected(null);
    loadAll();
  }

  async function saveActivity() {
    if (!actForm.title.trim()) { setActError('Please give the activity a name.'); return; }
    if (!actForm.activity_date) { setActError('Please choose a date.'); return; }
    setActSaving(true);
    try {
      await api.post('/esg-activities', actForm);
      setActivityModal(false);
      setActForm(emptyActivity);
      loadAll();
    } catch {
      setActError('Could not save the activity. Please try again.');
    }
    setActSaving(false);
  }

  async function deleteActivity(id) {
    if (!window.confirm('Delete this activity?')) return;
    await api.delete(`/esg-activities/${id}`).catch(() => {});
    loadAll();
  }

  function exportCSV() {
    const cols = ['reference_no','date_of_receipt','project_name','sub_section_name','community_name','nature_type','nature_of_grievance','issue_description','risk_significance','priority_level','status','escalation_level','deadline','submitted_by'];
    const rows = [cols.join(','), ...displayed.map(g => cols.map(c => JSON.stringify(g[c] ?? '')).join(','))];
    const blob = new Blob([rows.join('\n')], { type: 'text/csv' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = `grievances-${new Date().toISOString().split('T')[0]}.csv`; a.click();
  }

  const displayedBase = tab === 'open' ? grievances.filter(g => g.status === 'open')
    : tab === 'closed' ? grievances.filter(g => g.status === 'closed')
    : grievances;
  const displayed = lateOnly ? displayedBase.filter(needsFollowUp) : displayedBase;

  // Nature breakdown from current grievances
  const natureCounts = {};
  for (const g of grievances) {
    if (g.nature_of_grievance) {
      natureCounts[g.nature_of_grievance] = (natureCounts[g.nature_of_grievance] || 0) + 1;
    }
  }
  const natureData = Object.entries(natureCounts)
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value);

  const totalOpen   = grievances.filter(g => g.status === 'open').length;
  const totalClosed = grievances.filter(g => g.status === 'closed').length;
  const closureRate = grievances.length > 0 ? Math.round((totalClosed / grievances.length) * 100) : 0;
  const today = new Date().toISOString().split('T')[0];
  const overdue   = grievances.filter(g => g.status === 'open' && g.deadline && g.deadline < today).length;
  const escalated = grievances.filter(g => ['level_3_senior_management','level_4_external_mediator'].includes(g.escalation_level)).length;
  const followUps = grievances.filter(needsFollowUp);
  const flaggedButClosed = grievances.filter(g => g.status === 'closed' && g.follow_up_required).length;

  const TABS = [
    { key: 'dashboard',  label: 'Dashboard' },
    { key: 'all',        label: `All (${grievances.length})` },
    { key: 'open',       label: `Open (${totalOpen})` },
    { key: 'closed',     label: `Closed (${totalClosed})` },
    { key: 'activities', label: `ESG Activities (${activities.length})` },
  ];

  // For auditor (lender) accounts: what they were granted. The project list from
  // the API is already trimmed to their scope, so it is the source of truth.
  const auditScopeName = isAuditor ? (() => {
    const wholeProjects = user.scope_project_ids || (user.scope_project_id ? [user.scope_project_id] : []);
    return projects.map(p => wholeProjects.includes(p.id)
      ? p.name
      : `${p.name} — ${(p.grv_sub_sections || []).map(s => s.name).join(', ')}`
    ).join(' · ');
  })() : '';

  // An auditor granted several projects/sections still gets the filters, limited
  // to what they may see. With a single section there is nothing to choose.
  const auditorHasChoice = projects.length > 1 ||
    projects.reduce((n, p) => n + (p.grv_sub_sections || []).length, 0) > 1;
  const showScopeFilters = !isAuditor || auditorHasChoice;

  return (
    <div className="min-h-screen" style={{ background: '#FDF6E3' }}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">

        {/* ── HEADER ── */}
        <div className="bg-white rounded-2xl shadow-sm border border-amber-100 p-4 mb-5">
          <div className="flex flex-wrap items-center gap-4">
            {/* Logo + title */}
            <div className="flex items-center gap-3 mr-4">
              <svg width="56" height="56" viewBox="0 0 56 56" className="flex-shrink-0 rounded-lg" xmlns="http://www.w3.org/2000/svg">
                {/* Yellow background */}
                <rect width="56" height="56" fill="#FFD700"/>
                {/* Red border */}
                <rect x="2" y="2" width="52" height="52" fill="none" stroke="#CC0000" strokeWidth="4"/>
                {/* HITECH text */}
                <text x="28" y="14" textAnchor="middle" fill="#CC0000" fontFamily="Arial Black, sans-serif" fontWeight="900" fontSize="9" letterSpacing="0.5">HITECH</text>
                {/* Big H */}
                <text x="28" y="46" textAnchor="middle" fill="#CC0000" fontFamily="Arial Black, sans-serif" fontWeight="900" fontSize="34">H</text>
              </svg>
              <div>
                <h1 className="text-xl font-black text-[#1a3c5e]">Grievance Tracker</h1>
                <p className="text-xs text-gray-400">{isAuditor ? `Audit view — ${auditScopeName || 'loading…'}` : 'All Projects — 2025 & 2026'}</p>
              </div>
            </div>

            {/* Filters */}
            <div className="flex flex-wrap gap-2 flex-1">
              {showScopeFilters && (
                <select value={filters.project_id} onChange={e => setFilters(f=>({...f, project_id: e.target.value, sub_section_ids: []}))}
                  className="px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#1a3c5e] min-w-[140px]">
                  <option value="">Project — All</option>
                  {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              )}
              {showScopeFilters && (
                <MultiSelectDropdown label="Sub-sections" groups={subGroups}
                  selected={filters.sub_section_ids}
                  onChange={v => setFilters(f => ({ ...f, sub_section_ids: v.map(String) }))}
                  emptyText={`No sub-sections${filters.project_id ? ' for this project' : ''}.`} />
              )}
              {isAuditor && auditScopeName && (
                <span className="px-3 py-2 text-sm font-bold text-[#1a3c5e] bg-amber-50 border border-amber-200 rounded-lg">
                  🔒 {auditScopeName}
                </span>
              )}
              <select value={filters.escalation_level} onChange={e => setFilters(f=>({...f, escalation_level: e.target.value}))}
                className="px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#1a3c5e] min-w-[160px]">
                <option value="">Escalation — All</option>
                {escalationLevels.map(l => <option key={l.value} value={l.value}>{l.label}</option>)}
              </select>
              <select value={filters.nature_of_grievance} onChange={e => setFilters(f=>({...f, nature_of_grievance: e.target.value}))}
                className="px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#1a3c5e] min-w-[160px]">
                <option value="">Nature — All</option>
                {natureOptions.map(n => <option key={n} value={n}>{n.replace(/_/g,' ')}</option>)}
              </select>
              <input type="date" value={filters.from} onChange={e => setFilters(f=>({...f, from: e.target.value}))}
                className="px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1a3c5e]" />
              <input type="date" value={filters.to} onChange={e => setFilters(f=>({...f, to: e.target.value}))}
                className="px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1a3c5e]" />
              {hasActiveFilters && (
                <button onClick={() => setFilters({project_id:'',sub_section_ids:[],escalation_level:'',from:'',to:'',risk_significance:'',nature_of_grievance:''})}
                  className="px-3 py-2 text-xs font-semibold text-red-600 border border-red-200 rounded-lg hover:bg-red-50 transition-colors">
                  Clear Filters
                </button>
              )}
            </div>

            {/* Actions */}
            <div className="flex gap-2">
              <button onClick={exportCSV} className="px-3 py-2 text-xs font-medium text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors">
                Export CSV
              </button>
              <button onClick={openReport}
                className="px-3 py-2 text-xs font-bold text-white bg-[#1a3c5e] rounded-lg hover:bg-[#122d47] transition-colors">
                Report — PDF / Excel
              </button>
              {!isAuditor && (
                <button onClick={() => navigate('/grv/submit')} className="px-3 py-2 text-xs font-semibold bg-[#1a3c5e] text-white rounded-lg hover:bg-[#122d47] transition-colors">
                  + New
                </button>
              )}
            </div>
          </div>
        </div>

        {/* ── FOLLOW-UP ALERT — the same count as the KPI card ── */}
        {followUps.length > 0 && (
          <div className="mb-5 flex flex-wrap items-center gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 shadow-sm">
            <span className="text-xl">⏰</span>
            <p className="flex-1 min-w-[220px] text-sm font-semibold text-red-800">
              {followUps.length} open grievance{followUps.length !== 1 ? 's need' : ' needs'} follow-up —
              flagged for action, or no activity for {FOLLOW_UP_DAYS}+ days.
            </p>
            <button
              onClick={() => { setTab('open'); setLateOnly(true); }}
              className="px-3 py-1.5 text-xs font-bold text-white bg-red-600 rounded-lg hover:bg-red-700 transition-colors">
              View them
            </button>
          </div>
        )}

        {/* ── TABS ── */}
        <div className="flex gap-1 mb-5 bg-white/80 rounded-xl p-1 border border-amber-100 w-fit shadow-sm">
          {TABS.map(t => (
            <button key={t.key} onClick={() => setTab(t.key)}
              className={`px-4 py-1.5 rounded-lg text-sm font-semibold transition-colors ${
                tab === t.key ? 'bg-[#1a3c5e] text-white shadow-sm' : 'text-gray-500 hover:text-[#1a3c5e]'
              }`}>
              {t.label}
            </button>
          ))}
        </div>

        {/* ══════ DASHBOARD ══════ */}
        {tab === 'dashboard' && (
          <div className="space-y-5">

            {/* Risk filter pills */}
            <div>
              <p className="text-xs font-bold text-gray-500 uppercase tracking-widest mb-2">Risk Significance</p>
              <div className="flex gap-2">
                {['high','medium','low'].map(r => (
                  <button key={r} onClick={() => setFilters(f => ({...f, risk_significance: f.risk_significance === r ? '' : r}))}
                    className={`px-4 py-2 rounded-lg text-sm font-semibold border transition-colors ${
                      filters.risk_significance === r
                        ? r === 'high' ? 'bg-red-600 text-white border-red-600'
                          : r === 'medium' ? 'bg-amber-500 text-white border-amber-500'
                          : 'bg-green-600 text-white border-green-600'
                        : 'bg-white text-gray-600 border-gray-200 hover:border-gray-400'
                    }`}>
                    {r}
                  </button>
                ))}
              </div>
            </div>

            {/* KPI row 1 */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <KPICard label="Total Grievances"  value={grievances.length} sub="All Grievances"         borderColor="bg-[#1a3c5e]" valueColor="text-[#1a3c5e]" />
              <KPICard label="Open Grievances"   value={totalOpen}         sub="Awaiting Resolution"    borderColor="bg-red-500"    valueColor="text-red-600"   icon="ⓘ" />
              <KPICard label="Closed Grievances" value={totalClosed}       sub="Successfully Resolved"  borderColor="bg-green-500"  valueColor="text-green-600" icon="ⓘ" />
              <KPICard label="Closure Rate (%)"  value={`${closureRate}%`} sub="Target: 80%"            borderColor="bg-[#1a3c5e]" valueColor="text-[#1a3c5e]" />
            </div>

            {/* KPI row 2 — three distinct things, no overlap:
                past its deadline / raised up the chain / nobody has touched it. */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <KPICard label="Needs Follow-Up"     value={followUps.length} sub={`Flagged, or untouched ${FOLLOW_UP_DAYS}+ days`} borderColor="bg-red-500"    valueColor="text-red-600"    icon="⏰" />
              <KPICard label="Overdue Grievances"  value={overdue}          sub="Open, past their deadline"                       borderColor="bg-yellow-400" valueColor="text-yellow-600" />
              <KPICard label="Escalated Grievances" value={escalated}       sub="At L3 or L4 — require attention"                 borderColor="bg-yellow-400" valueColor="text-yellow-600" />
            </div>
            {flaggedButClosed > 0 && (
              <p className="text-xs text-gray-400 -mt-1">
                {flaggedButClosed} closed grievance{flaggedButClosed !== 1 ? 's' : ''} still carry the
                “follow-up required” flag from when they were open. Closed cases are not counted above.
              </p>
            )}

            {/* Breakdown */}
            <div>
              <p className="text-xs font-bold text-gray-500 uppercase tracking-widest mb-3">Breakdown</p>
              <div className="bg-white rounded-2xl shadow-sm border border-amber-100 p-5">
                <h3 className="text-base font-bold text-gray-800 mb-4 text-center">Nature of Grievances</h3>
                {natureData.length === 0 ? (
                  <div className="text-center py-12 text-gray-300 text-sm">No data</div>
                ) : (
                  <ResponsiveContainer width="100%" height={natureData.length * 36 + 40}>
                    <BarChart data={natureData} layout="vertical" margin={{ left: 220, right: 20, top: 5, bottom: 5 }}>
                      <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                      <YAxis type="category" dataKey="name" width={210} tick={{ fontSize: 11, fill: '#374151' }} />
                      <Tooltip formatter={(v) => [v, 'Grievances']} />
                      <Bar dataKey="value" radius={[0, 4, 4, 0]} barSize={20}>
                        {natureData.map((_, i) => <Cell key={i} fill={NATURE_COLORS[i % NATURE_COLORS.length]} />)}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            {/* Monthly trend */}
            {stats?.byMonth && (
              <div className="bg-white rounded-2xl shadow-sm border border-amber-100 p-5">
                <h3 className="text-base font-bold text-gray-800 mb-4">Monthly Trend</h3>
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={stats.byMonth} barSize={24}>
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="total"  name="Total"  fill="#1a3c5e" radius={[4,4,0,0]} />
                    <Bar dataKey="closed" name="Closed" fill="#16a34a" radius={[4,4,0,0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        )}

        {/* ══════ ESG ACTIVITIES ══════ */}
        {tab === 'activities' && (
          <div>
            <div className="bg-white rounded-2xl border border-amber-100 shadow-sm overflow-hidden">
              <div className="px-5 py-3 border-b border-gray-100 flex items-center justify-between">
                <div>
                  <span className="text-sm font-semibold text-gray-700">{activities.length} activit{activities.length !== 1 ? 'ies' : 'y'}</span>
                  <span className="text-xs text-gray-400 ml-2">Everything done for the community: meetings, trainings, donations, consultations...</span>
                </div>
                {isAdmin && (
                  <button onClick={() => { setActForm(emptyActivity); setActError(''); setActivityModal(true); }}
                    className="px-3 py-2 text-xs font-semibold bg-[#1a3c5e] text-white rounded-lg hover:bg-[#122d47] transition-colors">
                    + Record Activity
                  </button>
                )}
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead>
                    <tr className="bg-gray-50/80 border-b border-gray-100 text-left">
                      {['Date','Project','Community','Activity','Participants','Conducted By','Actions'].map(h => (
                        <th key={h} className="px-4 py-3 text-xs font-bold text-gray-400 uppercase tracking-wider whitespace-nowrap">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {loading && <tr><td colSpan={7} className="px-4 py-10 text-center text-gray-400 text-sm">Loading...</td></tr>}
                    {!loading && activities.length === 0 && (
                      <tr><td colSpan={7} className="px-4 py-10 text-center text-gray-400 text-sm">
                        No activities recorded yet.{isAdmin ? ' Click "+ Record Activity" to add the first one.' : ''}
                      </td></tr>
                    )}
                    {activities.map(a => (
                      <tr key={a.id} className="hover:bg-amber-50/20 transition-colors">
                        <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">{a.activity_date || '—'}</td>
                        <td className="px-4 py-3 text-xs font-medium text-gray-700 whitespace-nowrap">
                          {a.project_name || '—'}{a.sub_section_name ? ` — ${a.sub_section_name}` : ''}
                        </td>
                        <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">{a.community_name || '—'}</td>
                        <td className="px-4 py-3">
                          <p className="text-xs font-semibold text-gray-800">{a.title}</p>
                          {a.description && <p className="text-xs text-gray-400 max-w-[320px] whitespace-pre-wrap break-words mt-0.5">{a.description}</p>}
                        </td>
                        <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">{a.participants ?? '—'}</td>
                        <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">{a.conducted_by || '—'}</td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {isAdmin && (
                            <button onClick={() => deleteActivity(a.id)}
                              className="px-2 py-1 text-xs bg-red-50 text-red-600 rounded-lg hover:bg-red-100 transition-colors">
                              Del
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ══════ TABLE TABS ══════ */}
        {tab !== 'dashboard' && tab !== 'activities' && (
          <div>
            {/* Search */}
            <div className="mb-3 flex gap-2 items-center">
              <input type="text" placeholder="Search reference, community, description..." value={search}
                onChange={e => setSearch(e.target.value)}
                className="flex-1 px-4 py-2.5 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#1a3c5e] bg-white shadow-sm" />
              {lateOnly && (
                <button onClick={() => setLateOnly(false)}
                  className="px-3 py-2 text-xs font-bold text-red-700 bg-red-50 border border-red-200 rounded-xl hover:bg-red-100 transition-colors whitespace-nowrap">
                  ⏰ Needs follow-up only ✕
                </button>
              )}
            </div>

            <div className="bg-white rounded-2xl border border-amber-100 shadow-sm overflow-hidden">
              <div className="px-5 py-3 border-b border-gray-100 flex items-center justify-between">
                <span className="text-sm font-semibold text-gray-700">{displayed.length} record{displayed.length !== 1 ? 's' : ''}</span>
                {tab === 'open' && <span className="text-xs text-gray-400">Click "Close" on any row to resolve a grievance</span>}
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead>
                    <tr className="bg-gray-50/80 border-b border-gray-100 text-left">
                      {['Ref','Date','Project','Community','Nature','Risk','Forms','Status','Actions'].map(h => (
                        <th key={h} className="px-4 py-3 text-xs font-bold text-gray-400 uppercase tracking-wider whitespace-nowrap">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {loading && <tr><td colSpan={9} className="px-4 py-10 text-center text-gray-400 text-sm">Loading...</td></tr>}
                    {!loading && displayed.length === 0 && <tr><td colSpan={9} className="px-4 py-10 text-center text-gray-400 text-sm">No grievances found.</td></tr>}
                    {displayed.map(g => (
                      <tr key={g.id} className="hover:bg-amber-50/20 transition-colors group">
                        <td className="px-4 py-3 font-mono text-xs font-bold text-[#1a3c5e] whitespace-nowrap">{g.reference_no}</td>
                        <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">{g.date_of_receipt || '—'}</td>
                        <td className="px-4 py-3 text-xs font-medium text-gray-700 whitespace-nowrap">{g.project_name || '—'}</td>
                        <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">{g.community_name || '—'}</td>
                        <td className="px-4 py-3 text-xs text-gray-500 max-w-[160px] truncate">{g.nature_of_grievance?.replace(/_/g,' ') || '—'}</td>
                        <td className="px-4 py-3 whitespace-nowrap"><Badge type="risk" value={g.risk_significance} /></td>
                        {/* Which signed forms are on file. A closed grievance
                            without its closing form is the gap a lender finds. */}
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span title={g.has_grievance_form ? 'Grievance form on file' : 'Grievance form missing'}
                            className={`text-xs font-bold ${g.has_grievance_form ? 'text-green-600' : 'text-gray-300'}`}>
                            {g.has_grievance_form ? '📄' : '○'}
                          </span>
                          <span title={g.has_closing_form ? 'Closing form on file'
                            : g.status === 'closed' ? 'Closed without a closing form' : 'Closing form not uploaded yet'}
                            className={`ml-1.5 text-xs font-bold ${
                              g.has_closing_form ? 'text-green-600'
                                : g.status === 'closed' ? 'text-red-500' : 'text-gray-300'}`}>
                            {g.has_closing_form ? '📄' : g.status === 'closed' ? '⚠' : '○'}
                          </span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <Badge type="status" value={g.status} />
                          {needsFollowUp(g) && (
                            <span title={isStale(g)
                              ? `No activity for ${daysSinceActivity(g)} days`
                              : 'Flagged as requiring follow-up'}
                              className="ml-1.5 inline-flex px-2 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-700">
                              ⏰ {isStale(g) ? `${daysSinceActivity(g)} d` : 'flagged'}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex gap-1.5">
                            <button onClick={() => setSelected(g)}
                              className="px-2 py-1 text-xs bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors">
                              View
                            </button>
                            {canClose && (
                              <button
                                onClick={() => initiateClose(g)}
                                disabled={closingId === g.id}
                                className={`px-2 py-1 text-xs font-semibold rounded-lg transition-colors disabled:opacity-50 ${
                                  g.status === 'open'
                                    ? 'bg-green-100 text-green-700 hover:bg-green-200'
                                    : 'bg-blue-100 text-blue-700 hover:bg-blue-200'
                                }`}>
                                {closingId === g.id ? '...' : g.status === 'open' ? 'Close' : 'Reopen'}
                              </button>
                            )}
                            {isAdmin && (
                              <button onClick={() => handleDelete(g.id)}
                                className="px-2 py-1 text-xs bg-red-50 text-red-600 rounded-lg hover:bg-red-100 transition-colors">
                                Del
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ── PDF REPORT ── */}
      {reportOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={() => setReportOpen(false)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg" onClick={e => e.stopPropagation()}>
            <div className="px-6 pt-5 pb-4 border-b border-gray-100">
              <p className="text-base font-black text-[#1a3c5e]">Grievance report</p>
              <p className="text-xs text-gray-400 mt-0.5">
                The dashboard figures plus the full open and closed lists — as a PDF to send out,
                or as an Excel workbook to filter and pivot.
              </p>
            </div>
            <div className="px-6 py-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-1.5">Project</label>
                <select value={report.project_id}
                  onChange={e => setReport(r => ({ ...r, project_id: e.target.value, sub_section_ids: [] }))}
                  className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white">
                  <option value="">All projects</option>
                  {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-1.5">Sub-sections</label>
                <MultiSelectDropdown label="Sub-sections" groups={reportSubGroups} width="w-full"
                  selected={report.sub_section_ids}
                  onChange={v => setReport(r => ({ ...r, sub_section_ids: v.map(String) }))}
                  emptyText="No sub-sections for this project." />
                <p className="text-[11px] text-gray-400 mt-1">Leave empty for the whole project.</p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-1.5">Received from</label>
                  <input type="date" value={report.from} onChange={e => setReport(r => ({ ...r, from: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-1.5">to</label>
                  <input type="date" value={report.to} onChange={e => setReport(r => ({ ...r, to: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg" />
                </div>
              </div>
              {reportError && <p className="text-xs text-red-600">{reportError}</p>}
            </div>
            <div className="px-6 pb-5 flex gap-3 justify-end">
              <button onClick={() => setReportOpen(false)}
                className="px-4 py-2 text-sm font-semibold text-gray-600 border border-gray-200 rounded-xl hover:bg-gray-50">Cancel</button>
              <button onClick={() => makeReport('excel')} disabled={!!reportBusy}
                className="px-4 py-2 text-sm font-bold text-[#15803d] bg-green-50 border border-green-200 rounded-xl hover:bg-green-100 disabled:opacity-50">
                {reportBusy === 'excel' ? 'Building…' : 'Download Excel'}
              </button>
              <button onClick={() => makeReport('pdf')} disabled={!!reportBusy}
                className="px-4 py-2 text-sm font-bold bg-[#1a3c5e] text-white rounded-xl hover:bg-[#122d47] disabled:opacity-50">
                {reportBusy === 'pdf' ? 'Building…' : 'Download PDF'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── RECORD ACTIVITY MODAL ── */}
      {activityModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={() => setActivityModal(false)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="px-6 pt-5 pb-4 border-b border-gray-100">
              <p className="text-base font-black text-[#1a3c5e]">Record an ESG Activity</p>
              <p className="text-xs text-gray-400 mt-0.5">Something done for the community (meeting, training, donation, consultation...)</p>
            </div>
            <div className="px-6 py-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-1.5">Date <span className="text-red-500">*</span></label>
                  <input type="date" value={actForm.activity_date}
                    onChange={e => { setActForm(f => ({...f, activity_date: e.target.value})); setActError(''); }}
                    className="w-full px-3 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#1a3c5e]" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-1.5">Community</label>
                  <input type="text" value={actForm.community_name} placeholder="e.g. Kpone village"
                    onChange={e => setActForm(f => ({...f, community_name: e.target.value}))}
                    className="w-full px-3 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#1a3c5e]" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-1.5">Project</label>
                  <select value={actForm.project_id}
                    onChange={e => setActForm(f => ({...f, project_id: e.target.value, sub_section_id: ''}))}
                    className="w-full px-3 py-2 text-sm border border-gray-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#1a3c5e]">
                    <option value="">— None —</option>
                    {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-1.5">Sub Section</label>
                  <select value={actForm.sub_section_id}
                    onChange={e => setActForm(f => ({...f, sub_section_id: e.target.value}))}
                    className="w-full px-3 py-2 text-sm border border-gray-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#1a3c5e]">
                    <option value="">— None —</option>
                    {projects.flatMap(p => (p.grv_sub_sections || []).map(s => ({ ...s, projectId: p.id })))
                      .filter(s => !actForm.project_id || s.projectId === parseInt(actForm.project_id))
                      .map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-1.5">Activity <span className="text-red-500">*</span></label>
                <input type="text" value={actForm.title} placeholder="e.g. School supplies donation"
                  onChange={e => { setActForm(f => ({...f, title: e.target.value})); setActError(''); }}
                  className="w-full px-3 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#1a3c5e]" />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-1.5">Description</label>
                <textarea rows={3} value={actForm.description} placeholder="What was done, for whom, and the outcome..."
                  onChange={e => setActForm(f => ({...f, description: e.target.value}))}
                  className="w-full px-3 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#1a3c5e] resize-y" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-1.5">Participants</label>
                  <input type="number" min="0" value={actForm.participants} placeholder="e.g. 45"
                    onChange={e => setActForm(f => ({...f, participants: e.target.value}))}
                    className="w-full px-3 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#1a3c5e]" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-1.5">Conducted By</label>
                  <input type="text" value={actForm.conducted_by} placeholder="e.g. Site E&S team"
                    onChange={e => setActForm(f => ({...f, conducted_by: e.target.value}))}
                    className="w-full px-3 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#1a3c5e]" />
                </div>
              </div>
              {actError && <p className="text-xs text-red-600">{actError}</p>}
            </div>
            <div className="px-6 pb-5 flex gap-3 justify-end">
              <button onClick={() => setActivityModal(false)}
                className="px-4 py-2 text-sm font-semibold text-gray-600 border border-gray-200 rounded-xl hover:bg-gray-50">
                Cancel
              </button>
              <button onClick={saveActivity} disabled={actSaving}
                className="px-4 py-2 text-sm font-bold bg-[#1a3c5e] text-white rounded-xl hover:bg-[#122d47] transition-colors disabled:opacity-50">
                {actSaving ? 'Saving...' : 'Save Activity'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── CLOSE MODAL ── */}
      {closeModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={() => setCloseModal(null)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md" onClick={e => e.stopPropagation()}>
            <div className="px-6 pt-5 pb-4 border-b border-gray-100">
              <p className="text-base font-black text-[#1a3c5e]">Close Grievance</p>
              <p className="text-xs text-gray-400 mt-0.5 font-mono">{closeModal.reference_no}</p>
            </div>
            <div className="px-6 py-5 space-y-4">
              {closeModal.proposed_resolution && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-3">
                  <p className="text-xs font-bold text-amber-700 uppercase tracking-wider mb-1">Proposed Resolution</p>
                  <p className="text-sm text-gray-700 leading-relaxed">{closeModal.proposed_resolution}</p>
                </div>
              )}
              <div>
                <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-2">
                  Resolving Solution <span className="text-red-500">*</span>
                </label>
                <textarea
                  rows={6}
                  value={closeSolution}
                  onChange={e => { setCloseSolution(e.target.value); setCloseError(''); }}
                  placeholder="Describe in full the actions taken to resolve this grievance, the outcome reached, and any agreements made with the complainant..."
                  className="w-full px-3 py-2.5 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#1a3c5e] resize-y"
                />
                <p className="text-xs text-gray-400 mt-1">The proposed resolution is pre-filled — expand it into the full final solution.</p>
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-2">
                  Signed closing form <span className="text-red-500">*</span>
                </label>
                <GrievanceForms grievance={closeModal} canAttach={!isAuditor} canRemove={canClose} only="closing_form" compact
                  onChange={() => { setCloseHasForm(true); setCloseError(''); loadAll(); }} />
                <p className="text-xs text-gray-400 mt-1">
                  A grievance cannot be closed without it — it is the evidence a lender asks for.
                </p>
              </div>
              {closeError && <p className="text-xs text-red-600">{closeError}</p>}
            </div>
            <div className="px-6 pb-5 flex gap-3 justify-end">
              <button onClick={() => setCloseModal(null)}
                className="px-4 py-2 text-sm font-semibold text-gray-600 border border-gray-200 rounded-xl hover:bg-gray-50">
                Cancel
              </button>
              <button onClick={submitCloseModal}
                className="px-4 py-2 text-sm font-bold bg-green-600 text-white rounded-xl hover:bg-green-700 transition-colors">
                ✓ Confirm Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── DETAIL PANEL ── */}
      {selected && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-end sm:items-center justify-center p-4" onClick={() => setSelected(null)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="sticky top-0 bg-white px-5 pt-4 pb-3 border-b border-gray-100 flex items-center justify-between">
              <div>
                <p className="font-mono text-sm font-bold text-[#1a3c5e]">{selected.reference_no}</p>
                <p className="text-xs text-gray-400">{selected.project_name}{selected.sub_section_name ? ` — ${selected.sub_section_name}` : ''}</p>
              </div>
              <div className="flex items-center gap-2">
                {canClose && (
                  <button onClick={() => initiateClose(selected)} disabled={closingId === selected.id}
                    className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors ${
                      selected.status === 'open'
                        ? 'bg-green-600 text-white hover:bg-green-700'
                        : 'bg-blue-600 text-white hover:bg-blue-700'
                    }`}>
                    {closingId === selected.id ? '...' : selected.status === 'open' ? '✓ Mark Closed' : '↩ Reopen'}
                  </button>
                )}
                <button onClick={() => setSelected(null)} className="text-gray-400 hover:text-gray-600 p-1">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>
            <div className="px-5 py-4 space-y-2.5">
              {[
                ['Status',           <Badge type="status" value={selected.status} />],
                ['Follow-up', needsFollowUp(selected)
                  ? <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-700">
                      ⏰ Needed — {isStale(selected)
                        ? `no activity for ${daysSinceActivity(selected)} days`
                        : 'flagged as requiring follow-up'}
                    </span>
                  : null],
                ['Risk',             <Badge type="risk"   value={selected.risk_significance} />],
                ['Date of Receipt',  selected.date_of_receipt],
                ['Community',        selected.community_name],
                ['Complainant',      selected.complaint_relationship?.replace(/_/g,' ')],
                ['Nature Type',      selected.nature_type],
                ['Nature of Grievance', selected.nature_of_grievance?.replace(/_/g,' ')],
                ['Issue Description',selected.issue_description],
                ['Proposed Resolution', selected.proposed_resolution],
                ['Priority',         selected.priority_level],
                ['Escalation',       escalationLevels.find(l => l.value === selected.escalation_level)?.label],
                ['Deadline',         selected.deadline],
                ['Follow-up Required', selected.follow_up_required ? 'Yes' : 'No'],
                ['Next Follow-up',   selected.next_follow_up_date],
                ['PDCA',             selected.pdca?.toUpperCase()],
                ['Lesson Learned',   selected.lesson_learned],
                ['Resolving Solution', selected.resolving_solution],
                ['Closed At',        selected.closed_at ? new Date(selected.closed_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : null],
                ['Submitted by',     selected.submitted_by],
              ].filter(([,v]) => v && v !== '—').map(([label, value]) => (
                <div key={label} className="grid grid-cols-5 gap-2 py-1.5 border-b border-gray-50 last:border-0">
                  <span className="col-span-2 text-xs font-semibold text-gray-400 uppercase tracking-wide pt-0.5">{label}</span>
                  <span className="col-span-3 text-sm text-gray-800 whitespace-pre-wrap break-words">{value}</span>
                </div>
              ))}

              <div className="pt-4">
                <p className="text-xs font-bold text-gray-400 uppercase tracking-wide mb-2">Forms</p>
                <GrievanceForms grievance={selected} canAttach={!isAuditor} canRemove={canClose} onChange={loadAll} />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
