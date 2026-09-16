/**
 * Builds the grievance report PDF.
 *
 * Loaded on demand (dynamic import) so the ~350KB of PDF machinery is only
 * fetched when someone actually asks for a report.
 */

const NAVY = [26, 60, 94];
const GREY = [110, 118, 129];

const fmt = d => (d ? new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
const title = s => String(s || '').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());

const ESCALATION = {
  level_1_site_team: 'L1 Site Team',
  level_2_project_manager: 'L2 Project Manager',
  level_3_senior_management: 'L3 Senior Mgmt',
  level_4_external_mediator: 'L4 External Mediator',
};

export async function buildGrievanceReport({ grievances, projectName, sectionNames, from, to, preparedBy }) {
  const { default: jsPDF } = await import('jspdf');
  const { default: autoTable } = await import('jspdf-autotable');

  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  const today = new Date().toISOString().slice(0, 10);

  const open   = grievances.filter(g => g.status === 'open');
  const closed = grievances.filter(g => g.status === 'closed');
  const overdue = open.filter(g => g.deadline && g.deadline < today);
  const highRisk = grievances.filter(g => g.risk_significance === 'high');
  const escalated = grievances.filter(g =>
    ['level_3_senior_management', 'level_4_external_mediator'].includes(g.escalation_level));
  const closureRate = grievances.length ? Math.round((closed.length / grievances.length) * 100) : 0;

  // ── cover strip ──────────────────────────────────────────────────────────
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, W, 86, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold').setFontSize(20);
  doc.text('Grievance Report', 40, 38);
  doc.setFont('helvetica', 'normal').setFontSize(10);
  doc.setTextColor(200, 215, 235);
  const scope = [projectName || 'All projects', sectionNames?.length ? sectionNames.join(', ') : null]
    .filter(Boolean).join('  •  ');
  doc.text(scope, 40, 58);
  const period = from || to ? `Period: ${from ? fmt(from) : 'start'} to ${to ? fmt(to) : 'today'}` : 'Period: all records';
  doc.text(`${period}   |   Generated ${fmt(today)}${preparedBy ? `   |   ${preparedBy}` : ''}`, 40, 74);

  // ── summary tiles ────────────────────────────────────────────────────────
  const tiles = [
    ['Total', grievances.length, NAVY],
    ['Open', open.length, [200, 60, 60]],
    ['Closed', closed.length, [40, 140, 80]],
    ['Closure rate', `${closureRate}%`, NAVY],
    ['Overdue', overdue.length, [200, 120, 30]],
    ['High risk', highRisk.length, [200, 60, 60]],
    ['Escalated', escalated.length, [200, 120, 30]],
  ];
  const tileW = (W - 80 - 6 * 10) / tiles.length;
  tiles.forEach((t, i) => {
    const x = 40 + i * (tileW + 10);
    doc.setFillColor(248, 249, 251);
    doc.roundedRect(x, 104, tileW, 54, 4, 4, 'F');
    doc.setTextColor(...GREY).setFont('helvetica', 'bold').setFontSize(7);
    doc.text(String(t[0]).toUpperCase(), x + 10, 121);
    doc.setTextColor(...t[2]).setFontSize(18);
    doc.text(String(t[1]), x + 10, 145);
  });

  let y = 180;

  // ── what the grievances are about ────────────────────────────────────────
  const byNature = {};
  grievances.forEach(g => {
    const k = title(g.nature_of_grievance) || 'Unspecified';
    byNature[k] = (byNature[k] || 0) + 1;
  });
  const natureRows = Object.entries(byNature).sort((a, b) => b[1] - a[1])
    .map(([k, n]) => [k, String(n), `${Math.round((n / (grievances.length || 1)) * 100)}%`]);

  if (natureRows.length) {
    doc.setTextColor(...NAVY).setFont('helvetica', 'bold').setFontSize(11);
    doc.text('Nature of grievances', 40, y);
    autoTable(doc, {
      startY: y + 8,
      head: [['Nature', 'Count', 'Share']],
      body: natureRows,
      theme: 'grid',
      styles: { fontSize: 8, cellPadding: 4 },
      headStyles: { fillColor: NAVY, textColor: 255, fontStyle: 'bold' },
      columnStyles: { 1: { halign: 'right', cellWidth: 50 }, 2: { halign: 'right', cellWidth: 50 } },
      margin: { left: 40, right: W / 2 },
    });
    y = doc.lastAutoTable.finalY + 24;
  }

  // ── open ─────────────────────────────────────────────────────────────────
  const section = (heading, rows, head, colStyles) => {
    if (!rows.length) return;
    doc.addPage();
    doc.setTextColor(...NAVY).setFont('helvetica', 'bold').setFontSize(13);
    doc.text(heading, 40, 48);
    autoTable(doc, {
      startY: 60,
      head: [head],
      body: rows,
      theme: 'striped',
      styles: { fontSize: 7.5, cellPadding: 4, overflow: 'linebreak', valign: 'top' },
      headStyles: { fillColor: NAVY, textColor: 255, fontStyle: 'bold', fontSize: 7.5 },
      alternateRowStyles: { fillColor: [248, 249, 251] },
      columnStyles: colStyles,
      margin: { left: 40, right: 40 },
    });
  };

  section(
    `Open grievances (${open.length})`,
    open.map(g => [
      g.reference_no || '',
      fmt(g.date_of_receipt),
      g.community_name || '',
      title(g.nature_of_grievance),
      title(g.risk_significance),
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
      g.reference_no || '',
      fmt(g.date_of_receipt),
      g.community_name || '',
      title(g.nature_of_grievance),
      g.issue_description || '',
      g.resolving_solution || g.proposed_resolution || '',
      g.closed_at ? fmt(String(g.closed_at).slice(0, 10)) : '—',
    ]),
    ['Ref', 'Received', 'Community', 'Nature', 'Issue', 'How it was resolved', 'Closed'],
    { 0: { cellWidth: 52 }, 1: { cellWidth: 62 }, 2: { cellWidth: 90 }, 3: { cellWidth: 86 }, 6: { cellWidth: 62 } },
  );

  // ── page numbers ─────────────────────────────────────────────────────────
  const pages = doc.internal.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal').setFontSize(7.5).setTextColor(...GREY);
    doc.text('Skykapital — E&S Due Diligence Tracker', 40, doc.internal.pageSize.getHeight() - 20);
    doc.text(`Page ${p} of ${pages}`, W - 40, doc.internal.pageSize.getHeight() - 20, { align: 'right' });
  }

  const slug = [projectName, sectionNames?.length === 1 ? sectionNames[0] : null]
    .filter(Boolean).join('-').replace(/[^a-z0-9]+/gi, '-').toLowerCase();
  doc.save(`grievance-report${slug ? '-' + slug : ''}-${today}.pdf`);
}
