/**
 * Builds the grievance Excel workbook.
 *
 * Same scope and same figures as the PDF report, but in sheets people can
 * filter and pivot: a Dashboard sheet mirroring the app's dashboard, then the
 * open and closed lists, then every field of every record for anyone who wants
 * to do their own analysis.
 *
 * Loaded on demand so SheetJS is only fetched when an export is asked for.
 */

const fmt = d => (d ? new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '');
const title = s => String(s || '').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());

// Same rule as the dashboard: still open, and either flagged or untouched for
// 14 days. A closed grievance never needs follow-up.
const FOLLOW_UP_DAYS = 14;
const daysSinceActivity = g => {
  const last = Math.max(
    g.created_at ? new Date(g.created_at).getTime() : 0,
    g.updated_at ? new Date(g.updated_at).getTime() : 0,
  );
  return last ? Math.floor((Date.now() - last) / 86400000) : 0;
};
const needsFollowUp = g =>
  g.status === 'open' && (g.follow_up_required || daysSinceActivity(g) >= FOLLOW_UP_DAYS);

const ESCALATION = {
  level_1_site_team: 'L1 — Site Team',
  level_2_project_manager: 'L2 — Project Manager',
  level_3_senior_management: 'L3 — Senior Management',
  level_4_external_mediator: 'L4 — External Mediator',
  level_5_federal_ministry_works: 'L5 — Federal Ministry of Works',
};
const ESCALATED_LEVELS = ['level_3_senior_management', 'level_4_external_mediator', 'level_5_federal_ministry_works'];

