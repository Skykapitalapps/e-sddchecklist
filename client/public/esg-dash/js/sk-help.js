/* Chaque tuile explique son chiffre.
 *
 * Un survol prolonge (450 ms) sur une tuile de compteur ouvre une bulle : ce
 * que le nombre veut dire, puis de quel registre il vient et comment le lire.
 * Les textes vivent ici, dans SK.tileHelp (cle -> {what, from}) : des phrases
 * generiques sans aucune valeur -- le libelle, lui, est lu dans la tuile.
 *
 * La bulle est UN element unique, en position:fixed sous <body>, jamais dans
 * la tuile : aucun tableau defilant ni empilement local ne peut la rogner ou
 * la recouvrir (la lecon du meme bloc cote Construction Progress).
 */
(function () {
  const SK = (window.SK = window.SK || {});

  const HELP = {
    active: {
      what: 'How many people are working on the project in total — direct employees and subcontractor workers counted together.',
      from: 'From the live staff register when connected, else the latest monthly HR snapshot; under a site filter, a site the snapshot does not itemise shows a dash.',
    },
    ambulance: {
      what: 'Checklist items that failed the latest ambulance inspection — emergency kit that should be ready and is not; amber above zero.',
      from: 'From the last reported month\'s medical report, not the whole period; company-wide it uses the report\'s own total, and under a filter only yards actually inspected count.',
    },
    attendance_clocked: {
      what: 'Workers who clocked in on the day of the snapshot, as recorded by the time-clocking system.',
      from: 'From the attendance figures in the monthly HR snapshot; company-wide, withheld under a site filter, and a dash when no attendance data was filed.',
    },
    ca_open: {
      what: 'Agreed fixes arising from incidents, inspections or audits that are still waiting to be completed.',
      from: 'From the site register at the snapshot date, added across the sites in view; a column no site reports shows a dash, not zero.',
    },
    ca_overdue: {
      what: 'Agreed fixes that have gone past their due date without being closed.',
      from: 'From the site register at the snapshot date, added across the sites in view; turns red above zero, and shows a dash when no site reports the column.',
    },
    closed: {
      what: 'Of the grievances received in the selected period, how many have since been resolved and closed.',
      from: 'From the community grievance register (E&S DD Tracker); a dash means nothing is on file for this selection, and the arrow compares the previous period.',
    },
    closure_rate: {
      what: 'The share of grievances received in the period that have already been closed: closed divided by received.',
      from: 'Calculated from the grievance register (E&S DD Tracker); red below the catalogue target shown on the tile, and a dash when the period received none.',
    },
    consultations: {
      what: 'Visits to the site clinics for any reason, illness included — a measure of clinic workload, not of harm.',
      from: 'From approved monthly medical reports; neither direction of change is marked better, and a month with no approved report shows a dash.',
    },
    days_since_lti: {
      what: 'Days since the last lost time injury (LTI) anywhere in the current view; with several sites in view, the lowest count is shown.',
      from: 'From the ERP site register on the snapshot date, counted from the last recorded LTI or from the site start where none is recorded; a dash when neither is known.',
    },
    diesel: {
      what: 'Total litres of diesel burned by site vehicles, plant and generators over the selected period.',
      from: 'From the ESG rows of the weekly HSE reports; a period with nothing reported shows a dash, and the arrow compares the previous window, falling reading as good.',
    },
    dust: {
      what: 'Average airborne dust (particulate matter) measured around the works over the period; lower means cleaner air.',
      from: 'From the weekly HSE reports, averaged only over the weeks that actually reported a dust figure; no readings at all shows a dash.',
    },
    effluent: {
      what: 'Volume of wastewater (effluent) the site discharged over the selected period, in cubic metres.',
      from: 'From the ESG rows of the weekly HSE reports; a period with nothing reported shows a dash, not zero.',
    },
    electricity: {
      what: 'Total grid electricity used over the selected period, in kilowatt-hours (kWh).',
      from: 'From the ESG rows of the weekly HSE reports; a period with nothing reported shows a dash, not zero.',
    },
    emergency_drills: {
      what: 'Practice runs of emergency plans — fire, evacuation, rescue — held during the period.',
      from: 'From the weekly HSE reports, summed over the period; a month with no report shows a dash, and a project or site filter blanks this company-wide figure.',
    },
    env_complaints: {
      what: 'Community complaints received in the period about noise and vibration, or about pollution of air, water or soil.',
      from: 'From the community grievance register in the DD Tracker; a filter reaching no grievances shows a dash, and any count above zero shows amber.',
    },
    escalated: {
      what: 'Open grievances escalated to level 3 or above — senior management, an external mediator or the courts.',
      from: 'From the grievance register (E&S DD Tracker) at the cut-off date; red when above zero, and a dash when nothing is on file for this selection.',
    },
    exceedances: {
      what: 'How many measurements in the latest environmental monitoring campaign fell outside their limit values, above a ceiling or below a floor.',
      from: 'From the DD Tracker monitoring readings: the latest campaign up to the period end, compared with the campaign before; any count above zero turns the tile red.',
    },
    fatalities: {
      what: 'Work-related deaths in the selected period; any number above zero turns the tile red.',
      from: 'The higher of the weekly HSE reports and the monthly clinic reports, so one silent register cannot hide a death; a dash means neither register reported.',
    },
    female_pct: {
      what: 'The share of the whole company workforce recorded as women in the HR gender breakdown.',
      from: 'From the monthly HR snapshot against company headcount; a month with no gender split shows a dash, and a site filter withholds this company-wide share.',
    },
    first_aid_cases: {
      what: 'Minor injuries dealt with by simple first aid on site, needing no professional medical treatment.',
      from: 'From the weekly HSE reports as a company total, not broken down by site; a period where no report carries the figure shows a dash.',
    },
    grade_a: {
      what: 'Grade A incidents — the most serious class — that still have to be notified to the lenders; red above zero.',
      from: 'From the ERP site register on the snapshot date; a dash shows when no site carries the figure, so an empty register never reads as all clear.',
    },
    haz_waste: {
      what: 'Weight of hazardous waste produced over the period, such as oils, fuels and chemicals needing special disposal, in kilograms.',
      from: 'From the ESG rows of the weekly HSE reports; a period with nothing reported shows a dash, not zero.',
    },
    hpi: {
      what: 'Events that could realistically have caused a death or serious injury, even if no one was hurt this time.',
      from: 'From the weekly HSE reports today (the ERP per-site file takes over once connected); a window with no report shows a dash, not zero.',
    },
    hr_exits: {
      what: 'People who left the company during the reported week, resignations and terminations together.',
      from: 'From the weekly figures in the monthly HR snapshot; company-wide, withheld under a site filter, and a dash when the week\'s figure is missing.',
    },
    hr_internal_grievances: {
      what: 'Complaints raised by the company\'s own workers this month, as distinct from grievances raised by outside communities.',
      from: 'From the online worker channel (or the HR report when the channel has no count); it logs no site, so a site filter withholds it; red only when one is flagged urgent.',
    },
    hr_net_change: {
      what: 'New hires minus exits for the reported week: above zero the workforce grew, below zero it shrank.',
      from: 'Worked out from the same weekly figures; a dash if either hires or exits is missing, and withheld under a single-site filter.',
    },
    hr_new_hires: {
      what: 'People who joined the company during the reported week.',
      from: 'From the weekly figures carried in the latest monthly HR snapshot; a company-wide total, withheld under a site filter, and a dash when not reported.',
    },
    hr_transfers: {
      what: 'Staff transferred within the company during the reported week — internal moves, so they count as neither hires nor exits.',
      from: 'From the weekly figures in the monthly HR snapshot; company-wide, withheld under a site filter, and a dash when not reported.',
    },
    hse_reporting: {
      what: 'The share of sites that actually filed their weekly HSE (health, safety and environment) report — how complete the safety picture here is.',
      from: 'From the latest month\'s report: sites filed over sites expected for the week shown; green only at 100%, red below half, amber between; dash when unknown.',
    },
    inspections: {
      what: 'HSE (health, safety and environment) inspections done in the period — planned checks of sites, equipment and work practices.',
      from: 'From monthly safety reports summed over the chosen period; no report shows a dash, and today\'s reports carry no site, so a project or site filter blanks it.',
    },
    leading_total: {
      what: 'All prevention work recorded in the period: trainings, toolbox and pep talks, inspections and emergency drills added into one count.',
      from: 'Adds those five period sums from the weekly HSE reports; blank unless at least one was reported, and the company-wide card is withheld on filtered views.',
    },
    lost_working_days: {
      what: 'Working days lost by injured people while off work recovering, added up over the selected period.',
      from: 'From approved monthly medical reports; a month whose reports omit the figure shows a dash rather than a tidy zero.',
    },
    lti: {
      what: 'LTI: injuries that left someone unable to work their next shift, counted over the selected period.',
      from: 'From the weekly HSE reports today (the ERP per-site file takes over once connected); a window with no report shows a dash, not zero.',
    },
    ltifr: {
      what: 'LTIFR: lost time injuries per 1,000,000 hours worked, so periods and sites of different sizes can be compared fairly.',
      from: 'From the weekly HSE reports; a lone report\'s own printed rate is used as is, otherwise the rate is derived, and with no manhours figure it shows a dash.',
    },
    major_injuries: {
      what: 'Serious injuries treated by the site clinics in the period, as the medical teams classified them.',
      from: 'From approved monthly medical reports only; a month with no approved report shows a dash, not zero.',
    },
    manhours_all_staff: {
      what: 'Total hours worked by all staff, as the monthly report itself defines them — the exposure base used to set injury counts in context.',
      from: 'From the latest monthly HSE report in the period, not a sum; shown as the report states it, even when it disagrees with the Hitech-only figure; dash when absent.',
    },
    manhours_hitech_staff: {
      what: 'Hours worked by Hitech\'s own staff alone, as the monthly report labels them.',
      from: 'From the latest monthly HSE report in the period, not a sum; the report\'s figure can exceed the all-staff total and is shown unreconciled when it does.',
    },
    medical_treatment_cases: {
      what: 'Injuries that needed treatment by a medical professional but did not keep the person off work.',
      from: 'From the weekly HSE reports as a company total, not broken down by site; a period where no report carries the figure shows a dash.',
    },
    near_misses: {
      what: 'Close calls workers reported where nobody was hurt; more reports usually mean better vigilance, not worse safety.',
      from: 'From the weekly HSE reports; the change arrow is deliberately neutral — neither direction is marked good — and a window with no report shows a dash.',
    },
    nigerian_pct: {
      what: 'The share of the whole company workforce recorded as Nigerian nationals rather than expatriate or other non-Nigerian staff.',
      from: 'From the monthly HR snapshot\'s nationality split against company headcount; no split shows a dash, and a site filter withholds this company-wide share.',
    },
    no_division: {
      what: 'Employees whose record names no division of the business; the breakdown charts show them as \'Unassigned\'.',
      from: 'From the register checks in the monthly HR snapshot; amber whenever above zero, withheld under a site filter, and a dash when not reported.',
    },
    noise: {
      what: 'Average noise level measured around the works over the period, in decibels (dB); higher means louder.',
      from: 'From the weekly HSE reports, averaged only over the weeks that actually reported a noise figure; no readings at all shows a dash.',
    },
    nonhaz_waste: {
      what: 'Weight of ordinary, non-hazardous waste produced over the selected period, in kilograms.',
      from: 'From the ESG rows of the weekly HSE reports; a period with nothing reported shows a dash, not zero.',
    },
    occupational_diseases: {
      what: 'Illnesses caused by the work itself — for example from dust, noise or chemicals — recorded in the period; amber above zero.',
      from: 'A company-wide figure from the monthly medical reports; it is withheld under a single-yard or project filter because the reports give no breakdown.',
    },
    open: {
      what: 'Community grievances raised with the project that are still open — logged but not yet resolved — at the dashboard\'s cut-off date.',
      from: 'Snapshot of the community grievance register (E&S DD Tracker); a selection with no grievances on file shows a dash, while a genuine zero shows as 0.',
    },
    open_high_risk: {
      what: 'Incidents graded high-risk whose investigation or fixes are not yet closed out at the snapshot date.',
      from: 'From the site register at the snapshot date, added across the sites in view; turns red above zero, and shows a dash when no site reports the column.',
    },
    overdue: {
      what: 'Open grievances that have gone past their resolution deadline — the cases most in need of attention.',
      from: 'From the grievance register (E&S DD Tracker), checked against each deadline at the cut-off date; red when above zero, a dash when nothing is on file.',
    },
    pep_talks: {
      what: 'Brief encouragement talks on safe behaviour given to workers — lighter than a toolbox talk — counted over the period.',
      from: 'From the weekly HSE reports, summed over the period; a month with no report shows a dash, and a project or site filter blanks this company-wide figure.',
    },
    persons_trained: {
      what: 'Attendance at those trainings: monthly counts are added up, so a person trained in two different months counts twice.',
      from: 'From monthly safety reports summed over the chosen period; no report shows a dash, and today\'s reports carry no site, so a project or site filter blanks it.',
    },
    rap_grievances_open: {
      what: 'Grievances about land, livelihoods or compensation (resettlement-related) that are still open, whatever the date they were received.',
      from: 'From the grievance register (E&S DD Tracker); counts every open case under that heading, turns amber above zero, and shows a dash when nothing is on file.',
    },
    received: {
      what: 'All community grievances received in the selected period, counted by the date each complaint was received.',
      from: 'From the community grievance register (E&S DD Tracker); nothing on file for this selection shows a dash, and the arrow compares the previous period.',
    },
    recorded_injuries: {
      what: 'Everyone the site clinics treated for an injury in the period — minor and major cases together, plus any deaths.',
      from: 'From approved monthly medical reports; it is the clinics\' own ledger, kept separate from the HSE classification, and a dash shows when no report is approved.',
    },
    referrals: {
      what: 'Cases the site clinics could not handle themselves and sent on to a hospital — the more serious end of clinic work.',
      from: 'From approved monthly medical reports; a month with no approved report shows a dash, not zero.',
    },
    reporting_pct: {
      what: 'The share of sites expected to file the weekly HR return that actually sent it — how complete the week\'s workforce figures are.',
      from: 'From the monthly HR snapshot; amber below 100% and red below half — with sites missing, the movement figures are floors, not counts; withheld under a site filter.',
    },
    scope1: {
      what: 'Scope 1: greenhouse gas released directly on site, mainly from burning diesel, in tonnes of CO₂ equivalent (tCO₂e).',
      from: 'Uses the contractor\'s own Scope 1 figure when the HSE report prints one, else diesel litres times the catalogue emission factor; no report shows a dash.',
    },
    scope2: {
      what: 'Scope 2: greenhouse gas caused by the grid electricity the project buys, in tonnes of CO₂ equivalent (tCO₂e).',
      from: 'Worked out as grid kWh from the weekly HSE reports times the grid emission factor in the KPI catalogue; a period with no reports shows a dash.',
    },
    security_grievances: {
      what: 'Community grievances received in the selected period whose recorded subject is security issues.',
      from: 'Counted by date of receipt from the grievance register (E&S DD Tracker); amber when above zero, with a dash when nothing is on file for this selection.',
    },
    subcontractors: {
      what: 'Workers supplied by subcontracting firms, counted within the active workforce rather than on top of it.',
      from: 'From the monthly HR snapshot\'s company-wide figure, or its employment-type split when that is missing; withheld under a single-site filter.',
    },
    toolbox_talks: {
      what: 'Short practical safety briefings given to work crews on site, usually before a task or shift, counted over the period.',
      from: 'From the weekly HSE reports, summed over the period; a month with no report shows a dash, and a project or site filter blanks this company-wide figure.',
    },
    trainings: {
      what: 'Formal safety training sessions run during the period.',
      from: 'From monthly safety reports summed over the chosen period; no report shows a dash, and today\'s reports carry no site, so a project or site filter blanks it.',
    },
    tri: {
      what: 'TRI: total recordable incidents — every work injury beyond simple first aid, counted over the selected period.',
      from: 'From the weekly HSE reports today (the ERP per-site file takes over once connected); a window with no report shows a dash, not zero.',
    },
    trir: {
      what: 'TRIR: total recordable incidents per 200,000 hours worked, roughly what 100 people work in a year.',
      from: 'From the weekly HSE reports; a lone report\'s own printed rate is used as is, otherwise the rate is derived, and with no manhours figure it shows a dash.',
    },
    unmatched_punches: {
      what: 'Clock-ins the system could not link to anyone on the employee register, so it is unclear who they belong to.',
      from: 'From the clocking data in the monthly HR snapshot; amber whenever above zero, company-wide only, and withheld under a single-site filter.',
    },
    unsafe_acts: {
      what: 'Times someone was seen working unsafely and it was written up; a low count can mean little watching rather than safe work, so no colour is applied.',
      from: 'From the weekly HSE reports, summed over the chosen period; a month with no report shows a dash, and a project or site filter blanks this company-wide figure.',
    },
    unsafe_conditions: {
      what: 'Hazardous situations spotted and logged — damaged gear, open edges, poor housekeeping; a low count may just mean nobody looked, so no colour is applied.',
      from: 'From the weekly HSE reports, summed over the chosen period; a month with no report shows a dash, and a project or site filter blanks this company-wide figure.',
    },
    vegetation: {
      what: 'Area of vegetation or natural ground cleared or disturbed by the works over the period, in square metres.',
      from: 'From the ESG rows of the weekly HSE reports; a period with nothing reported shows a dash, not zero.',
    },
    water: {
      what: 'Total water used by the works over the selected period, in cubic metres.',
      from: 'From the ESG rows of the weekly HSE reports (reported in litres, shown as m³); a period with nothing reported shows a dash, not zero.',
    },
  };
  SK.tileHelp = HELP;

  // Les conteneurs qui forment UNE tuile a l ecran. Le plus petit gagne :
  // une pastille .sk-pstat dans le bandeau se decrit elle-meme, pas le pilier
  // entier qui la porte.
  const HOTES = '.sk-pstat, .sk-kpi, .sk-stat, .sk-pillar-row';

  let bulle = null;
  let minuterie = null;
  let hote = null;

  const cleDe = (h) => {
    const porteur = h.matches('[data-where^="key="]') ? h : h.querySelector('[data-where^="key="]');
    const w = porteur && porteur.getAttribute('data-where');
    return w ? w.slice(4) : null;
  };
  const libelleDe = (h) => {
    const l = h.querySelector('.sk-kpi-label, .sk-pillar-kpi, .sk-stat-label, small');
    return l ? l.textContent.trim() : '';
  };

  const cacher = () => {
    clearTimeout(minuterie);
    minuterie = null;
    hote = null;
    if (bulle) { bulle.remove(); bulle = null; }
  };

  const montrer = (h, cle) => {
    const aide = HELP[cle];
    if (!aide) return;
    bulle = document.createElement('div');
    bulle.className = 'sk-tilehelp';
    const titre = document.createElement('b');
    titre.textContent = libelleDe(h) || cle;
    const quoi = document.createElement('p');
    quoi.textContent = aide.what;
    const source = document.createElement('p');
    source.className = 'sk-tilehelp-src';
    source.textContent = aide.from;
    bulle.append(titre, quoi, source);
    document.body.appendChild(bulle);
    const r = h.getBoundingClientRect();
    const larg = bulle.offsetWidth || 300;
    const haut = bulle.offsetHeight || 90;
    const x = Math.max(8, Math.min(r.left, window.innerWidth - larg - 8));
    // Sous la tuile s il y a la place, sinon au-dessus.
    const dessous = r.bottom + 6 + haut <= window.innerHeight - 8;
    bulle.style.left = x + 'px';
    bulle.style.top = (dessous ? r.bottom + 6 : Math.max(8, r.top - 6 - haut)) + 'px';
  };

  document.addEventListener('mouseover', (e) => {
    if (document.documentElement.classList.contains('sk-printing')) return;
    const t = e.target;
    const h = t && t.closest ? t.closest(HOTES) : null;
    if (!h) { cacher(); return; }
    if (h === hote) return;
    cacher();
    const cle = cleDe(h);
    if (!cle || !HELP[cle]) return;
    hote = h;
    minuterie = setTimeout(() => { minuterie = null; montrer(h, cle); }, 450);
  });
  document.addEventListener('mouseout', (e) => {
    if (hote && !(e.relatedTarget && hote.contains(e.relatedTarget))) cacher();
  });
  // Un defilement ou un redimensionnement deplace la tuile sous la bulle :
  // on la ferme plutot que de la laisser flotter au mauvais endroit.
  window.addEventListener('scroll', cacher, true);
  window.addEventListener('resize', cacher);
}());
