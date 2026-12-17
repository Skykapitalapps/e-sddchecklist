/* Operational ESG dashboard: the Section report's own arithmetic.
 *
 * sk-section-export.js resolves which yards a section reaches and totals the
 * employee register and the clinic reports over them. This file carries the
 * three aggregations that document still needs -- the workforce trend, the
 * community grievances and the environmental monitoring -- and nothing else:
 * no markup, no drawing, no printing. Another file turns these numbers into
 * SVG, and reads them from here.
 *
 * It inherits that document's one rule and must not break it: NO COMPANY
 * FIGURE, anywhere, in any form. Every number below is computed from the yards
 * or the sub-sections the selected section reaches. Where a source cannot
 * answer for the section the function returns null and the page says so in
 * words; it never falls back to the company total, and it never writes a zero
 * in place of an absence. "Nobody reported" and "nothing happened" are two
 * different statements, and nothing here conflates them.
 *
 * Deliberately not read, because each is company-wide by construction and
 * carries no per-section split at all:
 *   ohs_departments, ohs_conditions   company-wide in both clinic reports
 *   hse_month                         one row for the whole company
 *   hr_month, hr_gender, hr_division, hr_nationality, hr_departments,
 *   hr_roles, hr_employment           company tables
 * hr_sites is the one monthly table that names a yard, which is why the trend
 * below is built from it and from nothing else.
 *
 * Nothing nominative is read either. The employee register carries names,
 * phone numbers, addresses and dates of birth; only aggregate counts leave
 * this file, and the registers it does read hold no personal column.
 */
