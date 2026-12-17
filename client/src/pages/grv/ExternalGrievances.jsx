import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend,
} from 'recharts';
import api from '../../api';
import { csvRow } from '../../lib/csv';
import MultiSelectDropdown from '../../components/MultiSelectDropdown';


// L3 and above: out of the project team's hands. The labels themselves come
// from /grievances/config so the filter offers exactly what the API accepts.
const ESCALATED_LEVELS = ['level_3_senior_management', 'level_4_external_mediator', 'level_5_federal_ministry_works'];

const STATUS_META = {
  // Navy, comme la tuile et la pastille d'onglet : un dossier ouvert est du
  // travail en cours, pas une alerte. Le bleu en faisait une troisieme couleur
  // pour la meme chose sur un seul ecran.
  open:   { bg: 'bg-[#faf3e0]', text: 'text-[#152238]', ring: 'ring-[#ebdcc0]', dot: 'bg-[#152238]', label: 'Open'   },
  closed: { bg: 'bg-[#faf3e0]', text: 'text-[#1E1C10]', ring: 'ring-[#ebdcc0]', dot: 'bg-[#8c826e]', label: 'Closed' },
};
const RISK_META = {
  high:   { bg: 'bg-[#fee2e2]', text: 'text-[#dc2626]', ring: 'ring-[#fecaca]', dot: 'bg-[#ef4444]', label: 'High'   },
  medium: { bg: 'bg-[#fffbeb]', text: 'text-[#d97706]', ring: 'ring-[#fde68a]', dot: 'bg-[#f59e0b]', label: 'Medium' },
  low:    { bg: 'bg-[#ecfdf5]', text: 'text-[#10b981]', ring: 'ring-[#a7f3d0]', dot: 'bg-[#10b981]', label: 'Low'    },
};

function Badge({ type, value }) {
  const meta = type === 'risk' ? RISK_META[value] : STATUS_META[value];
  if (!meta) return <span className="text-[11.5px] capitalize text-[#8c826e]">{value || '—'}</span>;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-medium ring-1 ring-inset ${meta.bg} ${meta.text} ${meta.ring}`}>
      <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${meta.dot}`} />
      {meta.label}
    </span>
  );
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
          <div key={kind.type} className={`rounded-lg border ${mine.length ? 'border-[#ebdcc0] bg-white' : 'border-dashed border-[#d9ccb2] bg-[#efe8d5]'} px-4 py-3`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-[#1E1C10]">
                  {kind.label}
                  {mine.length > 0
                    ? <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-[#ecfdf5] px-2 py-0.5 text-[10.5px] font-medium text-[#10b981] ring-1 ring-inset ring-[#a7f3d0]"><span className="h-1.5 w-1.5 rounded-full bg-[#10b981] shrink-0" />uploaded</span>
                    : <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-[#fffbeb] px-2 py-0.5 text-[10.5px] font-medium text-[#d97706] ring-1 ring-inset ring-[#fde68a]"><span className="h-1.5 w-1.5 rounded-full bg-[#f59e0b] shrink-0" />missing</span>}
                </p>
                {!compact && <p className="text-[11px] text-[#8c826e] mt-1">{kind.hint}</p>}
              </div>
              {canAttach && (
                <label className="px-3 py-1.5 text-[12px] font-semibold text-white bg-[#152238] rounded-lg shadow-sm transition-colors hover:bg-[#1d2e49] cursor-pointer whitespace-nowrap">
                  {busy === kind.type ? 'Uploading…' : mine.length ? 'Add another' : 'Upload'}
                  <input type="file" accept={ACCEPT} className="hidden" disabled={!!busy}
                    onChange={e => { upload(kind.type, e.target.files?.[0]); e.target.value = ''; }} />
                </label>
              )}
            </div>

            {files === null && <p className="text-[12px] text-[#8c826e] mt-2">Loading…</p>}
            {mine.map(f => (
              <div key={f.id} className="mt-2 flex flex-wrap items-center gap-2 text-[12px]">
                <button onClick={() => open(f)} className="font-semibold text-[#152238] hover:underline truncate max-w-[280px] transition-colors">
                  📄 {f.filename}
                </button>
                <span className="text-[#8c826e] tabular-nums">
                  {f.uploaded_by} · {new Date(f.uploaded_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                </span>
                {canRemove && (
                  <button onClick={() => remove(f)} className="ml-auto text-[#dc2626] hover:text-[#912018] font-semibold transition-colors">Remove</button>
                )}
              </div>
            ))}
          </div>
        );
      })}
      {error && <p className="text-[12px] text-[#dc2626]">{error}</p>}
    </div>
  );
}

// ── Design tokens ───────────────────────────────────────────────────────────
// White cards on a near-white page, outlined in cool grey, with navy kept as
// ink and primary. The same values as components/ui.jsx, so the dashboard,
// the tables below it and the rest of the app cannot drift apart.
const C = {
  page:   '#faf3e0',
  sand:   '#faf3e0',
  navy:   '#152238',
  navyLt: '#1d2e49',
  line:   '#ebdcc0',
  line2:  '#e5dcbf',
  ctrl:   '#d9ccb2',
  muted:  '#74777C',
  ink:    '#1E1C10',
  faint:  '#8c826e',
};

// A small glyph per grievance category, so the breakdown reads at a glance
// rather than as fifteen identical bars. Paths are 24x24 stroke outlines.
const ICON = {
  briefcase:  'M21 13.255A23.931 23.931 0 0112 15c-3.183 0-6.22-.62-9-1.745M16 6V4a2 2 0 00-2-2h-4a2 2 0 00-2 2v2m4 6h.01M5 20h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z',
  beaker:     'M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z',
  cash:       'M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
  home:       'M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6',
  shield:     'M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z',
  book:       'M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253',
  bolt:       'M13 10V3L4 14h7v7l9-11h-7z',
  cube:       'M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7',
  bank:       'M8 14v3m4-3v3m4-3v3M3 21h18M3 10h18M3 7l9-4 9 4M4 10h16v11H4V10z',
  lock:       'M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z',
  heart:      'M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z',
  office:     'M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4',
  check:      'M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z',
  speaker:    'M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z',
  info:       'M12 16v-4m0-4h.01',
  // The dashboard tiles below reach for these four as well; they are the same
  // paths as components/ui.jsx, which this file keeps its own copy of.
  clock:      'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z',
  users:      'M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z',
  doc:        'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z',
  chart:      'M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z',
};

// Category → colour + glyph. Falls back to a neutral pair for anything new,
// so an added category never renders blank.
const NATURE_STYLE = {
  'Employment-related requests':             { color: '#8B4513', icon: ICON.briefcase },
  'Pollution (air, water, soil)':            { color: '#1E1E1E', icon: ICON.beaker },
  'Compensation concerns':                   { color: '#2563EB', icon: ICON.cash },
  'Loss or damage to assets/properties':     { color: '#D97706', icon: ICON.home },
  'Community health and safety':             { color: '#DC2626', icon: ICON.shield },
  'Impact on livelihood':                    { color: '#EC4899', icon: ICON.book },
  'Impacts on infrastructure or utilities':  { color: '#64748B', icon: ICON.bolt },
  'Land acquisition and associated concerns':{ color: '#8B5CF6', icon: ICON.cube },
  'Damage to cultural heritage':             { color: '#A0522D', icon: ICON.bank },
  'Security issues':                         { color: '#1E3A5F', icon: ICON.lock },
  'Occupational health':                     { color: '#1f2937', icon: ICON.heart },
  'Governance, structure and management':    { color: '#854d0e', icon: ICON.office },
  'Compliance, ethics and transparency':     { color: '#818cf8', icon: ICON.check },
  'Noise and vibration':                     { color: '#9a3412', icon: ICON.speaker },
  'Other':                                   { color: '#3b82f6', icon: ICON.info },
};
const natureStyle = name => NATURE_STYLE[name] || { color: C.muted, icon: ICON.info };

function Glyph({ d, className = '', style, stroke = 1.75 }) {
  return (
    <svg className={className} style={style} fill="none" stroke="currentColor" strokeWidth={stroke} viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" d={d} />
    </svg>
  );
}

function KPICard({ label, value, sub, accent, valueColor, tintBg, tintBorder, iconPath, hint }) {
  return (
    <div className="px-4 py-3.5 flex flex-col justify-between relative overflow-hidden">
      <div className="h-1 absolute top-0 inset-x-0 hidden" style={{ background: accent }} />
      <div className="flex items-center justify-between mb-2.5" style={{ color: C.faint }}>
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[11px] font-medium uppercase tracking-[0.08em] truncate">{label}</span>
          {hint && (
            <span title={hint} className="shrink-0 cursor-help">
              <svg className="w-3.5 h-3.5 text-[#8c826e]" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <circle cx="12" cy="12" r="10" /><line x1="12" x2="12" y1="16" y2="12" /><line x1="12" x2="12.01" y1="8" y2="8" />
              </svg>
            </span>
          )}
        </div>
        {iconPath && (
          <div className="w-8 h-8 rounded-lg border flex items-center justify-center shrink-0"
            style={{ background: tintBg, borderColor: tintBorder }}>
            <Glyph d={iconPath} className="w-4 h-4" />
          </div>
        )}
      </div>
      <div className="my-1">
        <span className="text-[26px] font-semibold tracking-[-0.02em] leading-none tabular-nums" style={{ color: valueColor }}>
          {value ?? '—'}
        </span>
      </div>
      {sub && (
        <div className="flex items-center gap-1.5 text-[12px] mt-2 tabular-nums" style={{ color: C.muted }}>
          <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: accent }} />
          <span className="truncate">{sub}</span>
        </div>
      )}
    </div>
  );
}

