/* Skykapital ESG dashboard: shared helpers, generic drawings, filters, tabs and charts. */
(function () {
  const SK = (window.SK = window.SK || {});

  /* ---------------------------------------------------------------- formatting */
  const f0 = d3.format(',.0f'), f1 = d3.format(',.1f'), f2 = d3.format(',.2f');
  const fDay = d3.utcFormat('%-d %b %Y'), fMonth = d3.utcFormat('%b %Y'), fMon = d3.utcFormat('%b %y');
  SK.parseDay = (s) => (s ? new Date(String(s).slice(0, 10) + 'T00:00:00Z') : null);
  SK.parseMonth = (s) => (s ? new Date(String(s).slice(0, 7) + '-01T00:00:00Z') : null);
  const plain = (v, digits) => {               // ASCII minus, so a negative reads the same everywhere
    const s = (digits === 0 ? f0 : digits === 1 ? f1 : f2)(Math.abs(v));
    return v < 0 ? '-' + s : s;
  };
  SK.format = (v, fmt) => {
    if (v === null || v === undefined || v === '' || (typeof v === 'number' && !isFinite(v))) return '—';
    switch (fmt) {
      case 'int': return plain(+v, 0);
      case 'd1': return plain(+v, 1);
      case 'd2': return plain(+v, 2);
      case 'pct0': return plain(+v, 0) + '%';
      case 'pct1': return plain(+v, 1) + '%';
      case 'signed': return (+v > 0 ? '+' : '') + plain(+v, 0);
      case 'date': return fDay(SK.parseDay(v));
      case 'month': return fMonth(SK.parseMonth(v));
      case 'raw': return String(v);
      case 'text': return String(v);
      default: return typeof v === 'number' ? plain(v, Number.isInteger(v) ? 0 : 2) : String(v);
    }
  };
  SK.monthShort = (m) => fMon(SK.parseMonth(m));
  SK.dayShort = (d) => d3.utcFormat('%-d %b')(SK.parseDay(d));
  SK.axisFmt = (v) => (Math.abs(v) >= 1e4 ? d3.format('~s')(v) : d3.format(',~f')(v));
  SK.pctAxis = (v) => d3.format('~f')(v) + '%';

  /* ---------------------------------------------------------------- rows */
  SK.findRow = (rows, where, rowIndex) => {
    if (!Array.isArray(rows)) return undefined;
    if (rowIndex !== undefined && rowIndex !== null && rowIndex !== '') return rows[+rowIndex];
    if (!where) return rows[0];
    const conds = where.split('&').map((p) => {
      const i = p.indexOf('=');
      return [decodeURIComponent(p.slice(0, i)), decodeURIComponent(p.slice(i + 1))];
    });
    return rows.find((r) => conds.every(([k, val]) => r[k] !== null && r[k] !== undefined && String(r[k]) === val));
  };
  SK.rows = (id) => {
    const d = dash.data(id);
    return { status: d.status, rows: d.status === 'ok' && Array.isArray(d.data) ? d.data : [] };
  };

  /* ---------------------------------------------------------------- icons */
  const NS = 'http://www.w3.org/2000/svg';
  SK.icon = (name, cls) => {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'sk-ic' + (cls ? ' ' + cls : ''));
    ((window.SK_ICONS || {})[name] || []).forEach(([tag, attrs]) => {
      const n = document.createElementNS(NS, tag);
      Object.keys(attrs).forEach((k) => n.setAttribute(k, attrs[k]));
      svg.appendChild(n);
    });
    return svg;
  };
  const ICON_MAPS = {
    nature: {
      'Dust & noise': 'wind', 'Land access & compensation': 'map', 'Local employment': 'briefcase', 'Road safety & traffic': 'truck',
      'Water supply & quality': 'droplet', "Workers' conduct": 'useralert', 'Blasting & vibration damage': 'zap',
      'Sexual exploitation, abuse & harassment': 'shield', Other: 'dots',
    },
    ps: { PS1: 'clipboard', PS2: 'hardhat', PS3: 'leaf', PS4: 'home', PS5: 'map', PS6: 'tree', PS7: 'users', PS8: 'landmark' },
    sitetype: { 'Camp & plant': 'home', 'Road section': 'cone', Quarry: 'hardhat', 'Processing plant': 'factory', 'Power plant (construction)': 'zap', 'Grid connection': 'pulse' },
    dept: {
      'Batching plant': 'factory', 'Workshop & maintenance': 'wrench', 'Logistics & stores': 'truck', 'Camp services': 'home', HSE: 'shieldcheck',
      Administration: 'file', Earthworks: 'cone', Paving: 'layers', 'Drainage & structures': 'droplet', 'Plant operators': 'hardhat', 'Survey & QA': 'target',
      'Drilling & blasting': 'zap', 'Loading & hauling': 'truck', 'Crushing & screening': 'factory', 'Dispatch & weighbridge': 'gauge', 'Civil works': 'cone',
      'Mechanical installation': 'wrench', 'Electrical installation': 'zap', 'Site management': 'clipboard', 'Line construction': 'pulse', 'Substation works': 'zap',
    },
  };
  SK.iconFor = (map, value) => {
    if (map === 'param') {
      const v = String(value || '');
      return v.startsWith('Noise') ? 'volume' : v.startsWith('PM') ? 'wind' : v.includes('pH') ? 'droplet' : 'factory';
    }
    const m = ICON_MAPS[map] || {};
    return m[value] || (map === 'ps' ? 'clipboard' : map === 'sitetype' ? 'pin' : map === 'dept' ? 'briefcase' : 'dots');
  };
  SK.palette = ['brown', 'ink', 'blue', 'ochre', 'red', 'pink', 'slate', 'purple', 'teal', 'green', 'orange', 'amber'].map((c) => `var(--sk-${c})`);

  // Colours a card, banner or badge from data: adds sk-t-<tone> to the element named by data-scope (or the parent).
  dash.draw('tone', (el) => {
    const target = el.dataset.scope ? el.closest(el.dataset.scope) : el.parentElement;
    if (!target) return;
    const res = dash.data(el.dataset.source);
    if (res.status === 'loading') return;
    const row = res.status === 'ok' && Array.isArray(res.data) ? SK.findRow(res.data, el.dataset.where) : undefined;
    const raw = row ? row[el.dataset.field] : undefined;
    let tone = 'none';
    if (raw !== undefined && raw !== null && raw !== '') {
      const mode = el.dataset.mode || 'value';
      if (mode === 'badpos') tone = +raw > 0 ? 'bad' : 'ok';
      else if (mode === 'warnpos') tone = +raw > 0 ? 'watch' : 'ok';
      else tone = String(raw).toLowerCase().replace(/[^a-z0-9-]/g, '');
    }
    [...target.classList].filter((c) => c.startsWith('sk-t-')).forEach((c) => target.classList.remove(c));
    target.classList.add('sk-t-' + tone);
  });

  /* ---------------------------------------------------------------- generic drawings */
  // A single value: data-source, data-field, data-where (or data-row) and data-fmt say what to show.
  dash.draw('v', (el) => {
    const res = dash.data(el.dataset.source);
    if (res.status === 'loading') return;
    el.classList.remove('dash-skeleton');
    if (res.status !== 'ok' || !Array.isArray(res.data)) { el.textContent = '—'; return; }
    const row = SK.findRow(res.data, el.dataset.where, el.dataset.row);
    el.textContent = SK.format(row ? row[el.dataset.field] : null, el.dataset.fmt);
  });

  // Shows the sibling [data-value] that matches the field's value and hides the others.
  dash.draw('pick', (el) => {
    const parent = el.parentElement;
    if (!parent) return;
    const res = dash.data(el.dataset.source);
    const row = res.status === 'ok' && Array.isArray(res.data) ? SK.findRow(res.data, el.dataset.where) : undefined;
    const raw = row ? row[el.dataset.field] : undefined;
    let key = null;
    if (res.status === 'ok') {
      if (el.dataset.mode === 'plural') key = +raw === 1 ? 'one' : 'many';
      else if (el.dataset.mode === 'positive') key = +raw > 0 ? 'yes' : 'no';
      else key = raw === null || raw === undefined || raw === '' ? 'none' : String(raw);
    }
    parent.querySelectorAll(':scope > [data-value]').forEach((o) => { o.hidden = o.dataset.value !== key; });
    if (el.dataset.tone) {
      const t = row ? row[el.dataset.tone] : null;
      parent.classList.toggle('sk-good', t === 'good');
      parent.classList.toggle('sk-bad', t === 'bad');
      parent.classList.toggle('sk-neutral', t !== 'good' && t !== 'bad');
    }
  });

  /* ---------------------------------------------------------------- scope: remove what the filter cannot answer

     THE RULE. A card, a stat, a row or a chart that the ACTIVE SCOPE cannot
     answer is not rendered at all while that scope is active. It comes back
     when the scope widens to one it can answer. Not a dash, not a zero, not a
     "company-wide" chip beside a real number -- gone. A reader cannot misread
     a card that is not on the page, and a lender reading the exported PDF
     cannot ask us what the small grey label meant.

     This drawing decides nothing. Every calc in sk-calcs.js stamps `scope_ok`
     on each row it returns -- 'no' when the source behind that row does not
     break down to the selection, 'yes' when it does -- and this reads the
     verdict and takes the card off the page. The judgement stays with the calc
     that knows its own source; see the inventory at the top of sk-calcs.js.

     A CLASS, NEVER `hidden`. This drawing sits ON the card it hides, and
     runDrawing skips anything under `[hidden]` -- closest() matches the
     element itself -- so a card that hid itself with `hidden` could never be
     drawn again and would never come back when the filter widened. The class
     leaves the drawing reachable, so hiding is reversible. It is the rule
     `.sk-plot.is-empty` already follows in css/sk.css, for the same reason.

     Print agrees with the screen for free: `.sk .sk-unscoped` carries
     `display: none !important` OUTSIDE @media print, and nothing in the print
     block puts it back -- the same arrangement as `[hidden]`. A figure removed
     from the screen is removed from the paper.

     Three states, not two:
       loading  leave the card exactly as it is. Un-hiding every card for the
                instant a recompute takes and then hiding them again is a flash
                on the page at every filter change.
       error    SHOW the card. A calc that threw has said nothing about scope,
                and the card's own "Failed to load" state is the honest answer.
                Hiding on error would bury the failure instead of reporting it.
       ok       hide when the row says 'no'; show otherwise. A missing row or a
                missing field SHOWS: a card whose source came back empty is
                answerable-but-empty and keeps its own empty state. "Measured
                and none" and "cannot be broken down" are different facts and
                have to look different.

     A card hidden for another reason is never disturbed: this only ever adds
     and removes its own class and never reads or writes `hidden`. */
  const SCOPE_HIDDEN = 'sk-unscoped';
  // Where the class lands when the attributes are not on the card itself.
  // `article` first, because every KPI tile and every chart card on this page
  // is one; the rest are the containers that are a card without being an
  // article. Last resort is the element itself, so a stray marker hides only
  // what it is on rather than silently taking a panel with it.
  const SCOPE_CARD = '.sk-card, .sk-kpi, .sk-alert, .sk-pillar, .sk-tablebox, .sk-block';
  dash.draw('scopehide', (el) => {
    const id = el.dataset.scopeSource;
    // No source named is not a verdict of 'no'. Render.
    if (!id) return;
    const card = el.closest('article') || el.closest(SCOPE_CARD) || el;
    const res = dash.data(id);
    if (res.status === 'loading') return;
    const row = res.status === 'ok' && Array.isArray(res.data)
      ? SK.findRow(res.data, el.dataset.scopeWhere, el.dataset.scopeRow)
      : undefined;
    const verdict = row ? row[el.dataset.scopeField || 'scope_ok'] : undefined;
    // Only an explicit refusal hides. Undefined, null and 'yes' all render, so
    // a calc nobody has stamped yet can never make a card disappear.
    const refused = verdict === 'no' || verdict === false || verdict === 0;
    card.classList.toggle(SCOPE_HIDDEN, refused);
  });

  /* Dit d ou vient le chiffre que la carte montre.

     Une mention ecrite en dur dans la page ne peut pas etre vraie dans les
     deux cas. "company-wide" est juste tant que rien n est filtre et devient
     un mensonge des qu un chantier est choisi, parce que la carte lit alors
     le registre employes -- une autre source, arretee a une autre date. La
     phrase est donc calculee par le calcul, seul a savoir laquelle des deux
     a repondu, et seulement affichee ici. Par defaut c est le champ
     `scope_note`, que les calculs Effectifs posent sur chaque ligne.

     Lit le champ sur la PREMIERE LIGNE, puis, faute de ligne, sur le TABLEAU
     lui-meme: un calcul dont le registre ne couvre pas la selection rend un
     tableau vide qui porte quand meme son drapeau, et c est precisement ce
     cas qu une carte doit pouvoir nommer plutot que rester muette.

     Ne vide JAMAIS rien. En chargement, en erreur, sans champ a lire ou sur
     une valeur absente, le texte deja dans la page reste tel quel: une carte
     qui perd sa mention en dit moins qu une carte qui garde l ancienne, et
     une source en panne se signale deja par son propre etat. */
  dash.draw('scopesrc', (el) => {
    const id = el.dataset.src || el.dataset.source;
    if (!id) return;
    const res = dash.data(id);
    if (res.status !== 'ok' || !Array.isArray(res.data)) return;
    const field = el.dataset.field || 'scope_note';
    const row = SK.findRow(res.data, el.dataset.where, el.dataset.row);
    const v = row && row[field] !== undefined ? row[field] : res.data[field];
    if (v === null || v === undefined || v === '') return;
    el.textContent = SK.format(v, el.dataset.fmt);
  });

  SK.flagTone = (flag, v, r) => {
    if (!flag || v === null || v === undefined) return null;
    if (flag === 'pos') return +v > 0 ? 'bad' : null;
    if (flag === 'zero') return +v === 0 ? 'bad' : null;
    if (flag === 'status') {
      if (v === 'missing' || v === 'bad' || v === 'mismatch') return 'bad';
      if (v === 'submitted' || v === 'watch' || v === 'processing') return 'warn';
      if (v === 'approved' || v === 'ok' || v === 'completed' || v === 'active') return 'good';
      return null;
    }
    if (flag.startsWith('field:')) {
      const t = r[flag.slice(6)];
      return t === 'bad' ? 'bad' : t === 'watch' ? 'warn' : t === 'ok' ? 'good' : null;
    }
    return null;
  };

  // Table cells: data-kind on the <th> says how a cell looks (ref, title, pill, deadline, bar, count, count0).
  const PILLS = {
    risk: { high: 'red', medium: 'amber', low: 'green' },
    status: { 'In progress': 'blue', 'Not started': 'outline', Complete: 'green', active: 'green', inactive: 'outline', open: 'amber', closed: 'green' },
    report: { approved: 'green', submitted: 'amber', missing: 'red' },
    esc: { 1: 'outline', 2: 'outline', 3: 'blue', 4: 'purple', 5: 'red' },
    ltifr: { ok: 'green', watch: 'amber', bad: 'red' },
  };
  const PILL_ICONS = {
    risk: { high: 'alert', medium: 'info', low: 'check' },
    status: { 'In progress': 'clock', 'Not started': 'dots', Complete: 'check', active: 'check', inactive: 'minus', open: 'clock', closed: 'check' },
    report: { approved: 'check', submitted: 'clock', missing: 'xcircle' },
    esc: { 1: 'megaphone', 2: 'megaphone', 3: 'megaphone', 4: 'megaphone', 5: 'megaphone' },
    ltifr: { ok: 'check', watch: 'alert', bad: 'xcircle' },
  };
  SK.cell = (td, th, r) => {
    const kind = th.dataset.kind || '';
    const val = th.dataset.field ? r[th.dataset.field] : null;
    const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
    if (kind === 'ref') { td.classList.add('sk-ref'); td.textContent = SK.format(val, 'text'); return; }
    if (kind === 'title') {
      const wrap = el('div', 'sk-cell-title');
      const name = th.dataset.iconMap ? SK.iconFor(th.dataset.iconMap, r[th.dataset.iconField || th.dataset.field]) : th.dataset.icon;
      if (name) { const ic = el('span', 'sk-cell-ic'); ic.appendChild(SK.icon(name)); wrap.appendChild(ic); }
      const tx = el('div');
      tx.appendChild(el('div', 'sk-cell-main', SK.format(val, th.dataset.fmt || 'text')));
      if (th.dataset.sub) tx.appendChild(el('div', 'sk-cell-sub', SK.format(r[th.dataset.sub], th.dataset.subFmt || 'text')));
      wrap.appendChild(tx);
      td.appendChild(wrap);
      return;
    }
    if (kind === 'pill') {
      const key = th.dataset.pillField ? r[th.dataset.pillField] : val;
      const color = ((PILLS[th.dataset.pill] || {})[key]) || 'outline';
      const pill = el('span', 'sk-pill sk-pill-' + color);
      const pic = (PILL_ICONS[th.dataset.pill] || {})[key];
      if (pic) pill.appendChild(SK.icon(pic, 'sk-ic-xs'));
      pill.append(SK.format(val, th.dataset.fmt || 'text'));
      td.appendChild(pill);
      return;
    }
    if (kind === 'deadline') {
      const late = r[th.dataset.flagField || 'overdue'] === 'yes';
      const wrap = el('span', 'sk-date' + (late ? ' sk-overdue' : ''));
      wrap.appendChild(SK.icon(late ? 'alert' : 'calendar', 'sk-ic-xs'));
      wrap.append((late ? 'Overdue · ' : '') + SK.format(val, 'date'));
      td.appendChild(wrap);
      return;
    }
    if (kind === 'bar') {
      td.classList.add('sk-num');
      const wrap = el('div', 'sk-cellbar');
      const bar = el('span', 'sk-minibar');
      const fill = el('i');
      // data-bar-field lets the bar be drawn from one field and labelled with
      // another, so a count can be shown at a length relative to the biggest
      // row rather than being read as a percentage.
      const width = th.dataset.barField ? r[th.dataset.barField] : val;
      fill.style.width = Math.max(0, Math.min(100, +width || 0)) + '%';
      if (th.dataset.barTone) fill.classList.add('sk-minibar-' + th.dataset.barTone);
      bar.appendChild(fill);
      wrap.append(el('span', '', SK.format(val, th.dataset.fmt || 'pct1')), bar);
      td.appendChild(wrap);
      return;
    }
    if (kind === 'count' || kind === 'count0') {
      td.classList.add('sk-num');
      const n = +val || 0;
      const alarm = kind === 'count' ? n > 0 : n === 0;
      if (alarm) {
        const pill = el('span', 'sk-pill sk-pill-red');
        pill.append(SK.icon(kind === 'count' ? 'alert' : 'xcircle', 'sk-ic-xs'), SK.format(val, 'int'));
        td.appendChild(pill);
      } else td.appendChild(el('span', 'sk-muted0', SK.format(val, 'int')));
      return;
    }
    td.textContent = SK.format(val, th.dataset.fmt);
    if (th.classList.contains('sk-num')) td.classList.add('sk-num');
    if (th.classList.contains('sk-wrap')) td.classList.add('sk-wrap');
    const tone = SK.flagTone(th.dataset.flag, val, r);
    if (tone) td.classList.add('sk-cell-' + tone);
  };
  dash.draw('tbl', (tbody) => {
    const table = tbody.closest('table');
    if (!table) return;
    const res = dash.data(table.dataset.source);
    if (res.status === 'loading') return;
    const box = table.closest('.sk-tablebox');
    const empty = box ? box.querySelector('.sk-empty') : null;
    const failed = box ? box.querySelector('.sk-failed') : null;
    const ok = res.status === 'ok' && Array.isArray(res.data);
    const all = ok ? res.data : [];
    if (failed) failed.hidden = ok || res.status === 'connect';
    if (empty) empty.hidden = !ok || all.length > 0;
    // A table with a long tail is capped for print, and the cut is stated in
    // a final row rather than the table simply stopping.
    const cap = +(table.dataset.printMax || 0);
    const printing = document.documentElement.classList.contains('sk-printing');
    const rows = cap && printing && all.length > cap ? all.slice(0, cap) : all;
    const cut = all.length - rows.length;
    const keys = (table.dataset.rowKey || '').split(',');
    const ths = [...table.querySelectorAll('thead th')];
    const body = rows.map((r) => {
      const tr = document.createElement('tr');
      tr.dataset.key = keys.map((k) => encodeURIComponent(String(r[k] ?? ''))).join(',');
      ths.forEach((th) => { const td = document.createElement('td'); SK.cell(td, th, r); tr.appendChild(td); });
      return tr;
    });
    if (cut > 0) {
      const tr = document.createElement('tr');
      tr.className = 'sk-cutrow';
      const td = document.createElement('td');
      td.colSpan = ths.length;
      td.textContent = `${cut} more row${cut === 1 ? '' : 's'} not shown in this export \u2014 open the dashboard for the full list.`;
      tr.appendChild(td);
      body.push(tr);
    }
    tbody.replaceChildren(...body);
  });

  /* ---------------------------------------------------------------- filters */
  // What can be filtered on: the ERP's own sites, plus any site the community
  // grievances belong to. Those come from the E&S DD Tracker, which is
  // organised by project and section and does not necessarily cover the same
  // sites as the ERP; without the union a real project could never be picked
  // from these dropdowns. `dd_sites` is simply absent when the page is opened
  // on its own, and then this is the ERP list exactly as before.
  const filterSites = () => {
    const erp = SK.rows('erp_sites');
    const dd = SK.rows('dd_sites');
    const seen = new Set();
    const rows = [];
    [...erp.rows, ...dd.rows].forEach((r) => {
      const key = r.org + '|' + r.site;
      if (seen.has(key)) return;
      seen.add(key);
      rows.push(r);
    });
    return { status: erp.status === 'ok' || dd.status === 'ok' ? 'ok' : erp.status, rows };
  };

  // Le contractant n est PAS une option.
  //
  // Les 65 chantiers portent tous org = "Hitech Construction": choisir cette
  // ligne ne retire rien, et elle occupait le menu a cote des vrais projets.
  // La carte le disait deja de son cote ("owns every yard in this register.
  // This filter narrows nothing on the map"), mais le menu l offrait quand
  // meme. Ne restent que les routes, qui elles separent reellement.
  //
  // Repere par les chantiers qu elles portent, pas par une liste de noms
  // ecrite ici: une liste en dur se serait desynchronisee du registre au
  // premier projet ajoute.
  const CONTRACTOR = 'Hitech Construction';
  // UNE ROUTE, UNE ENTREE.
  //
  // Le menu en affichait QUATRE pour deux routes, parce que trois registres
  // l ecrivent de trois facons et que le menu groupait sur la valeur brute:
  //
  //   registre ERP        project 'LCCH'   project_name 'Lagos-Calabar Coastal Road'
  //   doleances           org     'LCCH'   ... mais org 'Sokoto Badagry' pour l autre
  //   lignes de rollup    org     = le NOM LONG
  //
  // D ou "LCCH" et "Lagos-Calabar Coastal Road" cote a cote, et "Sokoto
  // Badagry" a cote de "Sokoto-Badagry Super Highway". Ce n etait pas qu une
  // laideur: les deux entrees ne rendaient pas la meme chose. Choisir le code
  // court ne trouvait aucun chantier du registre ERP, donc toute section a
  // sous-section unique -- qui n a pas de rollup -- disparaissait du menu
  // Section.
  //
  // C est le NOM LONG qui est emis, parce que lui seul rejoint les deux
  // registres: il est relie au code ERP par la paire (project, project_name),
  // et a l ecriture des doleances par prefixe normalise ("Sokoto Badagry" est
  // un prefixe de "Sokoto-Badagry Super Highway", alors que "SBSH" ne l est
  // pas). Partir du code court aurait laisse Sokoto orphelin.
  const NRM = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]/g, '');

  // Une ligne appartient-elle a la route choisie ?
  //
  // Le menu emet le nom long. Les lignes, elles, l ecrivent de trois facons:
  // le registre ERP met le contractant dans org et la route dans project_name,
  // les doleances mettent le code court ou une forme abregee, les rollups le
  // nom long. Comparer org seul ne rend donc rien pour deux registres sur
  // trois.
  // La table des paires que les registres affirment: 'LCCH' <-> son nom long.
  // Indispensable, car un code court NE PREFIXE PAS son nom long -- "lcch" n a
  // rien de commun avec "lagoscalabarcoastalroad". Seul le registre peut dire
  // que ce sont la meme route. Le prefixe, lui, ne sert qu aux abregements
  // ("Sokoto Badagry" dans "Sokoto-Badagry Super Highway").
  const pairsOf = (rows) => {
    const m = new Map();
    const lier = (a, b) => {
      if (!a || !b) return;
      const x = NRM(a);
      const y = NRM(b);
      if (!x || !y) return;
      if (!m.has(x)) m.set(x, new Set());
      if (!m.has(y)) m.set(y, new Set());
      m.get(x).add(y);
      m.get(y).add(x);
    };
    rows.forEach((r) => {
      lier(r.project, r.project_name);
      lier(r.rollup_project, r.org);
      lier(r.org, r.org_name);
    });
    return m;
  };

  const sameRoad = (r, org, pairs) => {
    if (!org) return true;
    const want = NRM(org);
    if (!want) return true;
    const alias = (pairs && pairs.get(want)) || null;
    return [r.org, r.org_name, r.project, r.project_name, r.rollup_project]
      .some((v) => {
        const h = NRM(v);
        if (!h) return false;
        if (h === want) return true;
        // Ce que le registre lui-meme relie.
        if (alias && alias.has(h)) return true;
        // Et une simple abreviation, dans un sens ou dans l autre. Deux routes
        // distinctes different des le premier mot, donc rien ne se melange.
        return h.startsWith(want) || want.startsWith(h);
      });
  };

  // Exposee : orgOk (sk-calcs) doit relier les memes ecritures que le menu,
  // sinon les registres doleances/suivi/preteurs restent muets sous le filtre
  // Projet pendant que la clinique repond -- la page se contredit.
  SK.roadMatch = { pairsOf, sameRoad };

  const roadsOf = (rows) => {
    // Les paires que le registre ERP affirme: la source la plus sure.
    const longOf = new Map();
    rows.forEach((r) => {
      if (r.project && r.project_name) longOf.set(NRM(r.project), r.project_name);
      if (r.rollup_project && r.org) longOf.set(NRM(r.rollup_project), r.org);
    });
    const canon = (v) => {
      const n = NRM(v);
      if (!n) return null;
      if (longOf.has(n)) return longOf.get(n);
      // Un nom deja long, ou une ecriture abregee qui le prefixe.
      for (const nom of longOf.values()) {
        const h = NRM(nom);
        if (h === n || h.startsWith(n) || n.startsWith(h)) return nom;
      }
      return v;
    };
    const vues = new Map();
    rows.forEach((r) => {
      [r.org, r.project, r.project_name, r.rollup_project].forEach((v) => {
        if (!v || v === CONTRACTOR) return;
        const nom = canon(v);
        if (!nom || nom === CONTRACTOR) return;
        if (!vues.has(nom)) vues.set(nom, nom);
      });
    });
    return [...vues.keys()].sort((a, b) => d3.ascending(a, b));
  };

  dash.draw('f_org', (sel) => {
    const { status, rows } = filterSites();
    const routes = roadsOf(rows);
    sel.replaceChildren(new Option('All projects', ''),
      ...routes.map((nom) => new Option(nom, nom)));
    const orgs = routes.map((nom) => ({ org: nom, name: nom }));
    // Same reason as f_site below: assigning a value that matches no option
    // leaves selectedIndex at -1 and the box renders blank, which the cover
    // printed as "All organisations".
    const curOrg = dash.params().org || '';
    // Ramener l ecriture courante a celle du menu AVANT de conclure a l absence.
    //
    // Le menu n emet plus que le nom long, mais d autres endroits ecrivent
    // autrement dans org: la carte y met l ecriture des doleances ('LCCH',
    // 'Sokoto Badagry') ou le contractant, et un lien partage garde ce qui y
    // etait. Sans cette etape, le tableau de bord annoncait
    // "LCCH -- not in this register" pour une route qui EST au registre, et
    // "Hitech Construction -- not in this register" pour le proprietaire des 65
    // chantiers. C est la seule phrase qui dit au lecteur ce que les chiffres
    // couvrent, et elle etait fausse.
    // Le CONTRACTANT n est pas une route: il possede les 65 chantiers, donc le
    // garder dans org ne retire rien. La carte l y ecrit pourtant des qu on
    // clique un chantier. On le traite comme "toutes les routes" plutot que de
    // le declarer absent d un registre dont il est le proprietaire.
    if (curOrg === CONTRACTOR) { dash.setParams({ org: null }); return; }
    const paires = pairsOf(rows);
    const connu = curOrg
      ? routes.find((nom) => sameRoad({ org: nom, project_name: nom }, curOrg, paires)
        || sameRoad({ org: curOrg }, nom, paires))
      : null;
    if (curOrg && connu && connu !== curOrg) {
      // On REECRIT le parametre plutot que d ajouter une option jumelle: deux
      // ecritures de la meme route dans le filtre, c est le defaut d origine.
      dash.setParams({ org: connu });
      return;
    }
    if (curOrg && !connu && !orgs.some((o) => o.org === curOrg)) {
      sel.append(new Option(curOrg + ' \u2014 not in this register', curOrg));
    }
    sel.value = connu || curOrg;
    sel.disabled = status !== 'ok';
    sel.onchange = () => dash.setParams({ org: sel.value || null, site: null });
  });
  /* ------------------------------------------------------- le niveau section */
  // Un troisieme menu, SANS troisieme parametre.
  //
  // Le filtre n a que deux axes de lieu: org et site. Une section entiere a
  // deja son code -- "ROLLUP:LCCH:1" -- que le serveur fabrique et que tous
  // les calculs savent lire. Le menu Section ecrit donc dans `site`, comme le
  // menu des chantiers: trois menus a l ecran, toujours deux parametres.
  //
  // Ajouter un vrai parametre `section` aurait voulu dire le faire respecter
  // par CHAQUE calcul, chaque export et chaque carte -- des dizaines
  // d endroits, dont un seul oubli redonne un chiffre trop large sous un nom
  // trop precis. Le code de rollup existe deja et traverse tout.
  const DIGIT = (s) => (String(s || '').match(/^\s*(\d+)/) || [])[1] || null;
  const rollupOf = (rows, org, digit) => {
    // sameRoad et non une comparaison brute: les lignes de rollup portent le NOM
    // LONG dans org et org_name, donc un code court n en trouvait AUCUNE. Le
    // menu Section se remplissait correctement -- sa liste passe par sameRoad --
    // mais choisir une section ne faisait RIEN: le repli cherchait ensuite un
    // chantier unique portant ce chiffre, et une route en a toujours plusieurs.
    // Un controle mort, et le chiffre affiche restait celui de la route entiere
    // sous un titre annoncant une section.
    //
    // Atteignable en un clic: la carte ecrit l ecriture des doleances ('LCCH',
    // 'Sokoto Badagry') ou le contractant dans org.
    const paires = pairsOf(rows);
    const r = rows.find((x) => String(x.site || '').startsWith('ROLLUP:')
      && String(x.rollup_digit) === String(digit)
      && sameRoad(x, org, paires));
    return r ? r.site : null;
  };
  // Quelle section le filtre courant designe-t-il ? Soit un rollup choisi
  // directement, soit celle du chantier choisi -- pour que le menu Section
  // reste d accord avec le menu des chantiers au lieu de se vider.
  const currentDigit = (rows, site) => {
    if (!site) return '';
    // Le chiffre se lit dans le code lui-meme. Une section sans ligne de rollup
    // dans le registre a pourtant un code: l aller-retour par rows faisait
    // afficher "toutes les sections" juste apres l avoir choisie.
    const roll = /^ROLLUP:[^:]+:(\d+)$/.exec(String(site));
    if (roll) return roll[1];
    if (String(site).startsWith('ROLLUP:')) {
      const r = rows.find((x) => x.site === site);
      return r && r.rollup_digit ? String(r.rollup_digit) : '';
    }
    const y = rows.find((x) => x.site === site);
    return (y && DIGIT(y.section)) || '';
  };

  // Le code d une section, ROLLUP:<sigle>:<chiffre>, sans attendre une ligne de
  // rollup. Le sigle est celui du registre (LCCH, SBSH), que le menu n affiche
  // pas: le document le lit par ce sigle pour retrouver les sous-sections.
  const sectionCodeOf = (rows, org, digit) => {
    if (!org || !digit) return null;
    const paires = pairsOf(rows);
    const porte = rows.find((r) => r.project && sameRoad(r, org, paires));
    return 'ROLLUP:' + (porte ? porte.project : org) + ':' + digit;
  };

  dash.draw('f_section', (sel) => {
    const { status, rows } = filterSites();
    const p = dash.params();
    const org = p.org || '';
    // sameRoad et non une comparaison brute: les doleances ecrivent la route
    // autrement que le registre ERP, et le menu emet desormais le nom long.
    const paires = pairsOf(rows);
    const inOrg = rows.filter((r) => sameRoad(r, org, paires));
    // Les chiffres de section presents, pris des chantiers ET des rollups: un
    // numero qui n existe dans aucun des deux ne doit pas etre proposable.
    const digits = [...new Set(inOrg
      .map((r) => (r.rollup_digit ? String(r.rollup_digit) : DIGIT(r.section)))
      .filter(Boolean))].sort((a, b) => +a - +b);
    sel.replaceChildren(new Option('All sections', ''), ...digits.map((d) => new Option('Section ' + d, d)));
    const cur = currentDigit(rows, p.site || '');
    if (cur && !digits.includes(cur)) sel.append(new Option('Section ' + cur, cur));
    sel.value = cur;
    // Sans projet choisi, les numeros des deux routes se melangeraient: la
    // section 1 de l une n est pas celle de l autre.
    sel.disabled = status !== 'ok' || !org;
    sel.onchange = () => {
      const d = sel.value;
      if (!d) { dash.setParams({ site: null }); return; }
      // Une section reste une SECTION, meme quand elle ne porte qu un chantier.
      //
      // Le repli d avant ramenait le menu sur ce chantier unique: la section
      // sortait alors comme un chantier, et ses doleances -- enregistrees par
      // sous-section, jamais par chantier -- y valaient "rien", avec un message
      // qui disait de selectionner la section qu on venait justement de choisir.
      const code = rollupOf(rows, org, d) || sectionCodeOf(rows, org, d);
      if (code) { dash.setParams({ site: code }); return; }
      dash.setParams({ site: null });
    };
  });

  dash.draw('f_site', (sel) => {
    const { status, rows } = filterSites();
    const org = dash.params().org || '';
    // Un chantier appartient a sa route par project_name, PAS par org.
    //
    // Les deux registres ne rangent pas pareil: une section de doleances porte
    // la route dans org, tandis qu un chantier porte le contractant dans org et
    // la route dans project_name. Comparer org seul faisait donc disparaitre
    // TOUS les chantiers des que l on choisissait un projet -- il ne restait
    // que les sections. Choisir LCCH cachait 1A, 1B et 1C, exactement l inverse
    // de ce qu on attend d un filtre par projet.
    //
    // Le defaut existait avant, mais la ligne "Hitech Construction" le
    // masquait: elle seule montrait les chantiers. En la retirant du menu, il
    // devenait atteignable.
    // sameRoad et non une comparaison brute: le menu emet le nom long, que
    // deux registres sur trois n ecrivent pas ainsi.
    const paires = pairsOf(rows);
    let sites = rows.filter((r) => sameRoad(r, org, paires));
    // Puis la section, si le menu du dessus en designe une: choisir la section
    // 1 ne doit laisser que 1A, 1B, 1C et la ligne "section entiere". C est le
    // retrecissement progressif qui manquait -- jusqu ici le menu listait les
    // chantiers des quatre sections a la fois.
    const digitNow = currentDigit(rows, dash.params().site || '');
    if (digitNow) {
      sites = sites.filter((r) => (r.rollup_digit ? String(r.rollup_digit) : DIGIT(r.section)) === digitNow);
    }
    // Grouped by organisation, because the list runs over two registers that
    // share no codes: Hitech's own sites, which Safety/Health/Environment/
    // Workforce are reported against, and the highway sections the grievance
    // register uses. Ungrouped, picking one silently emptied half the
    // dashboard.
    const erpCodes = new Set(SK.rows('erp_sites').rows.map((r) => r.site));
    sel.replaceChildren(new Option('All sites', ''));
    // Yards the place map has located group under their highway; the rest keep
    // their own group rather than being filed under a road they may not serve.
    const groupOf = (s) => {
      if (!erpCodes.has(s.site)) return (s.org_name || s.org) + ' \u2014 highway sections';
      if (s.project_name) return s.project_name + ' \u2014 yards';
      return (s.org_name || s.org) + ' \u2014 yards not on the place map';
    };
    const order = (label) => (label.indexOf('highway sections') >= 0 ? 2
      : label.indexOf('not on the place map') >= 0 ? 1 : 0);
    d3.groups(sites, groupOf)
      .sort((a, b) => order(a[0]) - order(b[0]) || d3.ascending(a[0], b[0]))
      .forEach(([label, rs]) => {
        const group = document.createElement('optgroup');
        group.label = label;
        rs.slice()
          .sort((a, b) => d3.ascending(a.section || '', b.section || '')
            || d3.ascending(a.site_name, b.site_name))
          .forEach((s) => group.append(new Option(
            s.section ? s.section + ' \u00b7 ' + s.site_name : s.site_name, s.site,
          )));
        sel.append(group);
      });
    const cur = dash.params().site || '';
    // If the filter in force names a code this list does not carry, SAY SO
    // rather than quietly displaying "All sites" over filtered figures. Setting
    // the value to '' left the control claiming the whole project while every
    // calc went on filtering, and both PDF covers printed that claim.
    //
    // Two cases, and they are different statements: the code may be a real site
    // that merely sits outside the chosen organisation, or it may be in no
    // register at all. Appending an option, not calling setParams -- a drawing
    // must not re-enter refresh().
    if (cur && !sites.some((s) => s.site === cur)) {
      const anywhere = rows.find((s) => s.site === cur);
      const group = document.createElement('optgroup');
      group.label = anywhere
        ? (anywhere.org_name || anywhere.org) + ' \u2014 selected, outside the chosen organisation'
        : 'Selected, and in neither register';
      group.append(new Option(anywhere ? anywhere.site_name : cur, cur));
      sel.append(group);
    }
    sel.value = cur;
    sel.disabled = status !== 'ok';
    sel.onchange = () => dash.setParams({ site: sel.value || null });
  });
  // Pick a real period -- a named month, quarter or year -- and see what is in
  // it before picking. The four buttons beside this stay: they answer "how are
  // we doing lately", which is a different question from "what happened in
  // September", and they are one click rather than two.
  //
  // Every option says which registers cover it, because the registers are very
  // unevenly covered: the grievance register carries nearly two years of dated
  // rows while safety, workforce and health hold a single month each, and not
  // the same month. Picking September silently blanks four tabs otherwise.
  dash.draw('f_when', (sel) => {
    const res = dash.data('period_options');
    const rows = res.status === 'ok' && Array.isArray(res.data) ? res.data : [];
    const cur = dash.params().period || 'ytd';
    sel.replaceChildren(new Option('Pick a month, quarter or year\u2026', ''));
    d3.groups(rows, (r) => r.group).forEach(([label, rs]) => {
      const group = document.createElement('optgroup');
      group.label = label;
      rs.forEach((r) => {
        const o = new Option(r.holds ? r.name + ' \u2014 ' + r.holds : r.name + ' \u2014 no register reaches it', r.key);
        // A period no register covers stays listed and stays choosable: a reader
        // asking about it deserves an answer, and the answer is that nothing was
        // reported. Hiding it would make the gap invisible.
        if (!r.holds) o.className = 'sk-opt-empty';
        group.append(o);
      });
      sel.append(group);
    });
    sel.value = rows.some((r) => r.key === cur) ? cur : '';
    sel.disabled = res.status !== 'ok' || !rows.length;
    sel.onchange = () => dash.setParams({ period: sel.value || 'ytd' });
  });

  const periodBtns = [...document.querySelectorAll('#dash-root .sk-seg-btn[data-period]')];
  periodBtns.forEach((b) => b.addEventListener('click', () => dash.setParams({ period: b.dataset.period })));
  const resetBtn = document.querySelector('#dash-root #sk-reset');
  if (resetBtn) resetBtn.addEventListener('click', () => dash.resetParams());
  dash.onData(() => {
    const p = dash.params().period || 'ytd';
    periodBtns.forEach((b) => {
      const on = b.dataset.period === p;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  });

  /* ---------------------------------------------------------------- tabs */
  const panels = () => [...document.querySelectorAll('#dash-root .sk-panel')];
  const tabs = () => [...document.querySelectorAll('#dash-root .sk-tab')];
  SK.openTab = (id, focusTab) => {
    const ps = panels();
    if (!ps.some((p) => p.id === id)) return false;
    ps.forEach((p) => { p.hidden = p.id !== id; });
    tabs().forEach((t) => {
      const on = t.getAttribute('aria-controls') === id;
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
      if (on && focusTab) t.focus();
    });
    dash.setLink(id);
    return true;
  };
  tabs().forEach((t) => {
    t.addEventListener('click', () => SK.openTab(t.getAttribute('aria-controls')));
    t.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const all = tabs();
      const i = all.indexOf(t);
      const next = all[(i + (e.key === 'ArrowRight' ? 1 : all.length - 1)) % all.length];
      e.preventDefault();
      SK.openTab(next.getAttribute('aria-controls'), true);
    });
  });
  document.querySelectorAll('#dash-root .sk-goto').forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault();
    if (SK.openTab(a.dataset.tab)) {
      const nav = document.querySelector('#dash-root .sk-tabs');
      if (nav && nav.scrollIntoView) nav.scrollIntoView({ block: 'start' });
    }
  }));
  const bannerBtn = document.querySelector('#dash-root #sk-banner-go');
  if (bannerBtn) bannerBtn.addEventListener('click', () => {
    SK.openTab('esg-overview');
    const box = document.querySelector('#dash-root #ov-alerts');
    if (box && box.scrollIntoView) box.scrollIntoView({ block: 'start', behavior: 'smooth' });
  });
  const fromHash = () => {
    const h = decodeURIComponent((location.hash || '').slice(1));
    if (h) SK.openTab(h);
  };
  fromHash();
  window.addEventListener('hashchange', fromHash);

  /* ---------------------------------------------------------------- charts */
  SK.seriesColor = (spec, i) => {
    if (spec === 'critical') return 'var(--cds-chart-status-critical)';
    if (spec && isNaN(+spec)) return `var(--sk-${spec})`;
    const n = (dash.colors && dash.colors.length) || 1;
    const k = spec !== undefined && spec !== null && spec !== '' ? +spec : i;
    return dash.colors[k % n];
  };
  // Series names live in the chart's legend in the HTML; the drawing reads them and colours the swatches.
  SK.legend = (el) => {
    const box = el.closest('.sk-chart');
    const items = box ? [...box.querySelectorAll('.sk-legend [data-series]')] : [];
    return items.map((li, i) => {
      const color = SK.seriesColor(li.dataset.color, i);
      return { key: li.dataset.series, label: li.textContent.trim(), color, negate: li.dataset.negate === 'true', ref: li.dataset.shape === 'dash', off: li.classList.contains('is-off') };
    });
  };
  SK.shown = (series) => { const on = series.filter((x) => !x.off); return on.length ? on : series.slice(0, 1); };
  document.querySelectorAll('#dash-root .sk-legend li[data-series]').forEach((li) => {
    const toggle = () => {
      li.classList.toggle('is-off');
      li.setAttribute('aria-pressed', li.classList.contains('is-off') ? 'false' : 'true');
      const plot = li.closest('.sk-chart') && li.closest('.sk-chart').querySelector('.sk-plot[data-draw]');
      if (plot) dash.draw(plot.dataset.draw);
    };
    li.addEventListener('click', toggle);
    li.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
  });
  // View switches on a chart: the chosen view is kept per chart and the chart redraws.
  SK.views = {};
  SK.viewOf = (el) => {
    const card = el.closest('.sk-chart');
    if (!card) return null;
    if (SK.views[card.id]) return SK.views[card.id];
    const first = card.querySelector('.sk-view');
    return first ? first.dataset.view : null;
  };
  document.querySelectorAll('#dash-root .sk-views').forEach((group) => {
    const btns = [...group.querySelectorAll('.sk-view')];
    btns.forEach((b) => b.addEventListener('click', () => {
      btns.forEach((x) => { const on = x === b; x.classList.toggle('is-on', on); x.setAttribute('aria-pressed', on ? 'true' : 'false'); });
      const card = group.closest('.sk-chart');
      if (!card) return;
      SK.views[card.id] = b.dataset.view;
      const plot = card.querySelector('.sk-plot[data-draw]');
      if (plot) dash.draw(plot.dataset.draw);
    }));
  });
  // Clicking a site in a chart filters the whole dashboard to it; clicking it again clears the filter.
  SK.siteClick = (r) => { const q = dash.params(); dash.setParams({ site: q.site === r.site ? null : r.site }); };
  // The same keys vocabulary siteOk uses, so a section selection highlights its
  // yards and a yard selection highlights its section, instead of dimming every
  // bar on the chart to 0.28 and reading as "nothing here is in scope".
  SK.siteActive = (r) => (SK.siteCovers
    ? SK.siteCovers(r.site)
    : (() => { const q = dash.params(); return !q.site || q.site === r.site; })());
  SK.aria = (el) => {
    const box = el.closest('.sk-chart');
    const h = box ? box.querySelector('.sk-h3') : null;
    return h ? h.textContent.trim() : 'Chart';
  };
  SK.svg = (el, W, H) => d3.select(el).append('svg')
    .attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', SK.aria(el));
  SK.textWidth = (svg, texts, cls) => {
    const g = svg.append('g').attr('class', cls || 'sk-axis').attr('visibility', 'hidden');
    let w = 0;
    texts.forEach((t) => {
      const node = g.append('text').attr('class', cls === 'sk-val' || cls === 'sk-lab' ? cls : null).text(t).node();
      const len = node.getComputedTextLength ? node.getComputedTextLength() : 0;
      w = Math.max(w, len || String(t).length * 6.8);
    });
    g.remove();
    return w;
  };
  SK.fitText = (node, maxW) => {
    const full = node.textContent;
    if (!node.getComputedTextLength || node.getComputedTextLength() <= maxW) return;
    let lo = 0, hi = full.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      node.textContent = full.slice(0, mid) + '…';
      if (node.getComputedTextLength() <= maxW) lo = mid; else hi = mid - 1;
    }
    node.textContent = full.slice(0, lo) + '…';
  };
  SK.yAxis = (svg, y, ticks, x0, x1, fmt) => {
    svg.append('g').attr('class', 'sk-grid').selectAll('line').data(ticks).join('line')
      .attr('x1', x0).attr('x2', x1).attr('y1', (d) => y(d)).attr('y2', (d) => y(d));
    svg.append('g').attr('class', 'sk-axis').selectAll('text').data(ticks).join('text')
      .attr('x', x0 - 6).attr('y', (d) => y(d)).attr('dy', '0.32em').attr('text-anchor', 'end').text(fmt);
  };
  SK.xLabels = (svg, labels, xAt, yPos, step) => {
    const w = SK.textWidth(svg, labels) + 10;
    const every = Math.max(1, Math.ceil(w / Math.max(1, step)));
    const n = labels.length;
    const g = svg.append('g').attr('class', 'sk-axis');
    labels.forEach((lab, i) => {
      if ((n - 1 - i) % every === 0) g.append('text').attr('x', xAt(i)).attr('y', yPos).attr('text-anchor', 'middle').text(lab);
    });
  };
  SK.tip = (box) => {
    const tip = document.createElement('div');
    tip.className = 'sk-tip';
    tip.hidden = true;
    box.appendChild(tip);
    return {
      show(title, lines, x, y) {
        tip.replaceChildren();
        const h = document.createElement('div');
        h.className = 'sk-tip-h';
        h.textContent = title;
        tip.appendChild(h);
        lines.forEach((l) => {
          const row = document.createElement('div');
          row.className = 'sk-tip-row';
          if (l.color) {
            const s = document.createElement('i');
            s.className = 'sk-tsw';
            s.style.background = l.color;
            row.appendChild(s);
          }
          const a = document.createElement('span');
          a.textContent = l.label;
          const b = document.createElement('b');
          b.textContent = l.value;
          row.append(a, b);
          tip.appendChild(row);
        });
        tip.hidden = false;
        const bw = box.clientWidth, bh = box.clientHeight, tw = tip.offsetWidth, th = tip.offsetHeight;
        let left = x + 14;
        if (left + tw > bw) left = Math.max(0, x - tw - 14);
        let top = y - th - 10;
        if (top < 0) top = Math.min(Math.max(0, y + 14), Math.max(0, bh - th));
        tip.style.left = left + 'px';
        tip.style.top = top + 'px';
      },
      hide() { tip.hidden = true; },
    };
  };
  // Pointer and touch: find the nearest column and show its tooltip.
  SK.hover = (el, svg, o) => {
    const tip = SK.tip(el);
    const band = svg.append('rect').attr('class', 'sk-band').attr('y', o.top).attr('height', Math.max(0, o.bottom - o.top))
      .attr('width', o.band).attr('visibility', 'hidden');
    const overlay = svg.append('rect').attr('x', o.left).attr('y', o.top)
      .attr('width', Math.max(0, o.right - o.left)).attr('height', Math.max(0, o.bottom - o.top))
      .style('fill', 'transparent').style('cursor', 'crosshair');
    const move = (event) => {
      const [mx, my] = d3.pointer(event, svg.node());
      const i = d3.minIndex(o.centers, (c) => Math.abs(c - mx));
      if (i < 0) return;
      band.attr('x', o.centers[i] - o.band / 2).attr('visibility', 'visible');
      const t = o.tip(i);
      const k = el.clientWidth / o.W;
      tip.show(t.title, t.lines, o.centers[i] * k, my * k);
    };
    overlay.on('pointermove', move).on('pointerdown', move)
      .on('pointerleave', () => { band.attr('visibility', 'hidden'); tip.hide(); });
  };

  // Vertical bars, stacked (with negatives below zero) or side by side.
  SK.bars = (el, o) => {
    const rows = o.rows, series = o.series.filter((s) => !s.ref);
    el.replaceChildren();
    const W = Math.max(240, Math.floor(el.clientWidth || 600)), H = o.height || 220;
    const svg = SK.svg(el, W, H);
    const val = (r, s) => { const x = +r[s.key] || 0; return s.negate ? -x : x; };
    let lo = 0, hi = 0;
    rows.forEach((r) => {
      if (o.stacked) {
        let pos = 0, neg = 0;
        series.forEach((s) => { const x = val(r, s); if (x >= 0) pos += x; else neg += x; });
        hi = Math.max(hi, pos); lo = Math.min(lo, neg);
      } else series.forEach((s) => { const x = val(r, s); hi = Math.max(hi, x); lo = Math.min(lo, x); });
    });
    if (o.ref !== undefined && o.ref !== null) hi = Math.max(hi, o.ref);
    if (hi === 0 && lo === 0) hi = 1;
    const y = d3.scaleLinear().domain([lo, hi]).nice(4);
    const counts = rows.every((r) => series.every((s) => Number.isInteger(+r[s.key] || 0)));
    const ticks = counts ? y.ticks(Math.max(1, Math.min(4, Math.ceil(y.domain()[1] - y.domain()[0])))).filter(Number.isInteger) : y.ticks(4);
    const fmt = o.fmt || SK.axisFmt;
    const m = { t: 10, r: 6, b: 22, l: Math.ceil(SK.textWidth(svg, ticks.map(fmt))) + 10 };
    y.range([H - m.b, m.t]);
    const x = d3.scaleBand().domain(d3.range(rows.length)).range([m.l, W - m.r]).paddingInner(0.28).paddingOuter(0.12);
    SK.yAxis(svg, y, ticks, m.l, W - m.r, fmt);
    SK.xLabels(svg, rows.map(o.xLabel), (i) => x(i) + x.bandwidth() / 2, H - 5, x.step());
    const g = svg.append('g');
    rows.forEach((r, i) => {
      if (o.stacked) {
        let pos = 0, neg = 0;
        series.forEach((s) => {
          const v = val(r, s);
          if (!v) return;
          const y0 = v >= 0 ? pos : neg, y1 = y0 + v;
          if (v >= 0) pos = y1; else neg = y1;
          g.append('rect').attr('rx', 1.5).attr('x', x(i)).attr('width', x.bandwidth())
            .attr('y', y(Math.max(y0, y1))).attr('height', Math.max(1, Math.abs(y(y0) - y(y1)))).style('fill', s.color);
        });
      } else {
        const bw = x.bandwidth() / series.length;
        series.forEach((s, j) => {
          const v = val(r, s);
          if (!v) return;
          g.append('rect').attr('rx', 2).attr('x', x(i) + j * bw).attr('width', Math.max(1, bw - 2))
            .attr('y', y(Math.max(0, v))).attr('height', Math.max(1, Math.abs(y(v) - y(0)))).style('fill', s.color);
        });
      }
    });
    svg.append('line').attr('class', 'sk-zero').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(0)).attr('y2', y(0));
    if (o.ref !== undefined && o.ref !== null) svg.append('line').attr('class', 'sk-ref').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(o.ref)).attr('y2', y(o.ref));
    SK.hover(el, svg, {
      W, top: m.t, bottom: H - m.b, left: m.l, right: W - m.r, band: x.step(),
      centers: rows.map((r, i) => x(i) + x.bandwidth() / 2), tip: (i) => o.tip(rows[i], series),
    });
  };

  // Lines drawn point to point, with the latest value printed at the end of each line.
  SK.lines = (el, o) => {
    const rows = o.rows, series = o.series.filter((s) => !s.ref);
    el.replaceChildren();
    const W = Math.max(240, Math.floor(el.clientWidth || 600)), H = o.height || 220;
    const svg = SK.svg(el, W, H);
    const fmt = o.fmt || SK.axisFmt, vfmt = o.valueFmt || fmt;
    const vals = [];
    rows.forEach((r) => series.forEach((s) => { const v = r[s.key]; if (v !== null && v !== undefined && isFinite(v)) vals.push(+v); }));
    (o.refs || []).forEach((v) => { if (v !== null && v !== undefined) vals.push(+v); });
    const hi = o.max !== undefined ? o.max : (d3.max(vals) || 1);
    const lo = o.min !== undefined ? o.min : Math.min(0, d3.min(vals) ?? 0);
    const y = d3.scaleLinear().domain([lo, hi === lo ? lo + 1 : hi]).nice(4);
    const ticks = y.ticks(4);
    const ends = series.map((s) => {
      for (let i = rows.length - 1; i >= 0; i--) {
        const v = rows[i][s.key];
        if (v !== null && v !== undefined && isFinite(v)) return { s, i, v: +v, text: vfmt(+v) };
      }
      return null;
    }).filter(Boolean);
    const m = { t: 12, b: 22, l: Math.ceil(SK.textWidth(svg, ticks.map(fmt))) + 10, r: Math.ceil(SK.textWidth(svg, ends.map((e) => e.text), 'sk-val')) + 12 };
    y.range([H - m.b, m.t]);
    const x = d3.scalePoint().domain(d3.range(rows.length)).range([m.l, W - m.r]).padding(0.25);
    SK.yAxis(svg, y, ticks, m.l, W - m.r, fmt);
    SK.xLabels(svg, rows.map(o.xLabel), (i) => x(i), H - 5, x.step());
    (o.refs || []).forEach((v) => {
      if (v === null || v === undefined) return;
      svg.append('line').attr('class', 'sk-ref').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(v)).attr('y2', y(v));
    });
    series.forEach((s) => {
      const pts = rows.map((r, i) => ({ i, v: r[s.key] === null || r[s.key] === undefined ? null : +r[s.key] }));
      const line = d3.line().defined((d) => d.v !== null && isFinite(d.v)).x((d) => x(d.i)).y((d) => y(d.v));
      svg.append('path').attr('class', 'sk-line').attr('d', line(pts)).style('stroke', s.color);
      svg.append('g').selectAll('circle').data(pts.filter((d) => d.v !== null && isFinite(d.v))).join('circle')
        .attr('cx', (d) => x(d.i)).attr('cy', (d) => y(d.v)).attr('r', 2.6).style('fill', s.color);
    });
    const placed = ends.map((e) => ({ ...e, y: y(e.v) })).sort((a, b) => a.y - b.y);
    for (let k = 1; k < placed.length; k++) if (placed[k].y - placed[k - 1].y < 13) placed[k].y = placed[k - 1].y + 13;
    placed.forEach((e) => svg.append('text').attr('class', 'sk-val').attr('x', x(e.i) + 7).attr('y', e.y).attr('dy', '0.32em')
      .style('fill', e.s.color).text(e.text));
    SK.hover(el, svg, {
      W, top: m.t, bottom: H - m.b, left: m.l, right: W - m.r, band: Math.max(8, x.step()),
      centers: rows.map((r, i) => x(i)), tip: (i) => o.tip(rows[i], series),
    });
  };

  // Horizontal bars, one row per item, stacked by series (or one colour per row), with an optional icon and the total at the end.
  SK.hbars = (el, o) => {
    const rows = o.rows, series = o.series.filter((s) => !s.ref);
    el.replaceChildren();
    const W = Math.max(240, Math.floor(el.clientWidth || 600));
    // Tighter rows on paper: a page is 730px and a long list of these is
    // what pushes a tab onto a third page.
    const printing = document.documentElement.classList.contains('sk-printing');
    const barH = printing ? 11 : (o.barH || 15), gap = printing ? 7 : 11, top = 4, iconW = o.icon ? 22 : 0;
    const H = top + rows.length * (barH + gap);
    const svg = SK.svg(el, W, H);
    const labels = rows.map(o.label);
    const totals = rows.map((r) => d3.sum(series, (s) => +r[s.key] || 0));
    const endText = rows.map((r, i) => (o.endLabel ? o.endLabel(r, totals[i]) : SK.format(totals[i], 'int')));
    const labW = Math.min(W * 0.4, SK.textWidth(svg, labels, 'sk-lab'));
    const endW = SK.textWidth(svg, endText, 'sk-val');
    const m = { l: Math.ceil(labW) + iconW + 12, r: Math.ceil(endW) + 10 };
    const x = d3.scaleLinear().domain([0, d3.max(totals) || 1]).range([m.l, Math.max(m.l + 20, W - m.r)]);
    rows.forEach((r, i) => {
      const y0 = top + i * (barH + gap);
      const lab = svg.append('text').attr('class', 'sk-lab').attr('x', m.l - 10).attr('y', y0 + barH / 2).attr('dy', '0.32em')
        .attr('text-anchor', 'end').text(labels[i]);
      SK.fitText(lab.node(), labW);
      if (o.icon) {
        const tw = lab.node().getComputedTextLength ? lab.node().getComputedTextLength() : labW;
        const ic = SK.icon(o.icon(r));
        ic.setAttribute('x', Math.max(0, m.l - 10 - tw - 20));
        ic.setAttribute('y', y0 + barH / 2 - 8);
        ic.setAttribute('width', 16);
        ic.setAttribute('height', 16);
        ic.style.color = o.rowColors ? SK.palette[i % SK.palette.length] : 'var(--color-fg-muted)';
        svg.node().appendChild(ic);
      }
      let acc = 0;
      const dim = o.isActive && !o.isActive(r);
      series.forEach((s) => {
        const v = +r[s.key] || 0;
        if (!v) return;
        svg.append('rect').attr('x', x(acc)).attr('y', y0).attr('height', barH).attr('rx', 2).style('opacity', dim ? 0.28 : 1)
          .attr('width', Math.max(1, x(acc + v) - x(acc))).style('fill', o.rowColors ? SK.palette[i % SK.palette.length] : s.color);
        acc += v;
      });
      svg.append('text').attr('class', 'sk-val').attr('x', x(acc) + 6).attr('y', y0 + barH / 2).attr('dy', '0.32em').text(endText[i]);
    });
    const tip = SK.tip(el);
    rows.forEach((r, i) => {
      const y0 = top + i * (barH + gap) - gap / 2;
      const show = (event) => {
        const [mx, my] = d3.pointer(event, svg.node());
        const t = o.tip(r, series, i);
        const k = el.clientWidth / W;
        tip.show(t.title, t.lines, mx * k, my * k);
      };
      const hit = svg.append('rect').attr('x', 0).attr('y', y0).attr('width', W).attr('height', barH + gap)
        .style('fill', 'transparent').on('pointermove', show).on('pointerdown', show).on('pointerleave', () => tip.hide());
      if (o.onClick && (!o.canClick || o.canClick(r))) hit.style('cursor', 'pointer').on('click', () => o.onClick(r));
    });
  };

  // Registers a chart: waits for its sources, shows "No data" or "Failed to load", else draws.
  SK.chart = (name, ids, build) => dash.draw(name, (el) => {
    const res = ids.map((id) => dash.data(id));
    if (res.some((r) => r.status === 'loading')) return;
    const box = el.closest('.sk-chart');
    const failed = box ? box.querySelector('.sk-failed') : null;
    const empty = box ? box.querySelector('.sk-empty') : null;
    el.classList.remove('dash-skeleton');
    const bad = res.some((r) => r.status !== 'ok');
    let drawn = false;
    if (!bad) drawn = build(el, res.map((r) => (Array.isArray(r.data) ? r.data : []))) !== false;
    if (failed) failed.hidden = !bad || res.every((r) => r.status === 'ok' || r.status === 'connect');
    if (empty) empty.hidden = bad || drawn;
    if (!drawn) {
      el.replaceChildren();
      // Un dessin qui ne tourne pas ne peut rien defaire: la ligne
      // au-dessus saute build() des qu une source echoue. Ce qu un
      // passage precedent avait pose -- une note de bas de carte, une
      // legende masquee -- survivrait donc a la carte qu il decrivait.
      // Ici est le seul endroit qui tourne a tous les coups.
      if (typeof SK.resetCardChrome === 'function') SK.resetCardChrome(el);
    }
  });

  /* ---------------------------------------------------------------- overview: board briefing */
  // Pillar tiles open their tab.
  document.querySelectorAll('#dash-root .sk-pillar[data-goto]').forEach((b) => b.addEventListener('click', () => {
    if (SK.openTab(b.dataset.goto)) {
      const nav = document.querySelector('#dash-root .sk-tabs');
      if (nav && nav.scrollIntoView) nav.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }
  }));

  // Board attention: shows the flagged issues only, or the all-clear line.
  dash.draw('attn_vis', (el) => {
    const list = el.parentElement && el.parentElement.querySelector('.sk-alerts');
    if (!list) return;
    const res = dash.data('attention');
    if (res.status === 'loading') return;
    const rows = res.status === 'ok' && Array.isArray(res.data) ? res.data : [];
    let shown = 0;
    list.querySelectorAll(':scope > li[data-alert]').forEach((li) => {
      if (li.dataset.alert === 'none' || li.dataset.alert === 'unanswered') return;
      const row = rows.find((r) => r.key === li.dataset.alert);
      const on = !!row && row.flagged === 'yes';
      li.hidden = !on;
      if (on) shown += 1;
    });
    // Three states, not two. Counting flagged rows cannot tell a clean record
    // from a selection no register answers -- in both cases nothing is flagged.
    // So ask whether anything was measured at all, and when nothing was, say
    // that instead of the all-clear.
    const answered = rows.filter((r) => r.value !== null).length;
    const none = list.querySelector(':scope > li[data-alert="none"]');
    if (none) none.hidden = res.status !== 'ok' || shown > 0 || !answered;
    const silent = list.querySelector(':scope > li[data-alert="unanswered"]');
    if (silent) silent.hidden = res.status !== 'ok' || shown > 0 || !!answered;
    // The count badge is red by default, which beside an em dash reads as alarm
    // where in fact nothing was measured. Grey it instead of hiding it: absence
    // on this page is an em dash, not a disappearance.
    const badge = (el.closest('.sk-card') || document).querySelector('.sk-count-badge');
    if (badge) badge.classList.toggle('sk-muted', !answered);
  });

  // Hotspot chip: the site where an issue is most concentrated.
  dash.draw('hot', (el) => {
    const res = dash.data('attention');
    if (res.status === 'loading') return;
    el.replaceChildren();
    const row = res.status === 'ok' && Array.isArray(res.data) ? res.data.find((r) => r.key === el.dataset.key) : null;
    if (!row || !row.hotspot) { el.hidden = true; return; }
    el.hidden = false;
    const name = document.createElement('span');
    name.dataset.source = 'attention'; name.dataset.field = 'hotspot'; name.dataset.where = 'key=' + row.key;
    name.textContent = row.hotspot;
    const n = document.createElement('b');
    n.dataset.source = 'attention'; n.dataset.field = 'hotspot_count'; n.dataset.where = 'key=' + row.key;
    n.textContent = SK.format(row.hotspot_count, 'int');
    el.append(SK.icon('pin', 'sk-ic-xs'), name, n);
  });

  // Site risk heatmap: each cell shaded by how it compares with the worst site; a click on a site filters everything.
  dash.draw('heat', (tbody) => {
    const table = tbody.closest('table');
    if (!table) return;
    const res = dash.data(table.dataset.source);
    if (res.status === 'loading') return;
    const ok = res.status === 'ok' && Array.isArray(res.data);
    // Le filtre masque, il n estompe plus. Garder les autres sites a l ecran
    // en gris obligeait a relire toute la liste pour trouver celui qu on
    // venait de choisir, et le tableau continuait d afficher des cellules
    // chaudes appartenant a des chantiers hors perimetre.
    //
    // siteCovers, et non une egalite: choisir une section entiere doit laisser
    // ses sous-sections. L egalite plate d avant estompait TOUTES les lignes
    // des qu on choisissait "Section 1", y compris ses trois sous-sections --
    // le tableau se lisait alors comme "rien ici n est dans le perimetre".
    const every = ok ? res.data : [];
    const rows = every.filter((r) => !SK.siteCovers || SK.siteCovers(r.site));
    // The heatmap had no empty state at all: it only ever worked because its
    // source walked the whole site register and emitted a row per site
    // regardless. With that fixed it can legitimately come back with nothing,
    // and a table of headers over no rows says nothing about why.
    const box = table.closest('.sk-tablebox');
    const empty = box ? box.querySelector('.sk-empty') : null;
    const failed = box ? box.querySelector('.sk-failed') : null;
    if (failed) failed.hidden = ok || res.status === 'connect';
    if (empty) empty.hidden = !ok || rows.length > 0;
    const ths = [...table.querySelectorAll('thead th')];
    const max = {};
    // `every`, pas `rows`: l echelle reste celle de toute l entreprise. Sur le
    // jeu filtre, un site seul serait peint du rouge le plus fort quelle que
    // soit sa valeur -- une couleur qui dit "le pire" alors qu il n y a rien a
    // quoi le comparer.
    ths.forEach((th) => { if (th.dataset.kind === 'heat') max[th.dataset.field] = d3.max(every, (r) => +r[th.dataset.field] || 0) || 0; });
    const q = dash.params();
    const hot = d3.interpolateRgb('#fbe3dd', '#d5544b');
    tbody.replaceChildren(...rows.map((r) => {
      const tr = document.createElement('tr');
      tr.dataset.key = encodeURIComponent(r.site);
      // Ce qui reste est dans le perimetre: plus rien a estomper. Seule la
      // ligne exactement choisie est mise en avant, pour qu une section
      // entiere ne fasse pas croire qu un de ses chantiers a ete choisi.
      tr.className = q.site && q.site === r.site ? 'is-sel' : '';
      ths.forEach((th) => {
        const td = document.createElement('td');
        if (th.dataset.kind === 'heat') {
          const v = +r[th.dataset.field] || 0, m = max[th.dataset.field];
          td.className = 'sk-heat sk-num';
          td.textContent = SK.format(r[th.dataset.field], th.dataset.fmt || 'int');
          if (v > 0 && m > 0) {
            const k = v / m;
            td.style.background = hot(0.15 + 0.85 * k);
            td.style.color = k > 0.55 ? '#ffffff' : '#7a2620';
            td.style.fontWeight = '700';
          } else td.classList.add('sk-heat-zero');
        } else SK.cell(td, th, r);
        tr.appendChild(td);
      });
      tr.addEventListener('click', () => SK.siteClick(r));
      return tr;
    }));
  });

  // Diverging bars: change on the comparison window, coloured by whether it is good news.
  SK.diverge = (el, o) => {
    const rows = o.rows;
    el.replaceChildren();
    const W = Math.max(260, Math.floor(el.clientWidth || 600));
    const barH = 15, gap = 10, top = 6;
    const H = top + rows.length * (barH + gap);
    const svg = SK.svg(el, W, H);
    const labW = Math.min(W * 0.36, SK.textWidth(svg, rows.map((r) => r.label), 'sk-lab'));
    const vals = rows.map((r) => (r.change_pct > 0 ? '+' : '') + r.change_pct + '%');
    const valW = SK.textWidth(svg, vals, 'sk-val') + 8;
    const cap = o.cap || 100;
    const x = d3.scaleLinear().domain([-cap, cap]).range([labW + 14 + valW, W - valW]).clamp(true);
    const color = (t) => (t === 'good' ? 'var(--sk-green)' : t === 'bad' ? 'var(--sk-red)' : 'var(--sk-slate)');
    svg.append('line').attr('class', 'sk-zero').attr('x1', x(0)).attr('x2', x(0)).attr('y1', 0).attr('y2', H);
    const tip = SK.tip(el);
    rows.forEach((r, i) => {
      const y0 = top + i * (barH + gap);
      const lab = svg.append('text').attr('class', 'sk-lab').attr('x', labW + 4).attr('y', y0 + barH / 2).attr('dy', '0.32em').attr('text-anchor', 'end').text(r.label);
      SK.fitText(lab.node(), labW);
      const x0 = x(0), x1 = x(r.change_pct);
      svg.append('rect').attr('x', Math.min(x0, x1)).attr('y', y0).attr('width', Math.max(2, Math.abs(x1 - x0))).attr('height', barH).attr('rx', 3)
        .style('fill', color(r.tone));
      if (Math.abs(r.change_pct) > cap) {
        svg.append('text').attr('class', 'sk-val').attr('x', r.change_pct > 0 ? x1 - 4 : x1 + 4).attr('y', y0 + barH / 2).attr('dy', '0.32em')
          .attr('text-anchor', r.change_pct > 0 ? 'end' : 'start').style('fill', '#fff').text('»');
      }
      svg.append('text').attr('class', 'sk-val').attr('x', r.change_pct >= 0 ? x1 + 6 : x1 - 6).attr('y', y0 + barH / 2).attr('dy', '0.32em')
        .attr('text-anchor', r.change_pct >= 0 ? 'start' : 'end').style('fill', color(r.tone)).text(vals[i]);
      const show = (event) => {
        const [mx, my] = d3.pointer(event, svg.node());
        const t = o.tip(r);
        const k = el.clientWidth / W;
        tip.show(t.title, t.lines, mx * k, my * k);
      };
      svg.append('rect').attr('x', 0).attr('y', y0 - gap / 2).attr('width', W).attr('height', barH + gap).style('fill', 'transparent')
        .on('pointermove', show).on('pointerdown', show).on('pointerleave', () => tip.hide());
    });
  };
})();