export async function buildGrievanceWorkbook({ grievances, projectName, sectionNames, from, to, preparedBy }) {
  const mod = await import('xlsx');
  const XLSX = mod.utils ? mod : mod.default;   // CJS interop: webpack may nest it under default

  const today = new Date().toISOString().slice(0, 10);
  const open      = grievances.filter(g => g.status === 'open');
  const closed    = grievances.filter(g => g.status === 'closed');
  const overdue   = open.filter(g => g.deadline && g.deadline < today);
  const followUp  = grievances.filter(needsFollowUp);
  const escalated = grievances.filter(g =>
    ESCALATED_LEVELS.includes(g.escalation_level));
  const closureRate = grievances.length ? Math.round((closed.length / grievances.length) * 100) : 0;

  const wb = XLSX.utils.book_new();

  const addSheet = (name, rows, widths, opts = {}) => {
    const ws = XLSX.utils.aoa_to_sheet(rows);
    if (widths) ws['!cols'] = widths.map(w => ({ wch: w }));
    // Header filters, so a reviewer can narrow the list without touching the data
    if (opts.filterRow != null && rows.length > opts.filterRow + 1) {
      const ref = XLSX.utils.encode_range({
        s: { r: opts.filterRow, c: 0 },
        e: { r: rows.length - 1, c: widths.length - 1 },
      });
      ws['!autofilter'] = { ref };
    }
    XLSX.utils.book_append_sheet(wb, ws, name);
    return ws;
  };

  // ── Dashboard — the same figures the app shows ───────────────────────────
  const byNature = {};
  grievances.forEach(g => {
    if (g.nature_of_grievance) byNature[g.nature_of_grievance] = (byNature[g.nature_of_grievance] || 0) + 1;
  });
  const nature = Object.entries(byNature).sort((a, b) => b[1] - a[1]);

  // Same buckets as the dashboard: by date of receipt, last six months
  const monthKey = d => d.toLocaleDateString('en-GB', { month: 'short', year: '2-digit' });
  const months = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i);
    months.push({ label: monthKey(d), total: 0, closed: 0 });
  }
  grievances.forEach(g => {
    if (!g.date_of_receipt) return;
    const m = months.find(x => x.label === monthKey(new Date(g.date_of_receipt + 'T00:00:00')));
    if (!m) return;
    m.total++;
    if (g.status === 'closed') m.closed++;
  });

  const scope = [projectName || 'All projects', sectionNames?.length ? sectionNames.join(', ') : null]
    .filter(Boolean).join(' — ');
  const period = from || to ? `${from ? fmt(from) : 'start'} to ${to ? fmt(to) : 'today'}` : 'All records';

  addSheet('Dashboard', [
    ['Grievance Report'],
    ['Scope', scope],
    ['Period', period],
    ['Generated', fmt(today)],
    ['Prepared by', preparedBy || ''],
    [],
    ['SUMMARY'],
    ['Total grievances', grievances.length, 'All grievances'],
    ['Open grievances', open.length, 'Awaiting resolution'],
    ['Closed grievances', closed.length, 'Successfully resolved'],
    ['Closure rate (%)', closureRate, 'Target: 80%'],
    ['Needs follow-up', followUp.length, `Flagged, or untouched ${FOLLOW_UP_DAYS}+ days`],
    ['Overdue grievances', overdue.length, 'Open, past their deadline'],
    ['Escalated grievances', escalated.length, 'At L3 or L4 — require attention'],
    [],
    ['NATURE OF GRIEVANCES'],
    ['Nature', 'Grievances', '% of total'],
    ...nature.map(([name, n]) => [name, n, grievances.length ? Math.round((n / grievances.length) * 100) : 0]),
    [],
    ['MONTHLY TREND'],
    ['Month', 'Total received', 'Of which closed'],
    ...months.map(m => [m.label, m.total, m.closed]),
  ], [38, 16, 30]);

  // ── The lists ────────────────────────────────────────────────────────────
  const listRow = g => [
    g.reference_no || '',
    g.date_of_receipt || '',
    g.project_name || '',
    g.sub_section_name || '',
    g.community_name || '',
    g.nature_of_grievance || '',
    title(g.risk_significance),
    title(g.priority_level),
    ESCALATION[g.escalation_level] || '',
    g.deadline || '',
    g.issue_description || '',
  ];
  const LIST_HEAD = ['Ref', 'Received', 'Project', 'Sub-section', 'Community', 'Nature',
    'Risk', 'Priority', 'Escalation', 'Deadline', 'Issue'];
  const LIST_W = [11, 12, 16, 16, 20, 30, 10, 10, 22, 12, 80];

  addSheet(`Open (${open.length})`, [
    [...LIST_HEAD, 'Overdue', 'Grievance form', 'Proposed resolution', 'Follow-up required', 'Next follow-up'],
    ...open.map(g => [
      ...listRow(g),
      g.deadline && g.deadline < today ? 'YES' : '',
      g.has_grievance_form ? 'On file' : 'MISSING',
      g.proposed_resolution || '',
      g.follow_up_required ? 'Yes' : 'No',
      g.next_follow_up_date || '',
    ]),
  ], [...LIST_W, 9, 15, 60, 18, 14], { filterRow: 0 });

  addSheet(`Closed (${closed.length})`, [
    [...LIST_HEAD, 'How it was resolved', 'Closed on', 'Grievance form', 'Closing form', 'Lesson learned'],
    ...closed.map(g => [
      ...listRow(g),
      g.resolving_solution || g.proposed_resolution || '',
      g.closed_at ? String(g.closed_at).slice(0, 10) : '',
      g.has_grievance_form ? 'On file' : 'MISSING',
      g.has_closing_form ? 'On file' : 'MISSING',
      g.lesson_learned || '',
    ]),
  ], [...LIST_W, 70, 12, 15, 15, 50], { filterRow: 0 });

  // ── Everything, for whoever wants to pivot it themselves ─────────────────
  const ALL_COLS = [
    ['reference_no', 'Ref', 11], ['date_of_receipt', 'Date of receipt', 13],
    ['date_of_registration', 'Date of registration', 16], ['project_name', 'Project', 16],
    ['sub_section_name', 'Sub-section', 16], ['community_name', 'Community', 20],
    ['complaint_relationship', 'Complainant relationship', 20], ['nature_type', 'Nature type', 16],
    ['nature_of_grievance', 'Nature of grievance', 30], ['issue_description', 'Issue description', 80],
    ['risk_significance', 'Risk', 10], ['priority_level', 'Priority', 10],
    ['status', 'Status', 10], ['escalation_level', 'Escalation', 22],
    ['deadline', 'Deadline', 12], ['date_of_acknowledgment', 'Acknowledged', 13],
    ['proposed_resolution', 'Proposed resolution', 60], ['resolving_solution', 'Resolving solution', 60],
    ['closed_at', 'Closed at', 13], ['follow_up_required', 'Follow-up required', 16],
    ['next_follow_up_date', 'Next follow-up', 14], ['pdca', 'PDCA', 14],
    ['lesson_learned', 'Lesson learned', 50], ['submitted_by', 'Submitted by', 16],
  ];
  addSheet(`All grievances (${grievances.length})`, [
    ALL_COLS.map(c => c[1]),
    ...grievances.map(g => ALL_COLS.map(([key]) => {
      const v = g[key];
      if (typeof v === 'boolean') return v ? 'Yes' : 'No';
      if (key === 'closed_at' && v) return String(v).slice(0, 10);
      return v ?? '';
    })),
  ], ALL_COLS.map(c => c[2]), { filterRow: 0 });

  const slug = [projectName, sectionNames?.length === 1 ? sectionNames[0] : null]
    .filter(Boolean).join('-').replace(/[^a-z0-9]+/gi, '-').toLowerCase();
  XLSX.writeFile(wb, `grievances${slug ? '-' + slug : ''}-${today}.xlsx`);
}