(function () {
  const SK = (window.SK = window.SK || {});

  const rowsOf = (id) => {
    try { return SK.rows(id).rows || []; } catch (e) { return []; }
  };

  // Un nombre, ou null. +null vaut 0, +'' vaut 0 et +'abc' vaut NaN : les
  // trois feraient entrer une absence dans un total comme une mesure.
  const toNum = (v) => {
    if (v === null || v === undefined || v === '') return null;
    const n = +v;
    return Number.isFinite(n) ? n : null;
  };

  const text = (v) => (v === null || v === undefined || String(v).trim() === ''
    ? null : String(v));

  const norm = (v) => String(v === null || v === undefined ? '' : v)
    .trim().toLowerCase().replace(/\s+/g, ' ');

  // Somme qui garde l absence : aucune ligne chiffree donne null, jamais zero.
  const sumOrNull = (list, get) => {
    let total = 0;
    let seen = 0;
    list.forEach((r) => {
      const n = get(r);
      if (n !== null) { total += n; seen += 1; }
    });
    return seen ? total : null;
  };

  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  // '2026-10' -> 'Oct 26'. Ecrit a la main plutot que pris dans d3 : ces pages
  // doivent s imprimer, et rien ici ne depend d une bibliotheque.
  const monthLabel = (m) => {
    const hit = /^(\d{4})-(\d{2})/.exec(String(m === null || m === undefined ? '' : m));
    if (!hit) return String(m === null || m === undefined ? '' : m);
    const i = +hit[2] - 1;
    return i >= 0 && i <= 11 ? MONTHS[i] + ' ' + hit[1].slice(2) : hit[0];
  };

  // Un comptage par categorie, le plus grand en premier. Une categorie absente
  // recoit son propre libelle plutot que d etre fondue dans une categorie
  // reelle. Object.create(null) parce qu une categorie peut s appeler
  // n importe comment, y compris comme une propriete d Object.
  const tally = (list, key, unknown) => {
    const t = Object.create(null);
    list.forEach((r) => {
      const name = text(r[key]) === null ? unknown : String(r[key]);
      t[name] = (t[name] || 0) + 1;
    });
    return Object.keys(t)
      .sort((a, b) => t[b] - t[a] || a.localeCompare(b))
      .map((name) => ({ name, count: t[name] }));
  };

  /* ------------------------------------------------------- the trend part
     hr_sites est le seul historique mensuel qui nomme un chantier. Attention,
     le chantier y est dans 'name', pas dans 'site_name' : c est le releve de
     l ERP, pas le registre nominatif des deux routes.

     Deux mois seulement aujourd hui, et la liste de chaque mois peut etre
     tronquee en haut du classement : un chantier absent d un mois est inconnu
     pour ce mois, pas vide. D ou 'yards' sur chaque point -- deux mois qui ne
     couvrent pas les memes chantiers ne se comparent pas, et la legende doit
     pouvoir le dire au lieu de laisser lire une baisse qui n a pas eu lieu. */
  const trend = (m) => {
    if (!m || !Array.isArray(m.names) || !m.names.length) return null;
    const want = new Set(m.names);
    const all = rowsOf('hr_sites');
    const mine = all.filter((r) => want.has(r.name));
    if (!mine.length) return null;

    const months = [];
    const seen = new Set();
    all.forEach((r) => {
      const mo = text(r.month);
      if (!mo || seen.has(mo)) return;
      seen.add(mo);
      months.push(mo);
    });
    months.sort();

    return {
      points: months.map((mo) => {
        const got = mine.filter((r) => text(r.month) === mo);
        return {
          label: monthLabel(mo),
          month: mo,
          // Un mois ou aucun chantier de la section n est releve est inconnu,
          // pas vide : la courbe s interrompt au lieu de tomber a zero.
          value: got.length ? sumOrNull(got, (r) => toNum(r.headcount)) : null,
          yards: new Set(got.map((r) => r.name)).size,
        };
      }),
      source: 'Monthly workforce snapshot, by yard',
    };
  };

  /* ------------------------------------------------------------- la portee
     dd_grievances.site et dd_env_monitoring.site ne portent PAS un nom de
     chantier : ils portent le nom de la SOUS-SECTION du registre doleances
     (server/routes/esg-dashboard.js, site = sub?.name || org). Ce que j ai
     constate en lisant les deux cotes :

       - dd_sites melange deux familles de lignes. Celles de site_type
         'Project section' sont fabriquees a partir des doleances elles-memes,
         et pour elles site === site_name : les deux colonnes portent le meme
         nom ("Kebbi Section 2"), il n existe pas de code separe. Celles de
         site_type 'Section rollup' viennent du registre des chantiers, et la
         site est un code ('ROLLUP:LCCH:1') tandis que site_name est un libelle
         ('Section 1 (whole section)'). Les deux colonnes sont donc regardees,
         et ce qui est retenu est la valeur que les registres portent vraiment.

       - Le projet n est pas nomme pareil des deux cotes. Le registre des
         chantiers dit 'Lagos-Calabar Coastal Road' et 'Sokoto-Badagry Super
         Highway'; le registre doleances dit 'LCCH' et 'Sokoto Badagry'
         (server/config/yardPlaces.js le note explicitement). Une egalite
         stricte sur le nom du projet ne rapprocherait donc jamais un rollup de
         ses sous-sections : d ou la comparaison par jetons ci-dessous.

       - Les noms de sous-sections ne commencent pas par leur chiffre :
         'Section 1a', 'Section 2', 'Kebbi Section 2', 'Sokoto Section 1'. Le
         chiffre de section est le PREMIER nombre du nom, ou qu il se trouve --
         exactement la lecture que sk-section-export fait deja sur
         erp_sites.section ('1A - Victoria Island'). Prendre le nom au pied de
         la lettre, premier caractere compris, viderait toute portee.

       - Un nom sans aucun chiffre ('LCCH', 'Unassigned', que le serveur ecrit
         quand une doleance n a pas de sous-section) ne tombe dans aucun
         rollup, ce qui est le comportement voulu : on ne sait pas ou cette
         doleance se trouve, donc elle n est attribuee a aucune section. */

  // Jetons distinctifs par projet. Aucun jeton n est commun aux deux listes,
  // donc une ligne ne peut pas tomber dans les deux.
  const PROJECT_TOKENS = {
    LCCH: ['lcch', 'lagos', 'calabar', 'coastal'],
    SBSH: ['sbsh', 'sokoto', 'badagry'],
  };

  const projectMatch = (code, row) => {
    const own = String(code === null || code === undefined ? '' : code).toLowerCase();
    const tokens = (PROJECT_TOKENS[code] || []).concat(own ? [own] : []);
    const hay = norm(row.org) + ' | ' + norm(row.org_name);
    return tokens.some((t) => t && hay.indexOf(t) !== -1);
  };

  // Le premier nombre du nom, sans zero de tete, ou null.
  const sectionDigit = (name) => {
    const hit = /(\d+)/.exec(String(name === null || name === undefined ? '' : name));
    return hit ? hit[1].replace(/^0+(?=\d)/, '') : null;
  };

  const scopeSites = (m) => {
    const out = new Set();
    if (!m || !m.code) return out;

    const dd = rowsOf('dd_sites');
    const roll = /^ROLLUP:([^:]+):(\d+)$/.exec(String(m.code));
    const wanted = [];

    if (roll) {
      const project = roll[1];
      const digit = roll[2].replace(/^0+(?=\d)/, '');
      dd.forEach((r) => {
        // Les lignes de rollup sont exclues d elles-memes : leur libelle porte
        // le chiffre sans etre une sous-section, et les retenir ferait entrer
        // dans la portee un code que ni les doleances ni le suivi ne portent.
        if (r.site_type === 'Section rollup') return;
        if (!projectMatch(project, r)) return;
        if (sectionDigit(r.site_name) !== digit) return;
        wanted.push(r.site_name, r.site);
      });
    } else {
      const row = dd.find((r) => String(r.site) === String(m.code));
      // Pas une ligne de sous-section : un chantier a ete choisi. Doleances et
      // suivi environnemental ne descendent pas au chantier, donc la portee
      // reste vide et les deux fonctions rendront null plutot qu un total
      // emprunte a la section au-dessus.
      if (!row || row.site_type === 'Section rollup') return out;
      wanted.push(row.site, row.site_name);
    }

    const keys = new Set();
    wanted.forEach((v) => { const k = norm(v); if (k) keys.add(k); });
    if (!keys.size) return out;

    // La portee est faite des valeurs reellement observees dans les registres,
    // graphie comprise, et pas de celles qu on esperait y trouver.
    const collect = (id) => {
      rowsOf(id).forEach((r) => {
        if (r.site === null || r.site === undefined) return;
        if (keys.has(norm(r.site))) out.add(r.site);
      });
    };
    collect('dd_grievances');
    collect('dd_env_monitoring');
    return out;
  };

  /* -------------------------------------------------------- les doleances
     La date d arrete vient de la meme source que l ecran, pour que les deux ne
     puissent pas diverger. C est une date, pas un chiffre d entreprise : elle
     dit quand le registre a ete lu, pas ce qu il contient. */
  const asOfDate = () => {
    const a = rowsOf('dd_asof')[0];
    if (a && a.as_of) return String(a.as_of).slice(0, 10);
    const s = rowsOf('erp_sites').find((r) => r.as_of);
    if (s) return String(s.as_of).slice(0, 10);
    return new Date().toISOString().slice(0, 10);
  };

  const grievances = (m) => {
    const scope = scopeSites(m);
    if (!scope.size) return null;
    const rows = rowsOf('dd_grievances').filter((r) => scope.has(r.site));
    if (!rows.length) return null;

    const asOf = asOfDate();
    const isClosed = (r) => norm(r.status) === 'closed';
    const open = rows.filter((r) => !isClosed(r));
    const closed = rows.filter(isClosed);

    return {
      total: rows.length,
      open: open.length,
      closed: closed.length,
      // Entier, et null quand il n y a rien a diviser : un 0 % se lirait comme
      // "rien n a ete clos", ce qui est une mesure et non une absence.
      closureRate: rows.length ? Math.round((closed.length / rows.length) * 100) : null,
      // Echeance depassee ET encore ouverte. Une doleance sans echeance n est
      // pas dans les temps : elle n a pas d echeance, et reste donc dehors.
      overdue: open.filter((r) => r.deadline
        && String(r.deadline).slice(0, 10) < asOf).length,
      escalated: rows.filter((r) => {
        const l = toNum(r.escalation_level);
        return l !== null && l >= 2;
      }).length,
      byNature: tally(rows, 'nature', 'Not recorded'),
      // 'Not assessed' est une categorie a part entiere. La fondre dans 'low'
      // sous-declarerait la severite, seule direction dans laquelle un chiffre
      // de conformite ne doit jamais se tromper. Les autres libelles sont ceux
      // du registre ('low', 'medium', 'high'), inchanges, pour que la table de
      // couleurs de sk-lib continue de tomber dessus.
      byRisk: tally(rows, 'risk', 'Not assessed'),
      // Ordre fixe, l ouvert d abord : c est ce qui se lit. Les deux comptes
      // sont de vrais comptes, un zero y est une mesure et se garde.
      byStatus: [
        { name: 'Open', count: open.length },
        { name: 'Closed', count: closed.length },
      ],
      // Les sous-sections que ces chiffres couvrent, telles que le registre
      // les ecrit, pour que la page puisse nommer sa propre portee.
      sites: Array.from(scope).sort(),
      asOf,
    };
  };

  /* ------------------------------------------------------- l environnement
     Une mesure sans limite applicable n est ni conforme ni non conforme : elle
     compte dans 'readings' et dans 'unscored', jamais dans les depassements.
     Une mesure sans valeur lisible non plus -- comptee dans 'scored' elle
     passerait pour conforme, puisque aucune comparaison ne la ferait sortir.
     Une limite applicable est limit_max (plafond) ou limit_min (plancher) :
     l oxygene dissous n a qu un plancher, et le scorer comme un plafond
     declarerait saine une eau asphyxiee. */
  const env = (m) => {
    const scope = scopeSites(m);
    if (!scope.size) return null;
    const rows = rowsOf('dd_env_monitoring').filter((r) => scope.has(r.site));
    if (!rows.length) return null;

    const judge = (r) => {
      const v = toNum(r.value);
      const hi = toNum(r.limit_max);
      const lo = toNum(r.limit_min);
      if (v === null || (hi === null && lo === null)) return null;
      if (hi !== null && v > hi) return { kind: 'above', limit: hi, value: v };
      if (lo !== null && v < lo) return { kind: 'below', limit: lo, value: v };
      return { kind: null, limit: null, value: v };
    };

    const stations = new Set();
    const camps = [];
    const seenCamp = new Set();
    const domains = Object.create(null);
    const exceedances = [];
    // Tout releve auquel une borne s applique, garde en entier: le bloc
    // dessine chacun face a sa limite, et un depassement ne se comprend
    // pas sans les releves conformes a cote de lui.
    const withLimit = [];
    let scored = 0;

    rows.forEach((r) => {
      const st = text(r.station);
      if (st) stations.add(st);

      const c = text(r.campaign);
      if (c && !seenCamp.has(c)) {
        seenCamp.add(c);
        // campaign_date n est renseigne que lorsque le libelle de campagne est
        // deja une date; la baseline ESIA n en a pas et se range donc en tete,
        // ce qui est aussi son ordre chronologique.
        camps.push({ name: c, date: text(r.campaign_date) || '' });
      }

      const dn = text(r.domain) || 'Unassigned';
      const d = domains[dn] || (domains[dn] = { name: dn, readings: 0, exceed: 0 });
      d.readings += 1;

      const v = judge(r);
      if (!v) return;
      scored += 1;
      withLimit.push({
        parameter: text(r.parameter),
        station: st,
        domain: text(r.domain),
        value: v.value,
        unit: text(r.unit),
        min: toNum(r.limit_min),
        max: toNum(r.limit_max),
        out: v.kind,
      });
      if (!v.kind) return;
      d.exceed += 1;
      exceedances.push({
        parameter: text(r.parameter),
        station: st,
        domain: text(r.domain),
        value: v.value,
        unit: text(r.unit),
        limit: v.limit,
        kind: v.kind,
      });
    });

    camps.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));

    return {
      readings: rows.length,
      stations: stations.size,
      campaigns: camps.map((c) => c.name),
      scored,
      unscored: rows.length - scored,
      // Les depassements en tete: un lecteur qui ne regarde que la
      // premiere figure doit tomber sur ce qui ne va pas, pas sur le
      // premier parametre par ordre alphabetique.
      withLimit: withLimit.sort((a, b) => (a.out ? 0 : 1) - (b.out ? 0 : 1)
        || (a.domain || '').localeCompare(b.domain || '')
        || (a.parameter || '').localeCompare(b.parameter || '')),
      exceedances: exceedances.sort((a, b) => (a.domain || '').localeCompare(b.domain || '')
        || (a.parameter || '').localeCompare(b.parameter || '')
        || (a.station || '').localeCompare(b.station || '')),
      byDomain: Object.keys(domains).map((k) => domains[k])
        .sort((a, b) => b.exceed - a.exceed || b.readings - a.readings
          || a.name.localeCompare(b.name)),
    };
  };

  SK.sectionTrend = trend;
  SK.sectionGrievances = grievances;
  SK.sectionEnv = env;
  // Exposee pour pouvoir verifier a la console quelle portee une selection
  // resout : c est la seule etape du fichier ou une erreur ferait entrer dans
  // le document le chiffre d une autre section.
  SK.sectionScopeSites = scopeSites;
})();