/* ===========================================================================
   Drawings for the Overview's own two registers.
   =========================================================================== */
(function () {
  const SK = window.SK;

  // Which hero row to show. The obligations pair only earns the top of the
  // page when the register behind it is actually connected; otherwise the
  // grievance figures move up and fill the row. Toggling `hidden` on a
  // CONTAINER is safe -- it is how the runtime already drives the tab panels.
  // The drawing sits on a WRAPPER that is never hidden, and toggles the rows
  // inside it. It cannot sit on the rows themselves: runDrawing skips
  // `el.closest('[hidden]')`, and closest() matches the element itself, so a
  // row that hides itself can never be drawn again.
  dash.draw('heroset', (el) => {
    const res = dash.data('provenance');
    if (res.status !== 'ok') return;
    const want = (res.data[0] || {}).hero || 'b';
    el.querySelectorAll('[data-hero]').forEach((row) => {
      row.hidden = row.dataset.hero !== want;
    });
  });

  // One line saying which registers are live and which are not, so no figure
  // on the page has to be taken on trust.
  dash.draw('prov', (el) => {
    const res = dash.data('provenance');
    if (res.status !== 'ok') return;
    const p = res.data[0] || {};
    const clauses = [];

    const add = (tone, text) => {
      const span = document.createElement('span');
      span.className = 'sk-prov-item';
      const dot = document.createElement('i');
      dot.className = 'sk-prov-dot sk-prov-' + tone;
      span.append(dot, text);
      clauses.push(span);
    };

    // "live, 0 rows" is a contradiction: with nothing pushed in, the register
    // was never read. The page opened on its own says so.
    if (p.grievances > 0) add('live', `Grievance register — live, ${SK.format(p.grievances, 'int')} rows`);
    else add('none', 'Grievance register — not loaded; open this dashboard from the app');
    if (p.obligations_wired && p.registers_live > 0) {
      add('live', `Obligations — live, ${SK.format(p.obligations_items, 'int')} items across ${p.registers_live} register${p.registers_live === 1 ? '' : 's'}`);
    } else if (p.obligations_wired) {
      add('none', 'Obligations — no register in this selection');
    } else {
      add('none', 'Obligations — feed not wired');
    }
    // The ERP domains are not named here: the five pillars above say it per
    // domain, and saying it twice reads as two different statements.
    add('none', `Site register — ${SK.format(p.yards, 'int')} Hitech yards`);

    el.replaceChildren(...clauses);
  });
})();

// The covenant bar: fill to the rate, tick at the target, and the card takes
// its tone from whether the one clears the other.
(function () {
  dash.draw('covbar', (el) => {
    const res = dash.data('grievance_now');
    if (res.status !== 'ok') return;
    const r = res.data[0] || {};
    const rate = r.closure_rate == null ? 0 : Math.max(0, Math.min(100, +r.closure_rate));
    const target = r.closure_target == null ? null : Math.max(0, Math.min(100, +r.closure_target));
    el.style.width = rate + '%';
    const track = el.parentElement;
    const tick = track && track.querySelector('.sk-cov-tick');
    if (tick) { tick.style.left = (target == null ? 80 : target) + '%'; tick.hidden = target == null; }
    const card = el.closest('.sk-card');
    if (card) {
      card.classList.remove('sk-t-ok', 'sk-t-bad', 'sk-t-none');
      card.classList.add('sk-t-' + (r.closure_tone || 'none'));
    }
  });
})();