// The breakdown, drawn directly rather than through a chart library: the label
// column needs an icon and the full category name, which a recharts axis tick
// cannot carry without clipping.
function NatureBreakdown({ data }) {
  if (!data.length) return <div className="text-center py-12 text-[13px] text-[#8c826e]">No data</div>;
  const max = Math.max(...data.map(d => d.value));
  // Round the axis up to something readable: 15, 30, 45, 60 ...
  const step = max <= 20 ? 5 : max <= 60 ? 15 : 25;
  const top = Math.ceil(max / step) * step;
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step);

  return (
    <div className="flex flex-col gap-2 max-w-4xl mx-auto">
      {data.map(({ name, value }) => {
        const { color, icon } = natureStyle(name);
        return (
          <div key={name} className="flex items-center gap-3">
            <div className="w-40 sm:w-48 text-right flex items-center justify-end gap-1.5 shrink-0">
              <Glyph d={icon} className="w-3.5 h-3.5 shrink-0" style={{ color }} />
              <span className="text-[11px] truncate" style={{ color: C.muted }} title={name}>{name}</span>
            </div>
            <div className="flex-1 h-4 relative rounded-[3px] bg-[#e5dcbf]" title={`${value} grievance${value !== 1 ? 's' : ''}`}>
              <div className="h-full rounded-[3px]" style={{ width: `${(value / top) * 100}%`, background: color }} />
            </div>
            <span className="w-8 text-[11px] font-semibold tabular-nums shrink-0" style={{ color: C.ink }}>{value}</span>
          </div>
        );
      })}
      <div className="flex items-center gap-3 pt-2">
        <span className="w-40 sm:w-48 shrink-0" />
        <div className="flex-1 border-t relative flex justify-between text-[10px] pt-1.5 tabular-nums"
          style={{ borderColor: '#ebdcc0', color: C.faint }}>
          {ticks.map(t => <span key={t}>{t}</span>)}
        </div>
        <span className="w-8 shrink-0" />
      </div>
    </div>
  );
}

