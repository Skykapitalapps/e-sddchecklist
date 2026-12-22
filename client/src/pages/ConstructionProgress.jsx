import { useState, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import api from '../api';
import MultiSelectDropdown from '../components/MultiSelectDropdown';
import { Page, PageHeader, Card, Stat, Toolbar, Tabs, Segmented, selectCls, Empty, Btn, Th, Glyph, ICON, C, TONE } from '../components/ui';
import { LineChart, Line, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer, BarChart, Bar } from 'recharts';

// name: l intitule du rapport mensuel. key: sa ligne "key activities",
// envoyee au serveur telle quelle (key_activities). desc: la meme chose dite
// en une phrase courante, pour l infobulle au survol du nom.
const COMPONENTS = [
  { name: 'Earthworks',                               key: 'Fill placement, shaping, grading, compaction',
    desc: 'Moving, shaping and compacting soil to build the road platform before any pavement layer goes down.' },
  { name: 'Pavement Formation',                       key: 'Stone base placement and trimming',
    desc: 'Laying and trimming the stone base that the road surface will sit on.' },
  { name: 'Ground and pavement layer stabilization',  key: 'Treatment/improvement of subgrade and designated layers',
    desc: 'Treating weak soil or stone layers (cement, lime or binders) so they are strong enough to carry the road.' },
  { name: 'Stormwater drainage works',                key: 'Installation of stormwater conveyance and associated drainage elements',
    desc: 'Building the pipes, culverts and channels that carry rainwater off and away from the road.' },
  { name: 'Rigid pavement works',                     key: 'CRCP - continuously reinforced concrete pavement - preparation and placement',
    desc: 'Casting the concrete driving surface itself (CRCP: continuously reinforced concrete pavement).' },
  { name: 'Structural and slope support works',       key: 'Retaining wall construction at required locations; road edge and finishing works',
    desc: 'Building retaining walls and finishing road edges where the ground needs holding back.' },
  { name: 'Kerb installation',                        key: 'Supply and installation of kerb units along road edges and medians',
    desc: 'Placing the concrete kerbs that edge the carriageway and its medians.' },
  { name: 'Road safety works',                        key: 'NJB - New Jersey barrier installation',
    desc: 'Installing New Jersey barriers: the concrete safety barriers between or beside lanes.' },
  { name: 'Pedestrian works',                         key: 'Walkway construction',
    desc: 'Building the walkways for people on foot along the road.' },
  { name: 'Solar Panels',                             key: 'Solar panel installation, mounting structures and grid connection',
    desc: 'Installing solar panels, their mounting structures and their connection to the grid.' },
];

const COLORS = ['#152238','#e63946','#2a9d8f','#e9c46a','#f4a261','#264653','#8338ec','#3a86ff','#fb5607','#06d6a0'];

// Nothing on this screen is measured against a plan: there is no planned %
// in the data, and "Target vs Actual" is still an idea in Settings. So a
// percentage here cannot be above or below target, and the old ramp was
// judging one anyway - 20% red read as a failure for a section that may have
// started last month, 60% blue said nothing at all. The only judgement the
// data supports is the one the server already records for every row:
// complete is a good outcome, everything else is work in progress, and work
// in progress is not a failure. Nothing reported stays a dash.
const COMPLETE_PCT = 100;
// How many returns a section needs before "no movement" is a finding rather
// than an artefact of having been reported only once.
const MIN_TREND_POINTS = 2;

// Un degrade du rouge au vert, par paliers de 25 : l oeil lit l avancement
// sans lire les nombres. La refonte avait aplati tout ce qui n est pas 100 %
// en beige, et la grille ne disait plus rien ("comme avant", donc).
function pctBg(v) {
  if (v === null || v === undefined || v === '') return 'bg-[#faf3e0] text-[#8c826e]';
  const n = Number(v);
  if (n >= COMPLETE_PCT) return 'bg-[#047857] text-white ring-1 ring-inset ring-[#047857]';
  if (n >= 75) return 'bg-[#dcfce7] text-[#166534] ring-1 ring-inset ring-[#86efac]';
  if (n >= 50) return 'bg-[#fef9c3] text-[#854d0e] ring-1 ring-inset ring-[#fde047]';
  if (n >= 25) return 'bg-[#ffedd5] text-[#9a3412] ring-1 ring-inset ring-[#fdba74]';
  return 'bg-[#fee2e2] text-[#991b1b] ring-1 ring-inset ring-[#fca5a5]';
}
function pctBar(v) {
  const n = Number(v) || 0;
  if (n >= COMPLETE_PCT) return 'bg-[#047857]';
  if (n >= 75) return 'bg-[#16a34a]';
  if (n >= 50) return 'bg-[#ca8a04]';
  if (n >= 25) return 'bg-[#ea580c]';
  return 'bg-[#dc2626]';
}

function fmtPeriod(p) {
  if (!p) return '—';
  const d = new Date(p);
  return d.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
}

// Order by the section number embedded in the code/name (Section 1 before Section 2),
// then alphabetically. So SOK-1A, SOK-1B come before KEB-2A, KEB-2B.
function bySectionOrder(a, b) {
  const na = (String(a).match(/(\d+)/) || [])[1];
  const nb = (String(b).match(/(\d+)/) || [])[1];
  const da = na ? parseInt(na) : 999;
  const db = nb ? parseInt(nb) : 999;
  if (da !== db) return da - db;
  return String(a).localeCompare(String(b));
}

// Chaque nom de composant explique ce qu il recouvre : un survol prolonge
// (ou le focus clavier) ouvre une bulle -- la phrase courante d abord, puis
// la ligne technique du rapport mensuel. La bulle est en position:fixed pour
// echapper au rognage des tableaux defilants (overflow-x-auto), et bascule
// au-dessus du nom quand le bas de l ecran ne laisse pas de place.
const COMP_BY_NAME = Object.fromEntries(COMPONENTS.map((c) => [c.name, c]));
function CompLabel({ name }) {
  const meta = COMP_BY_NAME[name];
  const [tip, setTip] = useState(null);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  if (!meta) return name;
  const show = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setTip({
      x: Math.max(8, Math.min(r.left, window.innerWidth - 312)),
      y: r.bottom + 6,
      yUp: r.top - 6,
      up: r.bottom > window.innerHeight - 190,
    }), 450);
  };
  const hide = () => { clearTimeout(timer.current); setTip(null); };
  return (
    <span className="cursor-help underline decoration-dotted decoration-[#b7a77e] underline-offset-2"
      tabIndex={0} onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide}>
      {name}
      {tip && createPortal(
        <span className="fixed w-[304px] rounded-lg bg-[#152238] px-3.5 py-2.5 text-left shadow-xl ring-1 ring-black/10 pointer-events-none normal-case tracking-normal whitespace-normal"
          style={Object.assign({ zIndex: 9999 },
            tip.up ? { left: tip.x, top: tip.yUp, transform: 'translateY(-100%)' } : { left: tip.x, top: tip.y })}>
          <span className="block text-[12px] font-semibold leading-snug text-white">{name}</span>
          <span className="block mt-1 text-[11.5px] font-normal leading-relaxed text-white/85">{meta.desc}</span>
          <span className="block mt-1.5 text-[10.5px] font-normal leading-relaxed text-white/55">In the monthly report: {meta.key}.</span>
        </span>,
        document.body
      )}
    </span>
  );
}

