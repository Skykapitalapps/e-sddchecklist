/**
 * Builds the grievance report PDF.
 *
 * Page 1 mirrors the dashboard in the app — the same KPI cards and the same
 * two charts — so what a lender reads matches what the team looks at. The
 * charts are drawn as vectors rather than screenshotted, so they stay sharp
 * in print and do not depend on the dashboard being on screen.
 *
 * Loaded on demand, so the PDF machinery is only fetched when a report is
 * actually asked for.
 */

const NAVY  = [26, 60, 94];
const GREY  = [110, 118, 129];
const LIGHT = [243, 245, 248];
const RED   = [220, 38, 38];
const GREEN = [22, 163, 74];
const AMBER = [217, 119, 6];

// The same palette the Nature of Grievances chart uses in the app
const NATURE_COLORS = [
  [139, 69, 19], [26, 26, 26], [65, 105, 225], [218, 165, 32], [178, 34, 34],
  [255, 105, 180], [112, 128, 144], [147, 112, 219], [160, 82, 45], [47, 79, 79], [25, 25, 112],
];

const fmt = d => (d ? new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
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
  level_1_site_team: 'L1 Site Team',
  level_2_project_manager: 'L2 Project Manager',
  level_3_senior_management: 'L3 Senior Mgmt',
  level_4_external_mediator: 'L4 External Mediator',
  level_5_federal_ministry_works: 'L5 Federal Ministry of Works',
};
const ESCALATED_LEVELS = ['level_3_senior_management', 'level_4_external_mediator', 'level_5_federal_ministry_works'];