export default function ExternalGrievances({
  user,
  embedded = false,
  // Set by GlobalDashboard when this is rendered inside the ESG dashboard, so
  // the tracker filters on the same selection as every tab above it instead of
  // keeping a second, independent one. Primitives because the host re-reads
  // the frame every 500ms.
  scopeActive = false,
  scopeReaches = false,
  scopeProject = null,
  scopeSections = '',
} = {}) {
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
  // Whether the dashboard's scope is currently written into `filters`, so it
  // can be withdrawn without clobbering a filter the user set by hand.
  const scopeWasApplied = useRef(false);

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
        // Same scope as the list, so the Monthly Trend chart and the cards
        // above it are drawn from one population.
        api.get(`/grievances/stats/summary?${actParams}`),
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

  // Follow the dashboard's filter. setFilters only when the resolved ids
  // actually differ: `projects` is replaced on every load, so without the
  // guard this effect would re-enter loadAll twice a second forever.
  useEffect(() => {
    // Withdraw what the dashboard put here when it stops driving, or the
    // tracker stays filtered for ever while the page above shows everything —
    // and a leftover '-1' leaves an empty list with both pickers reading "All".
    if (!scopeActive) {
      if (!scopeWasApplied.current) return;
      scopeWasApplied.current = false;
      setFilters(f => (
        f.project_id === '' && f.sub_section_ids.length === 0
          ? f
          : { ...f, project_id: '', sub_section_ids: [] }
      ));
      return;
    }
    // Names can only be resolved once /grv-projects has landed. Writing a
    // filter before then would send one request and immediately replace it.
    if (!projects.length) return;

    const proj = scopeProject ? projects.find(p => p.name === scopeProject) : null;
    const want = scopeSections ? scopeSections.split('|').filter(Boolean) : [];
    const ids = proj
      ? (proj.grv_sub_sections || []).filter(x => want.includes(x.name)).map(x => String(x.id))
      : [];
    // Show nothing rather than everything whenever the selection cannot be
    // resolved to actual sub-sections — including the case where it names a
    // section the register does not have, which otherwise widened to the whole
    // project. -1 is a real integer the API matches zero rows on, so the list,
    // the stats and the activity log stay consistent with each other.
    const nextIds = (scopeReaches && ids.length) ? ids : ['-1'];
    const nextProject = proj ? String(proj.id) : '';
    scopeWasApplied.current = true;
    setFilters(f => (
      f.project_id === nextProject && f.sub_section_ids.join(',') === nextIds.join(',')
        ? f
        : { ...f, project_id: nextProject, sub_section_ids: nextIds }
    ));
  }, [scopeActive, scopeReaches, scopeProject, scopeSections, projects]);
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
    // Say what happens to it, because from now on something does: the row is
    // copied into the deleted-grievance archive before it goes, and the attached
    // files are left in storage rather than removed with it.
    if (!window.confirm('Delete this grievance?\n\nA copy is kept in the deleted-grievance archive, with its attachments.')) return;
    try {
      await api.delete(`/grievances/${id}`);
    } catch (e) {
      // This used to be .catch(() => {}). The server now REFUSES the delete when
      // it cannot archive the grievance first, and a refusal that reaches nobody
      // is indistinguishable from a delete that silently did not happen -- the
      // person would have gone on believing the record was gone, or that the
      // button was broken.
      window.alert(e.response?.data?.error || 'Could not delete that grievance.');
      loadAll();
      return;
    }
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

  // Declarees ici, au-dessus de exportCSV qui les lit. L export ne tournait
  // qu au clic, donc l ordre ne genait rien -- mais la regle qui interdit de
  // lire une variable avant sa declaration ne peut pas faire la difference
  // entre une lecture differee et une lecture pendant le rendu, et c est une
  // lecture pendant le rendu qui vient de faire tomber tout l onglet
  // Environment du tableau de bord.
  const displayedBase = tab === 'open' ? grievances.filter(g => g.status === 'open')
    : tab === 'closed' ? grievances.filter(g => g.status === 'closed')
    : grievances;
  const displayed = lateOnly ? displayedBase.filter(needsFollowUp) : displayedBase;

  function exportCSV() {
    const cols = ['section_ref','reference_no','date_of_receipt','project_name','sub_section_name','community_name','nature_type','nature_of_grievance','issue_description','risk_significance','priority_level','status','escalation_level','deadline','submitted_by'];
    const rows = [csvRow(cols), ...displayed.map(g => csvRow(cols.map(c => g[c] ?? '')))];
    const blob = new Blob([rows.join('\n')], { type: 'text/csv' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = `grievances-${new Date().toISOString().split('T')[0]}.csv`; a.click();
  }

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
  const CLOSURE_TARGET = 80;
  const closureRate = grievances.length > 0 ? Math.round((totalClosed / grievances.length) * 100) : 0;
  const today = new Date().toISOString().split('T')[0];
  const overdue   = grievances.filter(g => g.status === 'open' && g.deadline && g.deadline < today).length;
  // L3 and above, including the Federal Ministry of Works rung.
  const escalatedRows = grievances.filter(g => ESCALATED_LEVELS.includes(g.escalation_level))
    .sort((a, b) => Number(!!b.deadline && b.deadline < today) - Number(!!a.deadline && a.deadline < today));
  const escalated = escalatedRows.length;
  const followUps = grievances.filter(needsFollowUp);
  const flaggedButClosed = grievances.filter(g => g.status === 'closed' && g.follow_up_required).length;

  const TABS = [
    { key: 'dashboard',  label: 'Dashboard' },
    { key: 'all',        label: `All (${grievances.length})` },
    // Same reading as the Open tile above: work in progress is not a failure,
    // so the tab carries the neutral navy while Closed keeps the green.
    { key: 'open',       label: `Open (${totalOpen})`,   dot: C.navy },
    { key: 'closed',     label: `Closed (${totalClosed})`, dot: '#10b981' },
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
  // Hidden when the dashboard above is driving the scope, so the page cannot
  // show two project pickers that disagree.
  const showScopeFilters = (!isAuditor || auditorHasChoice) && !scopeActive;

  // `embedded` drops the full-screen shell so the whole dashboard -- the same
  // header, the same KPI cards, the same Dashboard / All / Open / Closed tabs
  // -- can be dropped inside another page. Reused rather than copied, so the
  // two can never drift apart.
  const Shell = embedded
    ? ({ children }) => <div>{children}</div>
    : ({ children }) => (
      <div className="min-h-screen" style={{ background: C.page }}>
        <div className="px-4 sm:px-6 lg:px-8 py-6">{children}</div>
      </div>
    );

  return (
    <Shell>
      <div>

        {/* ── HEADER ── */}
        <div className="bg-white rounded-xl border border-[#ebdcc0] shadow-[0_1px_2px_rgba(16,24,40,0.04),0_1px_3px_rgba(16,24,40,0.06)] px-6 py-5 mb-5">
          <div className="flex flex-wrap items-center gap-4">
            {/* Logo + title */}
            <div className="flex items-center gap-3 mr-4">
              {/* The real mark, not the hand-drawn approximation that stood in
                  for it: client/public/hitech-logo.png */}
              <img src="/hitech-logo.png" alt="Hitech" width="56" height="56"
                className="flex-shrink-0 rounded-lg object-contain" />
              <div>
                <h1 className="text-[22px] font-semibold leading-tight tracking-[-0.02em] text-[#1E1C10]">Grievance Tracker</h1>
                <p className="text-[13px] text-[#74777C] mt-1">{isAuditor ? `Audit view — ${auditScopeName || 'loading…'}` : 'All Projects — 2025 & 2026'}</p>
              </div>
            </div>

            {/* Filters */}
            <div className="flex flex-wrap gap-2 flex-1">
              {showScopeFilters && (
                <select value={filters.project_id} onChange={e => setFilters(f=>({...f, project_id: e.target.value, sub_section_ids: []}))}
                  className="min-w-[140px] rounded-lg border border-[#d9ccb2] bg-white px-3 py-2 text-[13px] font-medium text-[#1E1C10] shadow-sm focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10">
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
              {scopeActive && (
                <span className="inline-flex items-center px-3 py-2 text-[13px] font-semibold text-[#1d4ed8] bg-[#eff6ff] border border-[#bfdbfe] rounded-lg">
                  {scopeReaches
                    ? `${scopeProject || 'Dashboard filter'}${scopeSections ? ' · ' + scopeSections.split('|').join(', ') : ''}`
                    : 'No grievance section in this selection'}
                </span>
              )}
              {isAuditor && auditScopeName && (
                <span className="inline-flex items-center px-3 py-2 text-[13px] font-semibold text-[#d97706] bg-[#fffbeb] border border-[#fde68a] rounded-lg">
                  🔒 {auditScopeName}
                </span>
              )}
              <select value={filters.escalation_level} onChange={e => setFilters(f=>({...f, escalation_level: e.target.value}))}
                className="min-w-[160px] rounded-lg border border-[#d9ccb2] bg-white px-3 py-2 text-[13px] font-medium text-[#1E1C10] shadow-sm focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10">
                <option value="">Escalation — All</option>
                {escalationLevels.map(l => <option key={l.value} value={l.value}>{l.label}</option>)}
              </select>
              <select value={filters.nature_of_grievance} onChange={e => setFilters(f=>({...f, nature_of_grievance: e.target.value}))}
                className="min-w-[160px] rounded-lg border border-[#d9ccb2] bg-white px-3 py-2 text-[13px] font-medium text-[#1E1C10] shadow-sm focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10">
                <option value="">Nature — All</option>
                {natureOptions.map(n => <option key={n} value={n}>{n.replace(/_/g,' ')}</option>)}
              </select>
              <input type="date" value={filters.from} onChange={e => setFilters(f=>({...f, from: e.target.value}))}
                className="rounded-lg border border-[#d9ccb2] bg-white px-3 py-2 text-[13px] text-[#1E1C10] shadow-sm tabular-nums focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10" />
              <input type="date" value={filters.to} onChange={e => setFilters(f=>({...f, to: e.target.value}))}
                className="rounded-lg border border-[#d9ccb2] bg-white px-3 py-2 text-[13px] text-[#1E1C10] shadow-sm tabular-nums focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10" />
              {hasActiveFilters && !scopeActive && (
                <button onClick={() => setFilters({project_id:'',sub_section_ids:[],escalation_level:'',from:'',to:'',risk_significance:'',nature_of_grievance:''})}
                  className="px-3.5 py-2 text-[13px] font-semibold text-[#dc2626] bg-white border border-[#fecaca] rounded-lg shadow-sm transition-colors hover:bg-[#fee2e2]">
                  Clear Filters
                </button>
              )}
            </div>

            {/* Actions */}
            <div className="flex gap-2">
              <button onClick={exportCSV} className="px-3.5 py-2 text-[13px] font-semibold text-[#1E1C10] bg-white border border-[#d9ccb2] rounded-lg shadow-sm transition-colors hover:bg-[#faf3e0]">
                Export CSV
              </button>
              <button onClick={openReport}
                className="px-3.5 py-2 text-[13px] font-semibold text-white bg-[#152238] rounded-lg shadow-sm transition-colors hover:bg-[#1d2e49]">
                Report — PDF / Excel
              </button>
              {!isAuditor && (
                <button onClick={() => navigate('/grv/submit')} className="px-3.5 py-2 text-[13px] font-semibold bg-[#152238] text-white rounded-lg shadow-sm transition-colors hover:bg-[#1d2e49]">
                  + New
                </button>
              )}
            </div>
          </div>
        </div>

        {/* ── FOLLOW-UP ALERT — the same count as the KPI card ── */}
        {/* It therefore carries that card's colour and that card's glyph.
            It was red with a heart while the card beside it was
            amber with a speaker: one number, two verdicts. Follow-up is a
            warning; the red on this page belongs to the grievances that are
            actually past their deadline. */}
        {followUps.length > 0 && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3.5"
            style={{ background: '#fffbeb', borderColor: '#fde68a' }}>
            <div className="flex items-center gap-2.5 text-[13px]" style={{ color: '#d97706' }}>
              <Glyph d={ICON.speaker} className="w-[18px] h-[18px] shrink-0" style={{ color: '#f59e0b' }} stroke={2} />
              <span>
                <strong className="font-semibold">
                  {followUps.length} open grievance{followUps.length !== 1 ? 's need' : ' needs'} follow-up
                </strong> — flagged for action, or no activity for {FOLLOW_UP_DAYS}+ days.
              </span>
            </div>
            <button
              onClick={() => { setTab('open'); setLateOnly(true); }}
              className="px-3.5 py-2 rounded-lg bg-[#d97706] text-white font-semibold text-[13px] shadow-sm hover:bg-[#b45309] transition-colors shrink-0">
              View them
            </button>
          </div>
        )}

        {/* ── TABS + RISK PILLS ── */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="inline-flex items-center border p-1 rounded-lg flex-wrap gap-1" style={{ borderColor: C.line, background: C.sand }}>
            {TABS.map(t => (
              <button key={t.key} onClick={() => setTab(t.key)}
                className={`px-3.5 py-1.5 rounded-md text-[13px] transition-colors flex items-center gap-1.5 ${
                  tab === t.key ? 'bg-white font-semibold shadow-sm' : 'font-medium hover:bg-white/70'
                }`}
                style={tab === t.key ? { color: C.navy } : { color: C.muted }}>
                {t.dot && <span className="w-1.5 h-1.5 rounded-full" style={{ background: t.dot }} />}
                {t.label}
              </button>
            ))}
          </div>

          {/* Risk filter pills */}
          <div className="flex items-center gap-2">
            <span className="text-[11px] uppercase font-medium tracking-[0.08em]" style={{ color: C.faint }}>Risk Significance</span>
            <div className="inline-flex items-center gap-1.5">
              {['high','medium','low'].map(r => {
                const on = filters.risk_significance === r;
                const tone = r === 'high' ? '#dc2626' : r === 'medium' ? '#d97706' : '#10b981';
                return (
                  <button key={r} onClick={() => setFilters(f => ({...f, risk_significance: on ? '' : r}))}
                    className="px-3 py-1 rounded-full text-[12px] font-medium border shadow-sm transition-colors"
                    style={on
                      ? { background: tone, color: '#fff', borderColor: tone }
                      : { background: '#fff', color: C.muted, borderColor: C.ctrl }}>
                    {r}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* ══════ DASHBOARD ══════ */}
        {tab === 'dashboard' && (
          <div className="space-y-5">

            {/* KPI row 1 */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-x-0 sm:divide-x divide-[#ebdcc0] overflow-hidden rounded-lg border border-[#ebdcc0] bg-[#efe8d5]">
              <KPICard label="Total Grievances" value={grievances.length} sub="All grievances"
                accent={C.navy} valueColor={C.navy} tintBg={C.sand} tintBorder={C.line} iconPath={ICON.book} />
              <KPICard label="Open Grievances" value={totalOpen} sub="Awaiting resolution" hint="Not yet closed"
                accent={C.navy} valueColor={C.navy} tintBg={C.sand} tintBorder={C.line} iconPath={ICON.doc} />
              <KPICard label="Closed Grievances" value={totalClosed} sub="Successfully resolved" hint="Closed with a resolving solution on file"
                accent="#10b981" valueColor="#10b981" tintBg="#ecfdf5" tintBorder="#a7f3d0" iconPath={ICON.check} />
              <KPICard label="Closure Rate (%)" value={`${closureRate}%`} sub="Target: 80%"
                hint={closureRate >= CLOSURE_TARGET ? `At or above the ${CLOSURE_TARGET}% target` : `${CLOSURE_TARGET - closureRate} points below the ${CLOSURE_TARGET}% target`}
                accent={closureRate >= CLOSURE_TARGET ? '#10b981' : '#f59e0b'}
                valueColor={closureRate >= CLOSURE_TARGET ? '#10b981' : '#d97706'}
                tintBg={closureRate >= CLOSURE_TARGET ? '#ecfdf5' : '#fffbeb'}
                tintBorder={closureRate >= CLOSURE_TARGET ? '#a7f3d0' : '#fde68a'}
                iconPath={ICON.chart} />
            </div>

            {/* KPI row 2 — three distinct things, no overlap:
                nobody has touched it / past its deadline / raised up the chain. */}
            <div className="grid grid-cols-1 md:grid-cols-3 divide-x-0 md:divide-x divide-[#ebdcc0] overflow-hidden rounded-lg border border-[#ebdcc0] bg-[#efe8d5]">
              <KPICard label="Needs Follow-Up" value={followUps.length} sub={`Flagged, or untouched ${FOLLOW_UP_DAYS}+ days`}
                accent="#f59e0b" valueColor="#d97706" tintBg="#fffbeb" tintBorder="#fde68a" iconPath={ICON.speaker} />
              <KPICard label="Overdue Grievances" value={overdue} sub="Open, past their deadline"
                accent="#ef4444" valueColor="#dc2626" tintBg="#fee2e2" tintBorder="#fecaca" iconPath={ICON.clock} />
              <KPICard label="Escalated Grievances" value={escalated} sub="At L3 and above — require attention"
                accent="#ef4444" valueColor="#dc2626" tintBg="#fee2e2" tintBorder="#fecaca" iconPath={ICON.users} />
            </div>
            {flaggedButClosed > 0 && (
              <p className="text-[11px] italic -mt-1" style={{ color: C.faint }}>
                {flaggedButClosed} closed grievance{flaggedButClosed !== 1 ? 's' : ''} still carry the
                “follow-up required” flag from when they were open. Closed cases are not counted above.
              </p>
            )}

            {/* Breakdown */}
            <div>
              <p className="text-[11px] uppercase font-medium tracking-[0.08em] mb-2.5" style={{ color: C.faint }}>Breakdown</p>
              <div className="bg-white rounded-xl border border-[#ebdcc0] shadow-[0_1px_2px_rgba(16,24,40,0.04),0_1px_3px_rgba(16,24,40,0.06)] p-6">
                <div className="text-center text-[15px] font-semibold tracking-[-0.01em] mb-6" style={{ color: C.ink }}>
                  Nature of Grievances
                </div>
                <NatureBreakdown data={natureData} />
              </div>
            </div>

            {/* Monthly trend */}
            {stats?.byMonth && (
              <div className="bg-white rounded-xl border border-[#ebdcc0] shadow-[0_1px_2px_rgba(16,24,40,0.04),0_1px_3px_rgba(16,24,40,0.06)] p-6">
                <div className="text-[15px] font-semibold tracking-[-0.01em] mb-4" style={{ color: C.ink }}>Monthly Trend</div>
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={stats.byMonth} barSize={16} barGap={2} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke="#e5dcbf" strokeDasharray="3 3" />
                    <XAxis dataKey="month" tick={{ fontSize: 10, fill: '#74777C' }} axisLine={{ stroke: '#ebdcc0' }} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#8c826e' }} axisLine={false} tickLine={false} width={32} />
                    <Tooltip cursor={{ fill: 'rgba(21,34,56,0.04)' }} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="total"  name="Received" fill={C.navy}  radius={[2,2,0,0]} />
                    <Bar dataKey="closed" name="Closed"   fill="#10b981" radius={[2,2,0,0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}

            {/* The escalated cases themselves, from the same records the
                Escalated card counts — so the number is actionable instead of
                something to go hunting for. */}
            {escalatedRows.length > 0 && (
              <div className="bg-white rounded-xl border border-[#ebdcc0] shadow-[0_1px_2px_rgba(16,24,40,0.04),0_1px_3px_rgba(16,24,40,0.06)] overflow-hidden">
                <div className="px-6 py-5 border-b" style={{ borderColor: C.line }}>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-[19px] font-semibold tracking-[-0.01em]" style={{ color: C.ink }}>Priority action — escalated grievances</h2>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#fee2e2] text-[#dc2626] ring-1 ring-inset ring-[#fecaca] text-[11.5px] font-medium tabular-nums">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#ef4444] shrink-0" />
                      {escalatedRows.length} at L3 and above
                    </span>
                  </div>
                  <p className="text-[13px] mt-1" style={{ color: C.muted }}>
                    Raised beyond the project team — senior management, external mediation or the Federal Ministry of Works.
                  </p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[13px]">
                    <thead>
                      <tr className="border-b text-left"
                        style={{ background: C.sand, borderColor: '#ebdcc0' }}>
                        {['Ref','Category','Community','Risk','Escalation','Deadline',''].map(h => (
                          <th key={h} className="py-2.5 px-4 text-[11px] font-semibold uppercase tracking-[0.06em]" style={{ color: C.muted }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#e5dcbf]" style={{ color: C.ink }}>
                      {escalatedRows.map(g => {
                        const st = natureStyle(g.nature_of_grievance);
                        const late = g.status === 'open' && g.deadline && g.deadline < today;
                        return (
                          <tr key={g.id} className="transition-colors hover:bg-[#efe8d5]">
                            <td className="py-3 px-4 font-mono text-[13px] font-semibold whitespace-nowrap tabular-nums" style={{ color: C.ink }}>{g.section_ref || g.reference_no}{g.section_ref && <span className="mt-0.5 block font-mono text-[10.5px] font-normal tabular-nums text-[#8c826e]">{g.reference_no}</span>}</td>
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-2">
                                <div className="w-7 h-7 rounded-lg border flex items-center justify-center shrink-0"
                                  style={{ background: '#fff', borderColor: C.line, color: st.color }}>
                                  <Glyph d={st.icon} className="w-3.5 h-3.5" />
                                </div>
                                <div className="min-w-0">
                                  <div className="text-[13px] font-semibold truncate max-w-[260px]" style={{ color: C.ink }}>
                                    {g.nature_of_grievance || '—'}
                                  </div>
                                  <div className="text-[12px] truncate max-w-[260px] mt-0.5" style={{ color: C.muted }}>
                                    {g.issue_description || ''}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-4">
                              <div className="text-[13px] font-medium">{g.community_name || '—'}</div>
                              <div className="text-[12px] mt-0.5" style={{ color: C.muted }}>
                                {[g.project_name, g.sub_section_name].filter(Boolean).join(' · ')}
                              </div>
                            </td>
                            <td className="py-3 px-4"><Badge type="risk" value={g.risk_significance} /></td>
                            {/* Every row in this table is L3 or above, which is
                                the breach the Escalated card counts in red. The
                                chip carried the same blue that card was taken
                                off, so the level read as a reference instead of
                                the reason the row is here. */}
                            <td className="py-3 px-4">
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-medium ring-1 ring-inset whitespace-nowrap bg-[#fee2e2] text-[#dc2626] ring-[#fecaca]">
                                <span className="h-1.5 w-1.5 rounded-full bg-[#ef4444] shrink-0" />
                                {escalationLevels.find(l => l.value === g.escalation_level)?.label || g.escalation_level}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-[13px] font-medium whitespace-nowrap tabular-nums" style={{ color: late ? '#dc2626' : C.muted }}>
                              {g.deadline ? (late ? `Overdue — ${g.deadline}` : g.deadline) : '—'}
                            </td>
                            <td className="py-3 px-4 text-right">
                              <button onClick={() => setSelected(g)}
                                className="px-3 py-1.5 rounded-lg font-semibold text-[12px] border shadow-sm transition-colors hover:bg-[#faf3e0]"
                                style={{ background: '#fff', color: C.navy, borderColor: C.ctrl }}>
                                Open
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ══════ ESG ACTIVITIES ══════ */}
        {tab === 'activities' && (
          <div>
            <div className="bg-white rounded-xl border border-[#ebdcc0] shadow-[0_1px_2px_rgba(16,24,40,0.04),0_1px_3px_rgba(16,24,40,0.06)] overflow-hidden">
              <div className="px-6 py-4 border-b border-[#ebdcc0] flex items-center justify-between">
                <div>
                  <span className="text-[13px] font-semibold text-[#1E1C10] tabular-nums">{activities.length} activit{activities.length !== 1 ? 'ies' : 'y'}</span>
                  <span className="text-[12px] text-[#74777C] ml-2">Everything done for the community: meetings, trainings, donations, consultations...</span>
                </div>
                {isAdmin && (
                  <button onClick={() => { setActForm(emptyActivity); setActError(''); setActivityModal(true); }}
                    className="px-3.5 py-2 text-[13px] font-semibold bg-[#152238] text-white rounded-lg shadow-sm transition-colors hover:bg-[#1d2e49]">
                    + Record Activity
                  </button>
                )}
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full text-[13px]">
                  <thead>
                    <tr className="bg-[#faf3e0] border-b border-[#ebdcc0] text-left">
                      {['Date','Project','Community','Activity','Participants','Conducted By','Actions'].map(h => (
                        <th key={h} className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#74777C] whitespace-nowrap">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e5dcbf]">
                    {loading && <tr><td colSpan={7} className="px-4 py-12 text-center text-[13px] text-[#74777C]">Loading...</td></tr>}
                    {!loading && activities.length === 0 && (
                      <tr><td colSpan={7} className="px-4 py-12 text-center text-[13px] text-[#74777C]">
                        No activities recorded yet.{isAdmin ? ' Click "+ Record Activity" to add the first one.' : ''}
                      </td></tr>
                    )}
                    {activities.map(a => (
                      <tr key={a.id} className="transition-colors hover:bg-[#efe8d5]">
                        <td className="px-4 py-3 text-[13px] text-[#74777C] whitespace-nowrap tabular-nums">{a.activity_date || '—'}</td>
                        <td className="px-4 py-3 text-[13px] font-medium text-[#1E1C10] whitespace-nowrap">
                          {a.project_name || '—'}{a.sub_section_name ? ` — ${a.sub_section_name}` : ''}
                        </td>
                        <td className="px-4 py-3 text-[13px] text-[#74777C] whitespace-nowrap tabular-nums">{a.community_name || '—'}</td>
                        <td className="px-4 py-3">
                          <p className="text-[13px] font-semibold text-[#1E1C10]">{a.title}</p>
                          {a.description && <p className="text-[12px] text-[#74777C] max-w-[320px] whitespace-pre-wrap break-words mt-1">{a.description}</p>}
                        </td>
                        <td className="px-4 py-3 text-[13px] text-[#74777C] whitespace-nowrap tabular-nums">{a.participants ?? '—'}</td>
                        <td className="px-4 py-3 text-[13px] text-[#74777C] whitespace-nowrap tabular-nums">{a.conducted_by || '—'}</td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {isAdmin && (
                            <button onClick={() => deleteActivity(a.id)}
                              className="px-2.5 py-1 text-[12px] font-semibold text-[#dc2626] bg-white border border-[#fecaca] rounded-lg shadow-sm hover:bg-[#fee2e2] transition-colors">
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
            <div className="mb-4 flex gap-2 items-center">
              <input type="text" placeholder="Search reference, community, description..." value={search}
                onChange={e => setSearch(e.target.value)}
                className="flex-1 rounded-lg border border-[#d9ccb2] bg-white px-3.5 py-2.5 text-[13px] text-[#1E1C10] shadow-sm placeholder:text-[#8c826e] focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10" />
              {lateOnly && (
                <button onClick={() => setLateOnly(false)}
                  className="px-3.5 py-2 text-[12px] font-semibold text-[#dc2626] bg-[#fee2e2] border border-[#fecaca] rounded-lg shadow-sm hover:bg-[#fee4e2] transition-colors whitespace-nowrap">
                  ⏰ Needs follow-up only ✕
                </button>
              )}
            </div>

            <div className="bg-white rounded-xl border border-[#ebdcc0] shadow-[0_1px_2px_rgba(16,24,40,0.04),0_1px_3px_rgba(16,24,40,0.06)] overflow-hidden">
              <div className="px-6 py-4 border-b border-[#ebdcc0] flex items-center justify-between">
                <span className="text-[13px] font-semibold text-[#1E1C10] tabular-nums">{displayed.length} record{displayed.length !== 1 ? 's' : ''}</span>
                {tab === 'open' && <span className="text-[12px] text-[#74777C]">Click "Close" on any row to resolve a grievance</span>}
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full text-[13px]">
                  <thead>
                    <tr className="bg-[#faf3e0] border-b border-[#ebdcc0] text-left">
                      {['Ref','Date','Project','Community','Nature','Risk','Forms','Status','Actions'].map(h => (
                        <th key={h} className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#74777C] whitespace-nowrap">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e5dcbf]">
                    {loading && <tr><td colSpan={9} className="px-4 py-12 text-center text-[13px] text-[#74777C]">Loading...</td></tr>}
                    {!loading && displayed.length === 0 && <tr><td colSpan={9} className="px-4 py-12 text-center text-[13px] text-[#74777C]">No grievances found.</td></tr>}
                    {displayed.map(g => (
                      <tr key={g.id} className="transition-colors hover:bg-[#efe8d5] group">
                        <td className="px-4 py-3 font-mono text-[13px] font-semibold text-[#1E1C10] whitespace-nowrap tabular-nums">{g.section_ref || g.reference_no}{g.section_ref && <span className="mt-0.5 block font-mono text-[10.5px] font-normal tabular-nums text-[#8c826e]">{g.reference_no}</span>}</td>
                        <td className="px-4 py-3 text-[13px] text-[#74777C] whitespace-nowrap tabular-nums">{g.date_of_receipt || '—'}</td>
                        <td className="px-4 py-3 text-[13px] font-medium text-[#1E1C10] whitespace-nowrap">{g.project_name || '—'}</td>
                        <td className="px-4 py-3 text-[13px] text-[#74777C] whitespace-nowrap tabular-nums">{g.community_name || '—'}</td>
                        <td className="px-4 py-3 text-[13px] text-[#74777C] max-w-[160px] truncate">{g.nature_of_grievance?.replace(/_/g,' ') || '—'}</td>
                        <td className="px-4 py-3 whitespace-nowrap"><Badge type="risk" value={g.risk_significance} /></td>
                        {/* Which signed forms are on file. A closed grievance
                            without its closing form is the gap a lender finds. */}
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span title={g.has_grievance_form ? 'Grievance form on file' : 'Grievance form missing'}
                            className={`text-[13px] ${g.has_grievance_form ? 'text-[#10b981]' : 'text-[#d9ccb2]'}`}>
                            {g.has_grievance_form ? '📄' : '○'}
                          </span>
                          <span title={g.has_closing_form ? 'Closing form on file'
                            : g.status === 'closed' ? 'Closed without a closing form' : 'Closing form not uploaded yet'}
                            className={`ml-1.5 text-[13px] ${
                              g.has_closing_form ? 'text-[#10b981]'
                                : g.status === 'closed' ? 'text-[#ef4444]' : 'text-[#d9ccb2]'}`}>
                            {g.has_closing_form ? '📄' : g.status === 'closed' ? '⚠' : '○'}
                          </span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <Badge type="status" value={g.status} />
                          {/* Amber, like the Needs Follow-Up card and the banner:
                              the same flag cannot be a warning on the dashboard
                              and a breach in the table. */}
                          {needsFollowUp(g) && (
                            <span title={isStale(g)
                              ? `No activity for ${daysSinceActivity(g)} days`
                              : 'Flagged as requiring follow-up'}
                              className="ml-1.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-medium bg-[#fffbeb] text-[#d97706] ring-1 ring-inset ring-[#fde68a] tabular-nums">
                              <span className="h-1.5 w-1.5 rounded-full bg-[#f59e0b] shrink-0" />
                              ⏰ {isStale(g) ? `${daysSinceActivity(g)} d` : 'flagged'}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex gap-1.5">
                            <button onClick={() => setSelected(g)}
                              className="px-2.5 py-1 text-[12px] font-semibold text-[#1E1C10] bg-white border border-[#d9ccb2] rounded-lg shadow-sm hover:bg-[#faf3e0] transition-colors">
                              View
                            </button>
                            {canClose && (
                              <button
                                onClick={() => initiateClose(g)}
                                disabled={closingId === g.id}
                                className={`px-2.5 py-1 text-[12px] font-semibold rounded-lg ring-1 ring-inset transition-colors disabled:opacity-50 ${
                                  g.status === 'open'
                                    ? 'bg-[#ecfdf5] text-[#10b981] ring-[#a7f3d0] hover:bg-[#d1fadf]'
                                    : 'bg-[#eff6ff] text-[#1d4ed8] ring-[#bfdbfe] hover:bg-[#d1e9ff]'
                                }`}>
                                {closingId === g.id ? '...' : g.status === 'open' ? 'Close' : 'Reopen'}
                              </button>
                            )}
                            {isAdmin && (
                              <button onClick={() => handleDelete(g.id)}
                                className="px-2.5 py-1 text-[12px] font-semibold text-[#dc2626] bg-white border border-[#fecaca] rounded-lg shadow-sm hover:bg-[#fee2e2] transition-colors">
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
        <div className="fixed inset-0 bg-[#1E1C10]/40 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => setReportOpen(false)}>
          <div className="bg-white rounded-xl border border-[#ebdcc0] shadow-[0_20px_40px_-12px_rgba(16,24,40,0.25)] w-full max-w-lg" onClick={e => e.stopPropagation()}>
            <div className="px-6 pt-5 pb-4 border-b border-[#ebdcc0]">
              <p className="text-[17px] font-semibold tracking-[-0.01em] text-[#1E1C10]">Grievance report</p>
              <p className="text-[12px] text-[#74777C] mt-1">
                The dashboard figures plus the full open and closed lists — as a PDF to send out,
                or as an Excel workbook to filter and pivot.
              </p>
            </div>
            <div className="px-6 py-5 space-y-5">
              <div>
                <label className="block text-[11px] font-medium uppercase tracking-[0.08em] text-[#8c826e] mb-1.5">Project</label>
                <select value={report.project_id}
                  onChange={e => setReport(r => ({ ...r, project_id: e.target.value, sub_section_ids: [] }))}
                  className="w-full rounded-lg border border-[#d9ccb2] bg-white px-3 py-2 text-[13px] font-medium text-[#1E1C10] shadow-sm focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10">
                  <option value="">All projects</option>
                  {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium uppercase tracking-[0.08em] text-[#8c826e] mb-1.5">Sub-sections</label>
                <MultiSelectDropdown label="Sub-sections" groups={reportSubGroups} width="w-full"
                  selected={report.sub_section_ids}
                  onChange={v => setReport(r => ({ ...r, sub_section_ids: v.map(String) }))}
                  emptyText="No sub-sections for this project." />
                <p className="text-[11px] text-[#8c826e] mt-1.5">Leave empty for the whole project.</p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium uppercase tracking-[0.08em] text-[#8c826e] mb-1.5">Received from</label>
                  <input type="date" value={report.from} onChange={e => setReport(r => ({ ...r, from: e.target.value }))}
                    className="w-full rounded-lg border border-[#d9ccb2] bg-white px-3 py-2 text-[13px] text-[#1E1C10] shadow-sm tabular-nums focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10" />
                </div>
                <div>
                  <label className="block text-[11px] font-medium uppercase tracking-[0.08em] text-[#8c826e] mb-1.5">to</label>
                  <input type="date" value={report.to} onChange={e => setReport(r => ({ ...r, to: e.target.value }))}
                    className="w-full rounded-lg border border-[#d9ccb2] bg-white px-3 py-2 text-[13px] text-[#1E1C10] shadow-sm tabular-nums focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10" />
                </div>
              </div>
              {reportError && <p className="text-[12px] text-[#dc2626]">{reportError}</p>}
            </div>
            <div className="px-6 py-4 flex gap-3 justify-end border-t border-[#ebdcc0]">
              <button onClick={() => setReportOpen(false)}
                className="px-3.5 py-2 text-[13px] font-semibold text-[#1E1C10] bg-white border border-[#d9ccb2] rounded-lg shadow-sm transition-colors hover:bg-[#faf3e0]">Cancel</button>
              <button onClick={() => makeReport('excel')} disabled={!!reportBusy}
                className="px-3.5 py-2 text-[13px] font-semibold text-[#10b981] bg-[#ecfdf5] border border-[#a7f3d0] rounded-lg shadow-sm transition-colors hover:bg-[#d1fadf] disabled:opacity-50">
                {reportBusy === 'excel' ? 'Building…' : 'Download Excel'}
              </button>
              <button onClick={() => makeReport('pdf')} disabled={!!reportBusy}
                className="px-3.5 py-2 text-[13px] font-semibold bg-[#152238] text-white rounded-lg shadow-sm transition-colors hover:bg-[#1d2e49] disabled:opacity-50">
                {reportBusy === 'pdf' ? 'Building…' : 'Download PDF'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── RECORD ACTIVITY MODAL ── */}
      {activityModal && (
        <div className="fixed inset-0 bg-[#1E1C10]/40 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => setActivityModal(false)}>
          <div className="bg-white rounded-xl border border-[#ebdcc0] shadow-[0_20px_40px_-12px_rgba(16,24,40,0.25)] w-full max-w-lg max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="px-6 pt-5 pb-4 border-b border-[#ebdcc0]">
              <p className="text-[17px] font-semibold tracking-[-0.01em] text-[#1E1C10]">Record an ESG Activity</p>
              <p className="text-[12px] text-[#74777C] mt-1">Something done for the community (meeting, training, donation, consultation...)</p>
            </div>
            <div className="px-6 py-5 space-y-5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium uppercase tracking-[0.08em] text-[#8c826e] mb-1.5">Date <span className="text-[#ef4444]">*</span></label>
                  <input type="date" value={actForm.activity_date}
                    onChange={e => { setActForm(f => ({...f, activity_date: e.target.value})); setActError(''); }}
                    className="w-full rounded-lg border border-[#d9ccb2] bg-white px-3 py-2 text-[13px] text-[#1E1C10] shadow-sm placeholder:text-[#8c826e] focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10" />
                </div>
                <div>
                  <label className="block text-[11px] font-medium uppercase tracking-[0.08em] text-[#8c826e] mb-1.5">Community</label>
                  <input type="text" value={actForm.community_name} placeholder="e.g. Kpone village"
                    onChange={e => setActForm(f => ({...f, community_name: e.target.value}))}
                    className="w-full rounded-lg border border-[#d9ccb2] bg-white px-3 py-2 text-[13px] text-[#1E1C10] shadow-sm placeholder:text-[#8c826e] focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium uppercase tracking-[0.08em] text-[#8c826e] mb-1.5">Project</label>
                  <select value={actForm.project_id}
                    onChange={e => setActForm(f => ({...f, project_id: e.target.value, sub_section_id: ''}))}
                    className="w-full rounded-lg border border-[#d9ccb2] bg-white px-3 py-2 text-[13px] font-medium text-[#1E1C10] shadow-sm focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10">
                    <option value="">— None —</option>
                    {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium uppercase tracking-[0.08em] text-[#8c826e] mb-1.5">Sub Section</label>
                  <select value={actForm.sub_section_id}
                    onChange={e => setActForm(f => ({...f, sub_section_id: e.target.value}))}
                    className="w-full rounded-lg border border-[#d9ccb2] bg-white px-3 py-2 text-[13px] font-medium text-[#1E1C10] shadow-sm focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10">
                    <option value="">— None —</option>
                    {projects.flatMap(p => (p.grv_sub_sections || []).map(s => ({ ...s, projectId: p.id })))
                      .filter(s => !actForm.project_id || s.projectId === parseInt(actForm.project_id))
                      .map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-medium uppercase tracking-[0.08em] text-[#8c826e] mb-1.5">Activity <span className="text-[#ef4444]">*</span></label>
                <input type="text" value={actForm.title} placeholder="e.g. School supplies donation"
                  onChange={e => { setActForm(f => ({...f, title: e.target.value})); setActError(''); }}
                  className="w-full rounded-lg border border-[#d9ccb2] bg-white px-3 py-2 text-[13px] text-[#1E1C10] shadow-sm placeholder:text-[#8c826e] focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10" />
              </div>
              <div>
                <label className="block text-[11px] font-medium uppercase tracking-[0.08em] text-[#8c826e] mb-1.5">Description</label>
                <textarea rows={3} value={actForm.description} placeholder="What was done, for whom, and the outcome..."
                  onChange={e => setActForm(f => ({...f, description: e.target.value}))}
                  className="w-full rounded-lg border border-[#d9ccb2] bg-white px-3 py-2 text-[13px] text-[#1E1C10] shadow-sm placeholder:text-[#8c826e] focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10 resize-y" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium uppercase tracking-[0.08em] text-[#8c826e] mb-1.5">Participants</label>
                  <input type="number" min="0" value={actForm.participants} placeholder="e.g. 45"
                    onChange={e => setActForm(f => ({...f, participants: e.target.value}))}
                    className="w-full rounded-lg border border-[#d9ccb2] bg-white px-3 py-2 text-[13px] text-[#1E1C10] shadow-sm placeholder:text-[#8c826e] focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10" />
                </div>
                <div>
                  <label className="block text-[11px] font-medium uppercase tracking-[0.08em] text-[#8c826e] mb-1.5">Conducted By</label>
                  <input type="text" value={actForm.conducted_by} placeholder="e.g. Site E&S team"
                    onChange={e => setActForm(f => ({...f, conducted_by: e.target.value}))}
                    className="w-full rounded-lg border border-[#d9ccb2] bg-white px-3 py-2 text-[13px] text-[#1E1C10] shadow-sm placeholder:text-[#8c826e] focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10" />
                </div>
              </div>
              {actError && <p className="text-[12px] text-[#dc2626]">{actError}</p>}
            </div>
            <div className="px-6 py-4 flex gap-3 justify-end border-t border-[#ebdcc0]">
              <button onClick={() => setActivityModal(false)}
                className="px-3.5 py-2 text-[13px] font-semibold text-[#1E1C10] bg-white border border-[#d9ccb2] rounded-lg shadow-sm transition-colors hover:bg-[#faf3e0]">
                Cancel
              </button>
              <button onClick={saveActivity} disabled={actSaving}
                className="px-3.5 py-2 text-[13px] font-semibold bg-[#152238] text-white rounded-lg shadow-sm transition-colors hover:bg-[#1d2e49] disabled:opacity-50">
                {actSaving ? 'Saving...' : 'Save Activity'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── CLOSE MODAL ── */}
      {closeModal && (
        <div className="fixed inset-0 bg-[#1E1C10]/40 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => setCloseModal(null)}>
          <div className="bg-white rounded-xl border border-[#ebdcc0] shadow-[0_20px_40px_-12px_rgba(16,24,40,0.25)] w-full max-w-md" onClick={e => e.stopPropagation()}>
            <div className="px-6 pt-5 pb-4 border-b border-[#ebdcc0]">
              <p className="text-[17px] font-semibold tracking-[-0.01em] text-[#1E1C10]">Close Grievance</p>
              <p className="text-[12px] text-[#74777C] mt-1 font-mono tabular-nums">{closeModal.reference_no}</p>
            </div>
            <div className="px-6 py-5 space-y-5">
              {closeModal.proposed_resolution && (
                <div className="bg-[#efe8d5] border border-[#ebdcc0] rounded-lg p-4">
                  <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-[#8c826e] mb-1.5">Proposed Resolution</p>
                  <p className="text-[13px] text-[#1E1C10] leading-relaxed">{closeModal.proposed_resolution}</p>
                </div>
              )}
              <div>
                <label className="block text-[11px] font-medium uppercase tracking-[0.08em] text-[#8c826e] mb-2">
                  Resolving Solution <span className="text-[#ef4444]">*</span>
                </label>
                <textarea
                  rows={6}
                  value={closeSolution}
                  onChange={e => { setCloseSolution(e.target.value); setCloseError(''); }}
                  placeholder="Describe in full the actions taken to resolve this grievance, the outcome reached, and any agreements made with the complainant..."
                  className="w-full rounded-lg border border-[#d9ccb2] bg-white px-3 py-2.5 text-[13px] text-[#1E1C10] shadow-sm placeholder:text-[#8c826e] focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10 resize-y"
                />
                <p className="text-[12px] text-[#74777C] mt-1.5">The proposed resolution is pre-filled — expand it into the full final solution.</p>
              </div>
              <div>
                <label className="block text-[11px] font-medium uppercase tracking-[0.08em] text-[#8c826e] mb-2">
                  Signed closing form <span className="text-[#ef4444]">*</span>
                </label>
                <GrievanceForms grievance={closeModal} canAttach={!isAuditor} canRemove={canClose} only="closing_form" compact
                  onChange={() => { setCloseHasForm(true); setCloseError(''); loadAll(); }} />
                <p className="text-[12px] text-[#74777C] mt-1.5">
                  A grievance cannot be closed without it — it is the evidence a lender asks for.
                </p>
              </div>
              {closeError && <p className="text-[12px] text-[#dc2626]">{closeError}</p>}
            </div>
            <div className="px-6 py-4 flex gap-3 justify-end border-t border-[#ebdcc0]">
              <button onClick={() => setCloseModal(null)}
                className="px-3.5 py-2 text-[13px] font-semibold text-[#1E1C10] bg-white border border-[#d9ccb2] rounded-lg shadow-sm transition-colors hover:bg-[#faf3e0]">
                Cancel
              </button>
              <button onClick={submitCloseModal}
                className="px-3.5 py-2 text-[13px] font-semibold bg-[#10b981] text-white rounded-lg shadow-sm hover:bg-[#05603a] transition-colors">
                ✓ Confirm Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── DETAIL PANEL ── */}
      {selected && (
        <div className="fixed inset-0 bg-[#1E1C10]/40 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-4" onClick={() => setSelected(null)}>
          <div className="bg-white rounded-xl border border-[#ebdcc0] shadow-[0_20px_40px_-12px_rgba(16,24,40,0.25)] w-full max-w-lg max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="sticky top-0 z-10 bg-white px-6 pt-5 pb-4 border-b border-[#ebdcc0] flex items-center justify-between">
              <div>
                <p className="font-mono text-[14px] font-semibold text-[#1E1C10] tabular-nums">{selected.section_ref || selected.reference_no}</p>{selected.section_ref && <p className="font-mono text-[10.5px] text-[#8c826e] tabular-nums mt-0.5">{selected.reference_no}</p>}
                <p className="text-[12px] text-[#74777C] mt-1">{selected.project_name}{selected.sub_section_name ? ` — ${selected.sub_section_name}` : ''}</p>
              </div>
              <div className="flex items-center gap-2">
                {canClose && (
                  <button onClick={() => initiateClose(selected)} disabled={closingId === selected.id}
                    className={`px-3 py-1.5 text-[12px] font-semibold text-white rounded-lg shadow-sm transition-colors ${
                      selected.status === 'open'
                        ? 'bg-[#10b981] hover:bg-[#05603a]'
                        : 'bg-[#1d4ed8] hover:bg-[#1849a9]'
                    }`}>
                    {closingId === selected.id ? '...' : selected.status === 'open' ? '✓ Mark Closed' : '↩ Reopen'}
                  </button>
                )}
                <button onClick={() => setSelected(null)} className="p-1 rounded-lg text-[#8c826e] hover:bg-[#faf3e0] hover:text-[#1E1C10] transition-colors">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>
            <div className="px-6 py-5 space-y-1">
              {[
                ['Status',           <Badge type="status" value={selected.status} />],
                // Amber, like the banner, the card and the row badge: one rule
                // for follow-up means one colour for it everywhere.
                ['Follow-up', needsFollowUp(selected)
                  ? <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-medium bg-[#fffbeb] text-[#d97706] ring-1 ring-inset ring-[#fde68a]">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#f59e0b] shrink-0" />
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
                <div key={label} className="grid grid-cols-5 gap-3 py-2.5 border-b border-[#e5dcbf] last:border-0">
                  <span className="col-span-2 text-[11px] font-medium text-[#8c826e] uppercase tracking-[0.08em] pt-0.5">{label}</span>
                  <span className="col-span-3 text-[13px] text-[#1E1C10] whitespace-pre-wrap break-words tabular-nums">{value}</span>
                </div>
              ))}

              <div className="pt-5">
                <p className="text-[11px] font-medium text-[#8c826e] uppercase tracking-[0.08em] mb-2.5">Forms</p>
                <GrievanceForms grievance={selected} canAttach={!isAuditor} canRemove={canClose} onChange={loadAll} />
              </div>
            </div>
          </div>
        </div>
      )}
    </Shell>
  );
}