export default function ConstructionProgress() {
  const [tab, setTab]             = useState('dashboard');
  const [allData, setAllData]     = useState([]);
  const [periods, setPeriods]     = useState([]);
  const [registry, setRegistry] = useState([]);
  const [structure, setStructure] = useState({ projects: [], sections: [], subSections: [], components: [], componentMap: {}, subSectionsByProject: {} });
  const [loading, setLoading]     = useState(true);

  // Dashboard filters — no automatic filter; default shows latest cumulative data across all periods
  const [selPeriod,  setSelPeriod]  = useState('');
  const [selProject, setSelProject] = useState('');
  const [selSubs,    setSelSubs]    = useState([]);      // sub-section multi-select
  const [subFilterOpen, setSubFilterOpen] = useState(false);


  // Enter Progress state
  const [epPeriod,   setEpPeriod]   = useState('');
  const [epProject,  setEpProject]  = useState('LCCH');
  const [epGrid,     setEpGrid]     = useState({});
  const [epSaving,   setEpSaving]   = useState(false);
  const [epMsg,      setEpMsg]      = useState('');

  // Settings state
  const [newProject,    setNewProject]    = useState('');
  const [newSection,    setNewSection]    = useState('');
  const [newSubSection, setNewSubSection] = useState('');
  const [settingMsg,    setSettingMsg]    = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [rAll, rPeriods, rStruct, rReg] = await Promise.all([
        api.get('/construction'),
        api.get('/construction/periods'),
        api.get('/construction/structure'),
        api.get('/projects'),
      ]);
      setAllData(rAll.data);
      setPeriods(rPeriods.data);
      setStructure(rStruct.data);
      setRegistry(rReg.data);
      // NOTE: intentionally no auto-selected period — dashboard opens on "All Periods"
    } catch {}
    setLoading(false);
  }, []);

  useEffect(() => { loadAll(); }, [loadAll]);

  // Pre-fill Enter Progress grid with latest data
  useEffect(() => {
    if (!epPeriod || !allData.length) return;
    const grid = {};
    allData.filter(r => r.reporting_period === epPeriod && r.project === epProject).forEach(r => {
      grid[`${r.sub_section}||${r.component}`] = { pct: r.pct_progress ?? '', remarks: r.remarks || '' };
    });
    setEpGrid(grid);
  }, [epPeriod, epProject, allData]);

  // Projects and sub-sections come from the shared registry (Settings), the
  // same list the check-list and grievances use, rather than from whatever
  // happens to have been typed into the progress rows.
  const projectNames = registry.length ? registry.map(r => r.name) : structure.projects;
  const registrySubs = name =>
    (registry.find(x => x.name === name)?.grv_sub_sections || []).map(s => s.name).sort(bySectionOrder);

  // Grouped under their project, so the Kebbi sections read as one set
  // belonging to Sokoto Badagry rather than loose names in a long list.
  const subGroups = registry
    .filter(p => !selProject || p.name === selProject)
    .map(p => ({
      label: p.name,
      options: (p.grv_sub_sections || []).map(s => s.name).sort(bySectionOrder)
        .map(n => ({ value: n, label: n })),
    }));

  // Derived data for dashboard (period + project + sub-section filters)
  const dashDataRaw = allData.filter(r =>
    (!selPeriod  || r.reporting_period === selPeriod) &&
    (!selProject || r.project === selProject) &&
    (!selSubs.length || selSubs.includes(r.sub_section))
  );

  // When no specific period is selected, collapse to the LATEST value per
  // project/sub-section/component so the section %, overall, and KPIs match
  // what the matrix shows (otherwise older months drag the averages down).
  const dashData = selPeriod ? dashDataRaw : (() => {
    const latest = {};
    dashDataRaw.forEach(r => {
      const k = `${r.project}||${r.sub_section}||${r.component}`;
      if (!latest[k] || (r.reporting_period || '') > (latest[k].reporting_period || '')) latest[k] = r;
    });
    return Object.values(latest);
  })();

  // Global KPI summary across the filtered set (latest value per project/sub/component when no period)
  const filledAll  = dashData.filter(r => r.pct_progress !== null);
  const overallAvg = filledAll.length ? Math.round(filledAll.reduce((s,r)=>s+Number(r.pct_progress),0)/filledAll.length) : 0;
  const completedCount  = dashData.filter(r => Number(r.pct_progress) >= 100).length;
  const inProgressCount = dashData.filter(r => Number(r.pct_progress) > 0 && Number(r.pct_progress) < 100).length;

  // The entry grid offers exactly the sub-sections the registry defines for the
  // project, so a month of data can never be filed under a name nothing else knows.
  const epSubSections = registrySubs(epProject);

  async function saveProgress() {
    if (!epPeriod) { setEpMsg('Select a reporting period first.'); return; }
    setEpSaving(true); setEpMsg('');
    const entries = [];
    COMPONENTS.forEach(({ name, key }) => {
      epSubSections.forEach(sub => {
        const val = epGrid[`${sub}||${name}`];
        if (val && val.pct !== '' && val.pct !== null) {
          entries.push({
            sub_section: sub,
            section: subToSection(sub),
            component: name,
            key_activities: key,
            pct_progress: val.pct,
            remarks: val.remarks || '',
          });
        }
      });
    });
    try {
      await api.post('/construction/bulk', { reporting_period: epPeriod, project: epProject, entries });
      setEpMsg(`✓ Saved ${entries.length} entries for ${fmtPeriod(epPeriod)}`);
      loadAll();
    } catch { setEpMsg('Error saving. Please try again.'); }
    setEpSaving(false);
  }

  async function addSubSection() {
    if (!newSection || !newSubSection) { setSettingMsg('Fill in section and sub-section.'); return; }
    try {
      await api.post('/construction/sub-sections', {
        project: newProject || 'LCCH', section: newSection, sub_section: newSubSection,
      });
      setSettingMsg(`✓ Added sub-section ${newSubSection} under ${newSection}`);
      setNewSubSection(''); loadAll();
    } catch { setSettingMsg('Error adding sub-section.'); }
  }

  // The section a sub-section sits under. Existing rows are the authority,
  // because the Sokoto sections are named differently from LCCH's; the number
  // in the name is only the fallback for a sub-section being entered for the
  // first time. Matching on bare codes ("1A") used to miss the real names
  // ("Section 1a") and quietly wrote the sub-section into the section column.
  function subToSection(sub) {
    const known = allData.find(r => r.sub_section === sub && r.section && r.section !== r.sub_section);
    if (known) return known.section;
    const n = (String(sub).match(/(\d+)/) || [])[1];
    return n ? `SECTION ${n}` : sub;
  }

  const TABS = [
    { key: 'dashboard', label: 'Dashboard' },
    { key: 'trend',     label: 'Trend' },
    { key: 'enter',     label: 'Enter Progress', dot: '#f59e0b' },
    { key: 'settings',  label: 'Settings' },
  ];

  return (
    <Page>
      <PageHeader title="Construction Progress"
        subtitle="Monthly reporting, on the same projects and sections as the rest of the app">
        <Tabs tabs={TABS} active={tab} onChange={setTab} />
      </PageHeader>

        {/* ══════ DASHBOARD ══════ */}
        {tab === 'dashboard' && (
          <div className="space-y-5">
            {/* Filter bar */}
            <Toolbar
              right={<span className="text-[12px] tabular-nums" style={{ color: C.muted }}>
                {dashData.length} activities · {projectNames.length} projects
              </span>}>
              <span className="text-[11px] font-medium uppercase tracking-[0.08em] mr-1" style={{ color: C.faint }}>Filters</span>
              <select value={selProject} onChange={e => { setSelProject(e.target.value); setSelSubs([]); }}
                className={selectCls}>
                <option value="">All Projects</option>
                {projectNames.map(p => <option key={p} value={p}>{p}</option>)}
              </select>
              <MultiSelectDropdown label="Sub-sections" groups={subGroups}
                selected={selSubs} onChange={setSelSubs}
                emptyText="No sub-sections for this project." />
              <select value={selPeriod} onChange={e => setSelPeriod(e.target.value)} className={selectCls}>
                <option value="">All Periods (latest)</option>
                {periods.map(p => <option key={p} value={p}>{fmtPeriod(p)}</option>)}
              </select>
              {(selPeriod || selProject || selSubs.length > 0) && (
                <Btn tone="danger" onClick={() => { setSelPeriod(''); setSelProject(''); setSelSubs([]); }}>Clear</Btn>
              )}
            </Toolbar>

            {/* KPI summary */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              <Stat label="Overall Progress"   value={filledAll.length ? `${overallAvg}%` : null}
                tone={overallAvg >= COMPLETE_PCT ? 'green' : 'navy'}  icon={ICON.chart}
                sub={selPeriod ? fmtPeriod(selPeriod) : 'Latest return per section'} />
              <Stat label="Activities Tracked" value={dashData.length}    tone="navy"  icon={ICON.cube}
                sub="Component × sub-section rows" />
              {/* Green has to be earned. With no returns in yet this tile is a
                  zero, and a green tick over a zero on a screen whose other
                  figures are a dash reads as an all-clear for work nobody has
                  reported on. Closing sections out is the good outcome; none
                  closed out is simply nothing to judge. */}
              <Stat label="Completed"          value={completedCount}     icon={ICON.check}
                tone={completedCount > 0 ? 'green' : 'navy'}
                sub="Reported at 100%" />
              <Stat label="In Progress"        value={inProgressCount}    tone="navy"  icon={ICON.briefcase}
                sub="Started but not finished" />
            </div>

            {loading && <div className="text-center py-14 text-[13px] text-[#74777C]">Loading…</div>}

            {/* One matrix per project */}
            {projectNames.map(project => {
              const projData = dashData.filter(r => r.project === project);
              if (projData.length === 0) return null;

              const projSubSections = [...new Set(projData.map(r => r.sub_section))].filter(Boolean).sort(bySectionOrder);
              const projComponents  = COMPONENTS.map(c => c.name).filter(n => projData.some(r => r.component === n));
              const projSections    = [...new Set(projData.map(r => r.section))].filter(Boolean).sort(bySectionOrder);

              const filled = projData.filter(r => r.pct_progress !== null);
              const projAvg = filled.length ? Math.round(filled.reduce((s,r) => s + Number(r.pct_progress), 0) / filled.length) : 0;

              function getCell(comp, sub) {
                const matches = projData.filter(r => r.component === comp && r.sub_section === sub);
                if (!matches.length) return null;
                return matches.sort((a,b) => (b.reporting_period||'') > (a.reporting_period||'') ? 1 : -1)[0];
              }

              return (
                <div key={project} className="rounded-xl border border-[#ebdcc0] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04),0_1px_3px_rgba(16,24,40,0.06)] overflow-hidden">
                  {/* Project header strip */}
                  <div className="flex items-center justify-between px-6 py-4" style={{ background: C.navy }}>
                    <div className="flex items-center gap-3">
                      <span className="text-white font-semibold text-[15px] tracking-[-0.01em]">{project}</span>
                      <span className="text-[12px] text-white/55 font-medium tabular-nums">{projSections.length} sections · {projSubSections.length} sub-sections</span>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-white/50">Overall</span>
                      <span className="text-[20px] font-semibold leading-none tracking-[-0.02em] text-white tabular-nums">{projAvg}%</span>
                    </div>
                  </div>

                  {/* Section progress bars */}
                  <div className="px-6 py-5 border-b border-[#ebdcc0]">
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-x-6 gap-y-4">
                      {projSections.map(sec => {
                        const secRows = projData.filter(r => r.section === sec && r.pct_progress !== null);
                        const avg = secRows.length ? Math.round(secRows.reduce((s,r)=>s+Number(r.pct_progress),0)/secRows.length) : 0;
                        return (
                          <div key={sec}>
                            <div className="flex justify-between mb-2">
                              <span className="text-[12px] font-medium text-[#1E1C10] truncate">{sec}</span>
                              <span className="text-[12px] font-semibold ml-1 tabular-nums"
                                style={{ color: avg >= COMPLETE_PCT ? TONE.green.value : C.navy }}>{avg}%</span>
                            </div>
                            <div className="h-2 bg-[#e5dcbf] rounded-full overflow-hidden">
                              <div className={`h-full rounded-full ${pctBar(avg)}`} style={{width:`${avg}%`}} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Progress matrix */}
                  <div className="overflow-x-auto">
                    <table className="min-w-full border-collapse text-[13px]">
                      <thead>
                        <tr className="border-b" style={{ borderColor: '#ebdcc0' }}>
                          <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-[0.06em] sticky left-0 min-w-[220px]" style={{ background: C.sand, color: C.muted }}>Component</th>
                          {projSubSections.map(sub => (
                            <th key={sub} className="px-2 py-2.5 text-center text-[11px] font-semibold uppercase tracking-[0.06em] min-w-[78px] whitespace-nowrap" style={{ background: C.sand, color: C.muted }}>{sub}</th>
                          ))}
                          <th className="px-2 py-2.5 text-center text-[11px] font-semibold uppercase tracking-[0.06em] min-w-[70px]" style={{ background: C.sand2, color: C.ink }}>Avg</th>
                        </tr>
                      </thead>
                      <tbody>
                        {projComponents.map((comp, ci) => {
                          const cells = projSubSections.map(sub => getCell(comp, sub));
                          const filledC = cells.filter(c => c && c.pct_progress !== null);
                          const avg = filledC.length ? Math.round(filledC.reduce((s,c)=>s+Number(c.pct_progress),0)/filledC.length) : null;
                          return (
                            <tr key={comp} className={`border-b border-[#e5dcbf] ${ci%2===0?'bg-white':'bg-[#efe8d5]'} hover:bg-[#faf3e0] transition-colors`}>
                              <td className="px-4 py-2.5 sticky left-0 bg-inherit border-r border-[#e5dcbf] text-[12px] font-medium text-[#1E1C10]"><CompLabel name={comp} /></td>
                              {projSubSections.map(sub => {
                                const cell = getCell(comp, sub);
                                const pct = cell?.pct_progress;
                                return (
                                  <td key={sub} className="px-1 py-1.5 text-center">
                                    {pct === null || pct === undefined
                                      ? <span className="text-[#d9ccb2] text-[12px]">—</span>
                                      : <div className={`mx-1 py-1.5 rounded-md text-[12px] font-semibold tabular-nums ${pctBg(pct)}`}>{Number(pct)}%</div>
                                    }
                                  </td>
                                );
                              })}
                              <td className="px-1 py-1.5 text-center bg-[#faf3e0]">
                                {avg !== null && <div className={`mx-1 py-1.5 rounded-md text-[12px] font-semibold tabular-nums ${pctBg(avg)}`}>{avg}%</div>}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {/* Legend */}
                  <div className="px-6 py-3.5 border-t border-[#ebdcc0] bg-[#efe8d5] flex flex-wrap gap-2 items-center">
                    <span className="text-[11px] font-medium text-[#8c826e] uppercase tracking-[0.08em] mr-1">Legend</span>
                    {[['0-24%', pctBg(0)], ['25-49%', pctBg(25)], ['50-74%', pctBg(50)], ['75-99%', pctBg(75)], ['Complete (100%)', pctBg(COMPLETE_PCT)], ['Not reported', pctBg(null)]].map(([l,c])=>(
                      <div key={l} className={`px-2.5 py-0.5 rounded-md text-[11px] font-medium tabular-nums ${c}`}>{l}</div>
                    ))}
                  </div>
                </div>
              );
            })}

            {!loading && dashData.length === 0 && (
              <div className="text-center py-14 text-[13px] text-[#74777C] bg-white rounded-xl border border-[#ebdcc0] shadow-[0_1px_2px_rgba(16,24,40,0.04),0_1px_3px_rgba(16,24,40,0.06)]">
                No data for the selected filters. Use <strong>Enter Progress</strong> to add monthly data.
              </div>
            )}
          </div>
        )}

        {/* ══════ TREND ══════ */}
        {tab === 'trend' && (
          <div className="space-y-8">
            {projectNames.map((project, pi) => {
              const projBase = allData.filter(r => r.project === project);
              if (!projBase.length) return null;

              const projPeriods = [...new Set(projBase.map(r => r.reporting_period))].filter(Boolean).sort();

              // Carry-forward model. The project's scope is fixed: every
              // sub-section × component that ever reported is in the
              // denominator from month one, at 0% until its first report,
              // then keeps its last reported value through months without a
              // return. Averaging only what reported that month makes the
              // curve dive whenever a new section starts or a month is
              // skipped, which reads as progress going backwards.
              const keyMeta = {};
              const rawByKey = {};
              projBase.forEach(r => {
                if (r.pct_progress === null || !r.reporting_period) return;
                const k = `${r.sub_section}||${r.component}`;
                keyMeta[k] = { section: r.section, component: r.component };
                (rawByKey[k] = rawByKey[k] || {})[r.reporting_period] = Number(r.pct_progress);
              });
              const carried = {};
              Object.entries(rawByKey).forEach(([k, vals]) => {
                let cur = 0;
                carried[k] = {};
                projPeriods.forEach(p => {
                  if (vals[p] !== undefined) cur = vals[p];
                  carried[k][p] = cur;
                });
              });
              const carryKeys = Object.keys(carried);
              const avgOf = (p, pred) => {
                const sel = carryKeys.filter(pred);
                if (!sel.length) return null;
                return Math.round(sel.reduce((s, k) => s + carried[k][p], 0) / sel.length);
              };

              const projSummary = projPeriods.map(p => ({ period: fmtPeriod(p), avg: avgOf(p, () => true) ?? 0 }));
              const projTrendData = projPeriods.map(p => {
                const entry = { period: fmtPeriod(p) };
                COMPONENTS.forEach(({ name }) => {
                  const v = avgOf(p, k => keyMeta[k].component === name);
                  if (v !== null) entry[name] = v;
                });
                return entry;
              });
              const projSections = [...new Set(projBase.map(r => r.section))].filter(Boolean).sort(bySectionOrder);
              const projSectionTrend = projPeriods.map(p => {
                const entry = { period: fmtPeriod(p) };
                projSections.forEach(sec => {
                  const v = avgOf(p, k => keyMeta[k].section === sec);
                  if (v !== null) entry[sec] = v;
                });
                return entry;
              });
              const PROJ_COLORS = ['#152238','#2a9d8f','#e63946','#8338ec'];
              const headerColor = PROJ_COLORS[pi % PROJ_COLORS.length];

              return (
                <div key={project} className="space-y-5">
                  {/* Project header */}
                  <div className="flex items-center gap-3">
                    <div className="h-px flex-1 bg-[#ebdcc0]" />
                    <span className="px-3.5 py-1 rounded-full text-[11px] font-semibold text-white uppercase tracking-[0.08em]" style={{background: headerColor}}>{project}</span>
                    <div className="h-px flex-1 bg-[#ebdcc0]" />
                  </div>

                  {/* Bar chart */}
                  <div className="rounded-xl border border-[#ebdcc0] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04),0_1px_3px_rgba(16,24,40,0.06)] p-6">
                    <p className="text-[11px] font-semibold text-[#74777C] uppercase tracking-[0.08em] mb-4">Overall Average Progress by Month</p>
                    <ResponsiveContainer width="100%" height={160}>
                      <BarChart data={projSummary} barSize={36}>
                        <XAxis dataKey="period" tick={{fontSize:11,fill:'#74777C'}} />
                        <YAxis domain={[0,100]} tickFormatter={v=>`${v}%`} tick={{fontSize:11,fill:'#74777C'}} />
                        <Tooltip formatter={v=>[`${v}%`,'Avg Progress']} />
                        <Bar dataKey="avg" fill={headerColor} radius={[6,6,0,0]} label={{position:'top',fontSize:11,fontWeight:700,fill:headerColor}} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  {/* How each section of this project has moved, month by
                      month. This is the question the monthly report answers:
                      which stretch of the road is advancing and which is not. */}
                  <div className="rounded-xl border border-[#ebdcc0] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04),0_1px_3px_rgba(16,24,40,0.06)] p-6">
                    <div className="flex items-baseline justify-between gap-3 mb-4 flex-wrap">
                      <p className="text-[11px] font-semibold text-[#74777C] uppercase tracking-[0.08em]">Progress Trend per Section</p>
                      <p className="text-[12px] text-[#74777C] tabular-nums">
                        {projSections.length} section{projSections.length !== 1 ? 's' : ''} · {projPeriods.length} month{projPeriods.length !== 1 ? 's' : ''}
                      </p>
                    </div>
                    <p className="text-[12px] leading-relaxed text-[#8c826e] -mt-2 mb-4">
                      Sections count from 0% before they start and keep their last reported value in months without a return — curves only move when reported work moves.
                    </p>
                    {projSections.length === 0 || projPeriods.length < 2 ? (
                      <p className="text-[13px] text-[#74777C] py-10 text-center">
                        Needs at least two monthly returns to show a trend.
                      </p>
                    ) : (
                      <>
                        <ResponsiveContainer width="100%" height={300}>
                          <LineChart data={projSectionTrend} margin={{left:10,right:20,top:5,bottom:5}}>
                            <XAxis dataKey="period" tick={{fontSize:11,fill:'#74777C'}} />
                            <YAxis domain={[0,100]} tickFormatter={v=>`${v}%`} tick={{fontSize:11,fill:'#74777C'}} />
                            <Tooltip formatter={(v,name)=>[`${v}%`,name]} />
                            <Legend wrapperStyle={{fontSize:11,color:'#1E1C10'}} formatter={(value) => <CompLabel name={value} />} />
                            {projSections.map((sec,i) => (
                              <Line key={sec} type="linear" dataKey={sec} stroke={COLORS[i%COLORS.length]}
                                strokeWidth={2.5} dot={{r:3}} connectNulls />
                            ))}
                          </LineChart>
                        </ResponsiveContainer>

                        {/* Movement over the whole period, so a flat section
                            is obvious without reading the lines. */}
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 mt-5 pt-5 border-t border-[#e5dcbf]">
                          {projSections.map((sec,i) => {
                            const series = projSectionTrend.map(d => d[sec]).filter(v => v !== undefined);
                            if (!series.length) return null;
                            const first = series[0], last = series[series.length-1];
                            const delta = last - first;
                            return (
                              <div key={sec} className="rounded-lg border border-[#ebdcc0] bg-[#efe8d5] px-4 py-3.5">
                                <p className="text-[11px] font-semibold truncate" style={{color: COLORS[i%COLORS.length]}}>{sec}</p>
                                <p className="text-[20px] font-semibold text-[#1E1C10] leading-none tracking-[-0.02em] tabular-nums mt-2">{last}%</p>
                                {/* Amber means stalled, which is a judgement
                                    about movement -- so it needs two returns to
                                    compare. A section with a single return has
                                    a delta of zero because nothing could be
                                    measured, not because nothing moved. */}
                                <p className="text-[11px] font-medium tabular-nums mt-1.5"
                                  style={{ color: delta > 0 ? TONE.green.value
                                    : delta < 0 ? TONE.red.value
                                    : series.length >= MIN_TREND_POINTS && last < COMPLETE_PCT ? TONE.amber.value
                                    : C.faint }}>
                                  {delta > 0 ? `+${delta}` : delta} pts since {projSectionTrend[0]?.period}
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </div>

                  {/* Line chart per component */}
                  <div className="rounded-xl border border-[#ebdcc0] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04),0_1px_3px_rgba(16,24,40,0.06)] p-6">
                    <p className="text-[11px] font-semibold text-[#74777C] uppercase tracking-[0.08em] mb-1.5">Progress Trend per Component</p>
                    <p className="text-[12px] leading-relaxed text-[#8c826e] mb-4">
                      Average over the whole project scope: sections that have not started a component yet count as 0%, so a curve rises as work advances instead of dipping when a new section joins.
                    </p>
                    <ResponsiveContainer width="100%" height={320}>
                      <LineChart data={projTrendData} margin={{left:10,right:20,top:5,bottom:5}}>
                        <XAxis dataKey="period" tick={{fontSize:11,fill:'#74777C'}} />
                        <YAxis domain={[0,100]} tickFormatter={v=>`${v}%`} tick={{fontSize:11,fill:'#74777C'}} />
                        <Tooltip formatter={(v,name)=>[`${v}%`,name]} />
                        <Legend wrapperStyle={{fontSize:11,color:'#1E1C10'}} />
                        {COMPONENTS.map(({name},i) => (
                          <Line key={name} type="linear" dataKey={name} stroke={COLORS[i%COLORS.length]}
                            strokeWidth={2} dot={{r:3}} connectNulls />
                        ))}
                      </LineChart>
                    </ResponsiveContainer>
                  </div>

                  {/* Monthly snapshot table */}
                  <div className="rounded-xl border border-[#ebdcc0] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04),0_1px_3px_rgba(16,24,40,0.06)] overflow-hidden">
                    <div className="px-6 py-4 border-b border-[#ebdcc0]">
                      <p className="text-[11px] font-semibold text-[#74777C] uppercase tracking-[0.08em]">Monthly Snapshot — Average by Section</p>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="min-w-full text-[13px] border-collapse">
                        <thead>
                          <tr className="border-b border-[#ebdcc0] bg-[#faf3e0] text-left">
                            <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#74777C]">Section</th>
                            {projPeriods.map(p => <th key={p} className="px-4 py-2.5 text-center text-[11px] font-semibold uppercase tracking-[0.06em] text-[#74777C] whitespace-nowrap tabular-nums">{fmtPeriod(p)}</th>)}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#e5dcbf]">
                          {projSections.map(sec => (
                            <tr key={sec} className="transition hover:bg-[#efe8d5]">
                              <td className="px-4 py-3 text-[13px] font-medium text-[#1E1C10]">{sec}</td>
                              {projPeriods.map((p, pIdx) => {
                                const avg = projSectionTrend[pIdx]?.[sec];
                                return (
                                  <td key={p} className="px-4 py-3 text-center">
                                    {avg === undefined ? <span className="text-[#d9ccb2]">—</span> : (
                                      <span className={`inline-block px-2.5 py-0.5 rounded-full text-[11.5px] font-medium tabular-nums ${pctBg(avg)}`}>{avg}%</span>
                                    )}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ══════ ENTER PROGRESS ══════ */}
        {tab === 'enter' && (
          <div className="space-y-5">
            <div className="rounded-xl border border-[#ebdcc0] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04),0_1px_3px_rgba(16,24,40,0.06)] p-6">
              <p className="text-[11px] font-semibold text-[#74777C] uppercase tracking-[0.08em] mb-5">Monthly Data Entry</p>
              <div className="flex flex-wrap gap-4 items-end">
                <div>
                  <label className="block text-[11px] font-medium uppercase tracking-[0.08em] text-[#8c826e] mb-1.5">Reporting Period *</label>
                  <input type="month" value={epPeriod ? epPeriod.slice(0,7) : ''}
                    onChange={e => setEpPeriod(e.target.value ? e.target.value + '-01' : '')}
                    className="rounded-lg border border-[#d9ccb2] bg-white px-3 py-2 text-[13px] text-[#1E1C10] tabular-nums shadow-sm placeholder:text-[#8c826e] focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10" />
                </div>
                <div>
                  <label className="block text-[11px] font-medium uppercase tracking-[0.08em] text-[#8c826e] mb-1.5">Project</label>
                  <select value={epProject} onChange={e => setEpProject(e.target.value)}
                    className={selectCls}>
                    {projectNames.map(p => <option key={p} value={p}>{p}</option>)}
                  </select>
                </div>
                <div className="text-[12px] text-[#74777C] self-end pb-2">Enter % progress (0–100) for each component × sub-section</div>
              </div>
            </div>

            {epPeriod && (
              <div className="rounded-xl border border-[#ebdcc0] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04),0_1px_3px_rgba(16,24,40,0.06)] overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="min-w-full text-[13px] border-collapse">
                    <thead>
                      <tr className="border-b border-[#ebdcc0] bg-[#faf3e0] text-left">
                        <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#74777C] sticky left-0 bg-[#faf3e0] min-w-[220px]">Component</th>
                        {epSubSections.map(sub => (
                          <th key={sub} className="px-2 py-2.5 text-center text-[11px] font-semibold uppercase tracking-[0.06em] text-[#74777C] min-w-[72px]">{sub}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {COMPONENTS.map(({ name }, ci) => (
                        <tr key={name} className={`border-b border-[#e5dcbf] ${ci%2===0?'bg-white':'bg-[#efe8d5]'}`}>
                          <td className="px-4 py-2 sticky left-0 bg-inherit border-r border-[#e5dcbf] text-[12px] font-medium text-[#1E1C10]"><CompLabel name={name} /></td>
                          {epSubSections.map(sub => {
                            const k = `${sub}||${name}`;
                            const val = epGrid[k] || { pct: '', remarks: '' };
                            const pct = val.pct;
                            return (
                              <td key={sub} className="px-1.5 py-1.5 text-center">
                                <input
                                  type="number" min="0" max="100"
                                  value={pct === null || pct === undefined ? '' : pct}
                                  onChange={e => setEpGrid(g => ({...g, [k]: {...(g[k]||{}), pct: e.target.value === '' ? '' : Number(e.target.value)}}))}
                                  placeholder="—"
                                  className={`w-14 text-center text-[12px] font-semibold tabular-nums py-1.5 rounded-lg border shadow-sm focus:outline-none focus:border-[#152238] focus:ring-2 focus:ring-[#152238]/10 ${pct !== '' && pct !== null && pct !== undefined ? pctBg(pct) + ' border-transparent' : 'border-[#d9ccb2] text-[#1E1C10] placeholder:text-[#8c826e]'}`}
                                />
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="px-6 py-4 border-t border-[#ebdcc0] bg-[#efe8d5] flex items-center gap-4">
                  <button onClick={saveProgress} disabled={epSaving}
                    className="rounded-lg bg-[#152238] px-3.5 py-2 text-[13px] font-semibold text-white shadow-sm transition hover:bg-[#1d2e49] disabled:opacity-50">
                    {epSaving ? 'Saving…' : '✓ Save Progress Report'}
                  </button>
                  {epMsg && <span className={`text-[13px] font-medium ${epMsg.startsWith('✓') ? 'text-[#10b981]' : 'text-[#dc2626]'}`}>{epMsg}</span>}
                </div>
              </div>
            )}

            {!epPeriod && (
              <div className="text-center py-14 text-[13px] text-[#74777C] bg-white rounded-xl border border-[#ebdcc0] shadow-[0_1px_2px_rgba(16,24,40,0.04),0_1px_3px_rgba(16,24,40,0.06)]">
                Select a reporting period above to start entering data.
              </div>
            )}
          </div>
        )}

        {/* ══════ SETTINGS ══════ */}
        {tab === 'settings' && (
          <div className="space-y-5">
            <div className="rounded-xl bg-[#152238] p-6 text-white shadow-[0_1px_2px_rgba(16,24,40,0.04),0_1px_3px_rgba(16,24,40,0.06)]">
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-white/50 mb-4">Ideas to make this more efficient</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {[
                  ['Excel Upload', 'Drop a monthly report file → auto-imports all data without running scripts'],
                  ['Target vs Actual', 'Add a planned % per activity per month to compare against real progress'],
                  ['Delay Alerts', 'Flag activities where actual progress is more than 10% below target'],
                  ['PM Submission Reminders', 'Email Placide automatically on the 1st of each month to fill in progress'],
                  ['PDF Report Export', 'One-click export of the progress matrix as a PDF report for EBID-ECOWAS'],
                  ['S-Curve', 'Plot cumulative planned vs actual progress over the project lifetime'],
                ].map(([title, desc]) => (
                  <div key={title} className="rounded-lg bg-white/5 ring-1 ring-inset ring-white/10 p-4">
                    <p className="text-[13px] font-semibold">{title}</p>
                    <p className="text-[12px] text-white/60 mt-1.5 leading-relaxed">{desc}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-[#ebdcc0] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04),0_1px_3px_rgba(16,24,40,0.06)] p-6">
              <p className="text-[11px] font-semibold text-[#74777C] uppercase tracking-[0.08em] mb-5">Add New Sub-Section</p>
              <div className="flex flex-wrap gap-3 items-end">
                <div>
                  <label className="block text-[11px] font-medium uppercase tracking-[0.08em] text-[#8c826e] mb-1.5">Project</label>
                  <input value={newProject} onChange={e => setNewProject(e.target.value)} placeholder="LCCH"
                    className="rounded-lg border border-[#d9ccb2] bg-white px-3 py-2 text-[13px] text-[#1E1C10] shadow-sm w-32 placeholder:text-[#8c826e] focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10" />
                </div>
                <div>
                  <label className="block text-[11px] font-medium uppercase tracking-[0.08em] text-[#8c826e] mb-1.5">Section</label>
                  <input value={newSection} onChange={e => setNewSection(e.target.value)} placeholder="SECTION 10"
                    className="rounded-lg border border-[#d9ccb2] bg-white px-3 py-2 text-[13px] text-[#1E1C10] shadow-sm w-36 placeholder:text-[#8c826e] focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10" />
                </div>
                <div>
                  <label className="block text-[11px] font-medium uppercase tracking-[0.08em] text-[#8c826e] mb-1.5">Sub-Section</label>
                  <input value={newSubSection} onChange={e => setNewSubSection(e.target.value)} placeholder="10A"
                    className="rounded-lg border border-[#d9ccb2] bg-white px-3 py-2 text-[13px] text-[#1E1C10] shadow-sm w-28 placeholder:text-[#8c826e] focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10" />
                </div>
                <button onClick={addSubSection}
                  className="rounded-lg bg-[#152238] px-3.5 py-2 text-[13px] font-semibold text-white shadow-sm transition hover:bg-[#1d2e49]">
                  + Add
                </button>
              </div>
              {settingMsg && <p className={`mt-3 text-[13px] font-medium ${settingMsg.startsWith('✓') ? 'text-[#10b981]' : 'text-[#dc2626]'}`}>{settingMsg}</p>}
            </div>

            <div className="rounded-xl border border-[#ebdcc0] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04),0_1px_3px_rgba(16,24,40,0.06)] p-6">
              <p className="text-[11px] font-semibold text-[#74777C] uppercase tracking-[0.08em] mb-5">Current Structure</p>
              <div className="space-y-4">
                {projectNames.map((proj, pi) => {
                  const subs = registrySubs(proj);
                  const PROJ_COLORS = ['bg-[#152238]','bg-[#2a9d8f]','bg-[#e63946]','bg-[#8338ec]'];
                  const color = PROJ_COLORS[pi % PROJ_COLORS.length];
                  return (
                    <div key={proj} className="border border-[#ebdcc0] rounded-lg overflow-hidden">
                      <div className={`${color} px-4 py-2.5 flex items-center justify-between`}>
                        <span className="text-white text-[13px] font-semibold">{proj}</span>
                        <span className="text-white/60 text-[12px] tabular-nums">{subs.length} sub-section{subs.length !== 1 ? 's' : ''}</span>
                      </div>
                      <div className="px-4 py-3.5 flex flex-wrap gap-2 bg-[#efe8d5]">
                        {subs.length === 0
                          ? <span className="text-[12px] text-[#8c826e] italic">No sub-sections yet</span>
                          : subs.map(s => (
                            <span key={s} className={`px-2.5 py-1 ${color} text-white text-[11.5px] font-medium rounded-md`}>{s}</span>
                          ))
                        }
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
    </Page>
  );
}