export async function buildGrievanceReport({ grievances, projectName, sectionNames, from, to, preparedBy }) {
  const { default: jsPDF } = await import('jspdf');
  const { default: autoTable } = await import('jspdf-autotable');

  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const today = new Date().toISOString().slice(0, 10);

  const open      = grievances.filter(g => g.status === 'open');
  const closed    = grievances.filter(g => g.status === 'closed');
  const overdue   = open.filter(g => g.deadline && g.deadline < today);
  const followUp  = grievances.filter(needsFollowUp);
  const escalated = grievances.filter(g =>
    ESCALATED_LEVELS.includes(g.escalation_level));
  const closureRate = grievances.length ? Math.round((closed.length / grievances.length) * 100) : 0;

  // ── header ───────────────────────────────────────────────────────────────
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, W, 78, 'F');
  doc.setTextColor(255, 255, 255).setFont('helvetica', 'bold').setFontSize(19);
  doc.text('Grievance Report', 40, 34);
  doc.setFont('helvetica', 'normal').setFontSize(9.5).setTextColor(200, 215, 235);
  doc.text([projectName || 'All projects', sectionNames?.length ? sectionNames.join(', ') : null]
    .filter(Boolean).join('   •   '), 40, 52);
  const period = from || to ? `${from ? fmt(from) : 'start'} to ${to ? fmt(to) : 'today'}` : 'all records';
  doc.setFontSize(8.5);
  doc.text(`Period: ${period}     Generated: ${fmt(today)}${preparedBy ? `     By: ${preparedBy}` : ''}`, 40, 68);

  // ── KPI cards, as on the dashboard ───────────────────────────────────────
  function kpi(x, y, w, h, label, value, sub, bar, valueColor) {
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(228, 231, 236).setLineWidth(0.7);
    doc.roundedRect(x, y, w, h, 5, 5, 'FD');
    doc.setFillColor(...bar);
    doc.rect(x + 1, y + 1, w - 2, 3, 'F');
    doc.setTextColor(...GREY).setFont('helvetica', 'bold').setFontSize(6.5);
    doc.text(String(label).toUpperCase(), x + 12, y + 20);
    doc.setTextColor(...valueColor).setFontSize(22);
    doc.text(String(value), x + 12, y + 46);
    if (sub) {
      doc.setTextColor(...GREY).setFont('helvetica', 'normal').setFontSize(6.5);
      doc.text(sub, x + 12, y + 60);
    }
  }

  const M = 40, GAP = 11;
  const row1 = [
    ['Total Grievances', grievances.length, 'All Grievances', NAVY, NAVY],
    ['Open Grievances', open.length, 'Awaiting Resolution', RED, RED],
    ['Closed Grievances', closed.length, 'Successfully Resolved', GREEN, GREEN],
    ['Closure Rate (%)', `${closureRate}%`, 'Target: 80%', NAVY, NAVY],
  ];
  const w1 = (W - 2 * M - 3 * GAP) / 4;
  row1.forEach((c, i) => kpi(M + i * (w1 + GAP), 92, w1, 68, ...c));

  const row2 = [
    ['Needs Follow-Up', followUp.length, `Flagged, or untouched ${FOLLOW_UP_DAYS}+ days`, RED, RED],
    ['Overdue Grievances', overdue.length, 'Open, past their deadline', AMBER, AMBER],
    ['Escalated Grievances', escalated.length, 'At L3 or L4 — require attention', AMBER, AMBER],
  ];
  const w2 = (W - 2 * M - 2 * GAP) / 3;
  row2.forEach((c, i) => kpi(M + i * (w2 + GAP), 170, w2, 68, ...c));

  // ── Nature of Grievances — the horizontal bars from the dashboard ────────
  const byNature = {};
  grievances.forEach(g => {
    if (g.nature_of_grievance) byNature[g.nature_of_grievance] = (byNature[g.nature_of_grievance] || 0) + 1;
  });
  const nature = Object.entries(byNature).sort((a, b) => b[1] - a[1]);

  const chartTop = 258;
  const leftW = W * 0.54 - M;
  doc.setTextColor(...NAVY).setFont('helvetica', 'bold').setFontSize(10);
  doc.text('Nature of Grievances', M, chartTop - 10);

  const labelW = 190;
  const barMax = leftW - labelW - 34;
  const maxN = Math.max(1, ...nature.map(n => n[1]));
  const rowH = Math.min(17, Math.max(10.5, (H - chartTop - 60) / Math.max(nature.length, 1)));
  nature.forEach(([name, n], i) => {
    const y = chartTop + i * rowH;
    doc.setTextColor(60, 66, 74).setFont('helvetica', 'normal');
    // Shrink the category name rather than cut it; only truly long ones get clipped.
    let size = 6.8, label = name.replace(/\s+/g, ' ').trim();
    while (size > 5 && doc.setFontSize(size).getTextWidth(label) > labelW - 8) size -= 0.3;
    doc.setFontSize(size);
    while (label.length > 4 && doc.getTextWidth(label) > labelW - 8) label = label.slice(0, -2) + '.';
    doc.text(label, M + labelW - 4, y + rowH * 0.66, { align: 'right' });
    const bw = Math.max(1.5, (n / maxN) * barMax);
    doc.setFillColor(...NATURE_COLORS[i % NATURE_COLORS.length]);
    doc.roundedRect(M + labelW, y + 2.5, bw, rowH - 6, 1.5, 1.5, 'F');
    doc.setTextColor(...GREY).setFont('helvetica', 'bold').setFontSize(6.8);
    doc.text(String(n), M + labelW + bw + 5, y + rowH * 0.66);
  });

  // ── Monthly Trend — total received vs closed, last six months ────────────
  // Same buckets as the dashboard: by date of receipt, over the last six months,
  // with "closed" being those of that month's intake that are now closed.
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

  const rx = W * 0.58, rw = W - rx - M;
  doc.setTextColor(...NAVY).setFont('helvetica', 'bold').setFontSize(10);
  doc.text('Monthly Trend', rx, chartTop - 10);
  const gh = 150, gy = chartTop + gh;
  const maxM = Math.max(1, ...months.map(m => m.total));
  doc.setDrawColor(225, 228, 233).setLineWidth(0.6);
  doc.line(rx, gy, rx + rw, gy);
  const slot = rw / months.length;
  months.forEach((m, i) => {
    const cx = rx + i * slot;
    const bw = Math.min(16, slot / 3.2);
    const th = (m.total / maxM) * (gh - 18);
    const ch = (m.closed / maxM) * (gh - 18);
    doc.setFillColor(...NAVY);
    doc.rect(cx + slot / 2 - bw - 2, gy - th, bw, th, 'F');
    doc.setFillColor(...GREEN);
    doc.rect(cx + slot / 2 + 2, gy - ch, bw, ch, 'F');
    doc.setTextColor(...GREY).setFont('helvetica', 'normal').setFontSize(6.5);
    doc.text(m.label, cx + slot / 2, gy + 12, { align: 'center' });
    if (m.total) {
      doc.setFont('helvetica', 'bold').setTextColor(...NAVY);
      doc.text(String(m.total), cx + slot / 2 - bw / 2 - 2, gy - th - 3, { align: 'center' });
    }
    if (m.closed) {
      doc.setFont('helvetica', 'bold').setTextColor(...GREEN);
      doc.text(String(m.closed), cx + slot / 2 + bw / 2 + 2, gy - ch - 3, { align: 'center' });
    }
  });
  // legend
  doc.setFillColor(...NAVY); doc.rect(rx, gy + 26, 8, 8, 'F');
  doc.setTextColor(...GREY).setFont('helvetica', 'normal').setFontSize(7);
  doc.text('Total', rx + 12, gy + 33);
  doc.setFillColor(...GREEN); doc.rect(rx + 70, gy + 26, 8, 8, 'F');
  doc.text('Closed', rx + 82, gy + 33);

  // ── the lists ────────────────────────────────────────────────────────────
  const section = (heading, rows, head, colStyles) => {
    if (!rows.length) return;
    doc.addPage();
    doc.setTextColor(...NAVY).setFont('helvetica', 'bold').setFontSize(13);
    doc.text(heading, M, 46);
    autoTable(doc, {
      startY: 58,
      head: [head],
      body: rows,
      theme: 'striped',
      styles: { fontSize: 7.5, cellPadding: 4, overflow: 'linebreak', valign: 'top' },
      headStyles: { fillColor: NAVY, textColor: 255, fontStyle: 'bold', fontSize: 7.5 },
      alternateRowStyles: { fillColor: LIGHT },
      columnStyles: colStyles,
      margin: { left: M, right: M },
    });
  };

  section(
    `Open grievances (${open.length})`,
    open.map(g => [
      g.reference_no || '', fmt(g.date_of_receipt), g.community_name || '',
      title(g.nature_of_grievance), title(g.risk_significance),
      ESCALATION[g.escalation_level] || '',
      g.deadline ? fmt(g.deadline) + (g.deadline < today ? '  (LATE)' : '') : '—',
      g.issue_description || '',
    ]),
    ['Ref', 'Received', 'Community', 'Nature', 'Risk', 'Escalation', 'Deadline', 'Issue'],
    { 0: { cellWidth: 52 }, 1: { cellWidth: 62 }, 2: { cellWidth: 90 }, 3: { cellWidth: 90 },
      4: { cellWidth: 42 }, 5: { cellWidth: 78 }, 6: { cellWidth: 70 } },
  );

  section(
    `Closed grievances (${closed.length})`,
    closed.map(g => [
      g.reference_no || '', fmt(g.date_of_receipt), g.community_name || '',
      title(g.nature_of_grievance), g.issue_description || '',
      g.resolving_solution || g.proposed_resolution || '',
      g.closed_at ? fmt(String(g.closed_at).slice(0, 10)) : '—',
    ]),
    ['Ref', 'Received', 'Community', 'Nature', 'Issue', 'How it was resolved', 'Closed'],
    { 0: { cellWidth: 52 }, 1: { cellWidth: 62 }, 2: { cellWidth: 90 }, 3: { cellWidth: 86 }, 6: { cellWidth: 62 } },
  );

  // ── footers ──────────────────────────────────────────────────────────────
  const pages = doc.internal.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal').setFontSize(7.5).setTextColor(...GREY);
    doc.text('Skykapital — E&S Due Diligence Tracker', M, H - 20);
    doc.text(`Page ${p} of ${pages}`, W - M, H - 20, { align: 'right' });
  }

  const slug = [projectName, sectionNames?.length === 1 ? sectionNames[0] : null]
    .filter(Boolean).join('-').replace(/[^a-z0-9]+/gi, '-').toLowerCase();
  doc.save(`grievance-report${slug ? '-' + slug : ''}-${today}.pdf`);
}
