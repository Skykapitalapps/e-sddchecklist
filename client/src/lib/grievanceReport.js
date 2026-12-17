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

// The screen's palette, so the page reads as the dashboard rather than as a
// different document about the same numbers.
const NAVY  = [21, 34, 56];      // #152238
const PAGE  = [249, 250, 251];   // #faf3e0  page background
const SAND  = [249, 250, 251];   // #faf3e0  table header
const LINE  = [228, 231, 236];   // #ebdcc0  card outline
const GREY  = [102, 112, 133];   // #74777C  secondary text
const INK   = [16, 24, 40];      // #1E1C10  heading and body ink
const LIGHT = [242, 244, 247];   // #e5dcbf  inner divider
const RED   = [240, 68, 56];     // #ef4444  red dot
const REDV  = [180, 35, 24];     // #dc2626  red text
const GREEN = [18, 183, 106];    // #10b981  green dot
const GREENV = [2, 122, 72];     // #10b981  green text
const AMBER = [247, 144, 9];     // #f59e0b  amber dot
const AMBRV = [181, 71, 8];      // #d97706  amber text
const BLUE  = [41, 112, 255];    // #2563eb  blue dot
const BLUEV = [23, 92, 211];     // #1d4ed8  blue text

// One fixed colour per category, matching the screen — so a brown bar means
// employment there and here.
const NATURE_COLOR = {
  'Employment-related requests':              [139, 69, 19],
  'Pollution (air, water, soil)':             [30, 30, 30],
  'Compensation concerns':                    [37, 99, 235],
  'Loss or damage to assets/properties':      [217, 119, 6],
  'Community health and safety':              [220, 38, 38],
  'Impact on livelihood':                     [236, 72, 153],
  'Impacts on infrastructure or utilities':   [100, 116, 139],
  'Land acquisition and associated concerns': [139, 92, 246],
  'Damage to cultural heritage':              [160, 82, 45],
  'Security issues':                          [30, 58, 95],
  'Occupational health':                      [31, 41, 55],
  'Governance, structure and management':     [133, 77, 14],
  'Compliance, ethics and transparency':      [129, 140, 248],
  'Noise and vibration':                      [154, 52, 18],
  'Other':                                    [59, 130, 246],
};
const natureColor = name => NATURE_COLOR[name] || GREY;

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

  const M = 34;

  // The ivory page the dashboard sits on, so the white cards read as cards.
  const paintPage = () => { doc.setFillColor(...PAGE); doc.rect(0, 0, W, H, 'F'); };
  paintPage();

  // A white card with a warm outline — the shape used throughout the app.
  const card = (x, y, w, h, stripe) => {
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...LINE).setLineWidth(0.8);
    doc.roundedRect(x, y, w, h, 4, 4, 'FD');
    if (stripe) { doc.setFillColor(...stripe); doc.rect(x + 1, y + 1, w - 2, 2.6, 'F'); }
  };

  // ── header card ──────────────────────────────────────────────────────────
  card(M, M, W - 2 * M, 54);
  doc.setFillColor(...NAVY);
  doc.roundedRect(M + 12, M + 11, 32, 32, 3, 3, 'F');
  doc.setTextColor(255, 255, 255).setFont('helvetica', 'bold').setFontSize(15);
  doc.text('G', M + 28, M + 33, { align: 'center' });

  doc.setTextColor(...NAVY).setFont('helvetica', 'bold').setFontSize(15);
  doc.text('Grievance Tracker', M + 54, M + 24);
  doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(...GREY);
  doc.text([projectName || 'All projects', sectionNames?.length ? sectionNames.join(', ') : null]
    .filter(Boolean).join('  •  '), M + 54, M + 37);

  const period = from || to ? `${from ? fmt(from) : 'start'} to ${to ? fmt(to) : 'today'}` : 'All records';
  doc.setFontSize(7.5).setTextColor(...GREY);
  doc.text(`Period: ${period}`, W - M - 12, M + 22, { align: 'right' });
  doc.text(`Generated ${fmt(today)}${preparedBy ? ` by ${preparedBy}` : ''}`, W - M - 12, M + 34, { align: 'right' });

  // ── KPI cards, as on the dashboard ───────────────────────────────────────
  // Coloured stripe, small caps label, big figure, dot + sub-label.
  function kpi(x, y, w, h, label, value, sub, accent, valueColor) {
    card(x, y, w, h, accent);
    doc.setTextColor(...GREY).setFont('helvetica', 'bold').setFontSize(6);
    doc.text(String(label).toUpperCase(), x + 10, y + 17);
    doc.setTextColor(...valueColor).setFontSize(21);
    doc.text(String(value), x + 10, y + 42);
    if (sub) {
      doc.setFillColor(...accent);
      doc.circle(x + 12, y + 52.5, 1.6, 'F');
      doc.setTextColor(...GREY).setFont('helvetica', 'normal').setFontSize(6);
      doc.text(sub, x + 17, y + 54.5);
    }
  }

  const GAP = 9;
  const y1 = M + 54 + 10;
  const row1 = [
    ['Total Grievances', grievances.length, 'All grievances', NAVY, NAVY],
    ['Open Grievances', open.length, 'Awaiting resolution', RED, REDV],
    ['Closed Grievances', closed.length, 'Successfully resolved', GREEN, GREENV],
    ['Closure Rate (%)', `${closureRate}%`, 'Target: 80%', BLUE, BLUEV],
  ];
  const w1 = (W - 2 * M - 3 * GAP) / 4;
  row1.forEach((c, i) => kpi(M + i * (w1 + GAP), y1, w1, 62, ...c));

  const y2 = y1 + 62 + GAP;
  const row2 = [
    ['Needs Follow-Up', followUp.length, `Flagged, or untouched ${FOLLOW_UP_DAYS}+ days`, RED, REDV],
    ['Overdue Grievances', overdue.length, 'Open, past their deadline', AMBER, AMBRV],
    ['Escalated Grievances', escalated.length, 'At L3 and above', BLUE, BLUEV],
  ];
  const w2 = (W - 2 * M - 2 * GAP) / 3;
  row2.forEach((c, i) => kpi(M + i * (w2 + GAP), y2, w2, 62, ...c));

  // ── Nature of Grievances — its own card, full width, as on the screen ────
  const byNature = {};
  grievances.forEach(g => {
    if (g.nature_of_grievance) byNature[g.nature_of_grievance] = (byNature[g.nature_of_grievance] || 0) + 1;
  });
  const nature = Object.entries(byNature).sort((a, b) => b[1] - a[1]);

  const natTop = y2 + 62 + 14;
  const natH = H - natTop - M - 4;
  card(M, natTop, W - 2 * M, natH);
  doc.setTextColor(...NAVY).setFont('helvetica', 'bold').setFontSize(10.5);
  doc.text('Nature of Grievances', W / 2, natTop + 20, { align: 'center' });

  const labelW = 200;
  const countW = 26;
  const barLeft = M + 14 + labelW + 8;
  const barMax = W - M - 14 - countW - barLeft;
  const maxN = Math.max(1, ...nature.map(n => n[1]));
  // Round the axis up the way the screen does: 15, 30, 45, 60 ...
  const step = maxN <= 20 ? 5 : maxN <= 60 ? 15 : 25;
  const axisTop = Math.ceil(maxN / step) * step;

  const rowsTop = natTop + 32;
  const rowH = Math.min(15, (natH - 54) / Math.max(nature.length, 1));
  nature.forEach(([name, n], i) => {
    const y = rowsTop + i * rowH;
    doc.setTextColor(68, 71, 75).setFont('helvetica', 'normal');
    let size = 7, label = name.replace(/\s+/g, ' ').trim();
    while (size > 5 && doc.setFontSize(size).getTextWidth(label) > labelW) size -= 0.3;
    doc.setFontSize(size);
    while (label.length > 4 && doc.getTextWidth(label) > labelW) label = label.slice(0, -2) + '.';
    doc.text(label, barLeft - 8, y + rowH * 0.68, { align: 'right' });

    const bw = Math.max(1.2, (n / axisTop) * barMax);
    doc.setFillColor(...natureColor(name));
    doc.roundedRect(barLeft, y + 2, bw, Math.max(4, rowH - 5), 1, 1, 'F');
    doc.setTextColor(...GREY).setFont('helvetica', 'bold').setFontSize(7);
    doc.text(String(n), W - M - 14, y + rowH * 0.68, { align: 'right' });
  });

  // axis
  const axisY = rowsTop + nature.length * rowH + 6;
  doc.setDrawColor(196, 198, 203).setLineWidth(0.6);
  doc.line(barLeft, axisY, barLeft + barMax, axisY);
  doc.setTextColor(...GREY).setFont('helvetica', 'normal').setFontSize(6.5);
  for (let v = 0; v <= axisTop; v += step) {
    doc.text(String(v), barLeft + (v / axisTop) * barMax, axisY + 9, { align: 'center' });
  }

  // ── Monthly Trend — its own page-2 card, with room to breathe ────────────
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

  doc.addPage();
  paintPage();
  const trH = 200;
  card(M, M, W - 2 * M, trH);
  doc.setTextColor(...NAVY).setFont('helvetica', 'bold').setFontSize(10.5);
  doc.text('Monthly Trend', M + 16, M + 22);

  const gy = M + trH - 44;
  const gTop = M + 38;
  const maxM = Math.max(1, ...months.map(m => m.total));
  const axisStep = Math.max(1, Math.ceil(maxM / 4));
  const axisMax = axisStep * 4;

  // gridlines and ticks
  doc.setFontSize(6.5).setFont('helvetica', 'normal');
  for (let v = 0; v <= axisMax; v += axisStep) {
    const yy = gy - (v / axisMax) * (gy - gTop);
    doc.setDrawColor(240, 230, 210).setLineWidth(0.5);
    if (v > 0) doc.line(M + 46, yy, W - M - 16, yy);
    doc.setTextColor(136, 136, 136);
    doc.text(String(v), M + 40, yy + 2, { align: 'right' });
  }
  doc.setDrawColor(...LINE).setLineWidth(0.8);
  doc.line(M + 46, gy, W - M - 16, gy);

  const gw = (W - M - 16) - (M + 46);
  const slot = gw / months.length;
  months.forEach((m, i) => {
    const cx = M + 46 + i * slot + slot / 2;
    const bw = Math.min(18, slot / 3.4);
    const th = (m.total / axisMax) * (gy - gTop);
    const ch = (m.closed / axisMax) * (gy - gTop);
    doc.setFillColor(...NAVY);
    doc.rect(cx - bw - 1.5, gy - th, bw, th, 'F');
    doc.setFillColor(...GREEN);
    doc.rect(cx + 1.5, gy - ch, bw, ch, 'F');
    doc.setTextColor(102, 102, 102).setFont('helvetica', 'normal').setFontSize(7);
    doc.text(m.label, cx, gy + 13, { align: 'center' });
    doc.setFont('helvetica', 'bold').setFontSize(6.5);
    if (m.total)  { doc.setTextColor(...NAVY);  doc.text(String(m.total),  cx - bw / 2 - 1.5, gy - th - 3, { align: 'center' }); }
    if (m.closed) { doc.setTextColor(...GREEN); doc.text(String(m.closed), cx + bw / 2 + 1.5, gy - ch - 3, { align: 'center' }); }
  });
  // legend
  doc.setFillColor(...NAVY); doc.rect(M + 16, M + trH - 24, 8, 8, 'F');
  doc.setTextColor(...GREY).setFont('helvetica', 'normal').setFontSize(7.5);
  doc.text('Received', M + 28, M + trH - 17);
  doc.setFillColor(...GREEN); doc.rect(M + 86, M + trH - 24, 8, 8, 'F');
  doc.text('Closed', M + 98, M + trH - 17);

  // ── the lists ────────────────────────────────────────────────────────────
  const section = (heading, rows, head, colStyles) => {
    if (!rows.length) return;
    doc.addPage();
    autoTable(doc, {
      startY: 54,
      head: [head],
      body: rows,
      theme: 'plain',
      styles: { fontSize: 7.5, cellPadding: 4.5, overflow: 'linebreak', valign: 'top', textColor: INK,
                lineColor: [240, 232, 212], lineWidth: { bottom: 0.5 } },
      headStyles: { fillColor: SAND, textColor: GREY, fontStyle: 'bold', fontSize: 6.8,
                    lineColor: LINE, lineWidth: { bottom: 0.8 } },
      alternateRowStyles: { fillColor: [255, 255, 255] },
      bodyStyles: { fillColor: [255, 255, 255] },
      columnStyles: colStyles,
      // top keeps continuation pages clear of the repeated heading
      margin: { left: M, right: M, top: 54 },
      // Painted before the rows, never after -- doing it afterwards covers
      // the table with a blank ivory rectangle. The heading repeats on every
      // page of the section, which a long list needs anyway.
      willDrawPage: () => {
        paintPage();
        doc.setTextColor(...NAVY).setFont('helvetica', 'bold').setFontSize(12.5);
        doc.text(heading, M, 44);
      },
    });
  };

  section(
    `Open grievances (${open.length})`,
    open.map(g => [
      g.section_ref || g.reference_no || '', fmt(g.date_of_receipt), g.community_name || '',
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
      g.section_ref || g.reference_no || '', fmt(g.date_of_receipt), g.community_name || '',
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
