// Construit les trois jeux de donnees du suivi de corridor, a partir du paquet
// CSV livre par l equipe donnees.
//
// Usage:  node scripts/build-corridor-data.js [dossier-du-paquet]
//         (defaut: C:/Users/roudy/corridor-data/v3-2026-12-16)
//
// Ecrit dans server/data/corridor/. CE DOSSIER N EST PAS SERVI EN STATIQUE:
// il est lu par server/routes/corridor.js, derriere l authentification. Les
// chiffres reels ne doivent jamais descendre dans client/public/, dont tout le
// contenu est servi a qui connait l URL.
//
// Les regles appliquees viennent du README du paquet. Chacune ecarte des
// lignes; le compte et le motif partent dans le fichier de sortie pour que la
// page puisse les afficher. Rien ne disparait en silence.

const fs = require('fs');
const path = require('path');
const { read, num } = require(path.join(__dirname, 'corridor-csv.js'));

const SRC = process.argv[2] || 'C:/Users/roudy/corridor-data/v3-2026-12-16';
const OUT = path.join(__dirname, '..', 'server', 'data', 'corridor');

const say = console.log;
const pad = (s, n) => String(s).padEnd(n);

if (!fs.existsSync(path.join(SRC, 'measurements.csv'))) {
  console.error('Paquet introuvable: ' + SRC);
  console.error('Donne le dossier du paquet en argument.');
  process.exit(1);
}

fs.mkdirSync(OUT, { recursive: true });

const M = read(path.join(SRC, 'measurements.csv'));
const S = read(path.join(SRC, 'stations.csv'));
const prim = M.rows.filter((r) => r.record_role === 'primary');

// ---------------------------------------------------------------------------
// Un dictionnaire par champ repetitif. Les memes vingt noms de stations et
// quatre libelles de campagne reviennent des milliers de fois: les ecrire une
// seule fois divise le fichier par trois, ce qui compte quand il passe par une
// fonction serverless a chaque ouverture de page.
// ---------------------------------------------------------------------------
function Interner() {
  const lists = {};
  const idx = {};
  return {
    key(name, value) {
      if (!lists[name]) { lists[name] = []; idx[name] = new Map(); }
      const s = value === null || value === undefined ? '' : String(value);
      if (!idx[name].has(s)) { idx[name].set(s, lists[name].length); lists[name].push(s); }
      return idx[name].get(s);
    },
    dict() { return lists; },
  };
}

const Drops = () => {
  const d = {};
  return {
    add(why) { d[why] = (d[why] || 0) + 1; },
    list() { return Object.entries(d).sort((a, b) => b[1] - a[1]).map(([why, n]) => ({ why, n })); },
  };
};

// En anglais: cette etiquette est affichee telle quelle dans la barre d etat
// de la page, qui est anglaise. boot.js sait encore traduire l ancienne forme
// francaise, pour les paquets deja verses dans le bucket.
const BUILT = 'pack v3, 16 December 2026';

// ===========================================================================
// 1. VALEUR / LIMITE
// ===========================================================================
function buildRatio() {
  const drop = Drops();
  const I = Interner();

  // Une comparaison porte une reserve quand les periodes de moyenne different
  // (releve court contre limite 24 h) ou quand c est un prelevement ponctuel
  // oppose a une limite de moyenne.
  const caveatOf = (basis) => {
    const b = String(basis || '').toLowerCase();
    if (/averaging periods differ|short-term|deployment reading/.test(b)) return 1;
    if (/\bindicative\b/.test(b)) return 2;
    if (/grab sample/.test(b)) return 3;
    return 0;
  };
  const round = (x) => (x === null ? null : +x.toPrecision(4));

  const rows = [];
  M.rows.forEach((r) => {
    if (r.record_role !== 'primary') return drop.add('Row copied from another report');
    if (/-ALL-/.test(r.station_id || '')) return drop.add('Section summary, not a station');
    if (r.statistic !== 'value') return drop.add('Statistical summary (min, max, mean), not a reading');
    const v = num(r.value_std);
    if (v === null) return drop.add('No converted value');
    const lng = num(r.ng_limit_in_unit_std);
    const lit = num(r.intl_limit_in_unit_std);
    if (lng === null && lit === null) return drop.add('No numeric limit for this parameter');
    // L equipe de donnees a chiffre une limite mais refuse de conclure (bruit
    // en attente de sa categorie de recepteur, unite non imprimee...).
    // Trancher a sa place serait inventer un verdict.
    if (!r.vs_ng && !r.vs_intl) return drop.add('Limit known but comparison refused at the source');
    if (v <= 0) return drop.add('Zero or negative value: no place on a logarithmic axis');
    const rng = (lng !== null && lng > 0) ? v / lng : null;
    const rit = (lit !== null && lit > 0) ? v / lit : null;
    if (rng === null && rit === null) return drop.add('Limit equal to zero: ratio cannot be computed');

    rows.push([
      I.key('section', r.section), I.key('medium', r.medium),
      I.key('parameter', r.parameter), I.key('period', r.period_label),
      round(rng), round(rit), caveatOf(r.limit_basis),
      (r.qualifier === '<' || r.qualifier === 'ND') ? 1 : 0,
      I.key('station', r.station_id),
      I.key('printed', r.value_as_printed + (r.unit_as_printed ? ' ' + r.unit_as_printed : '')),
      I.key('unit', r.unit_std), I.key('basis', r.limit_basis),
      I.key('source', r.source_id + (r.source_location ? ' ' + r.source_location : '')),
      I.key('status', r.data_status), I.key('phase', r.phase),
    ]);
  });

  return {
    built_from: BUILT,
    columns: ['section', 'medium', 'parameter', 'period', 'ratio_ng', 'ratio_intl',
      'caveat', 'nondetect', 'station', 'printed', 'unit', 'basis', 'source', 'status', 'phase'],
    interned: ['section', 'medium', 'parameter', 'period', 'station', 'printed',
      'unit', 'basis', 'source', 'status', 'phase'],
    caveat_labels: ['comparaison directe',
      'periodes de moyenne differentes (releve court contre limite 24 h)',
      'comparaison donnee pour indicative par la source',
      'prelevement ponctuel contre une limite de moyenne'],
    dict: I.dict(), rows,
    total_rows_in_source: M.rows.length,
    dropped: drop.list(),
  };
}

// ===========================================================================
// 2. PROFIL LE LONG DU CORRIDOR
// ===========================================================================
function buildProfile() {
  const drop = Drops();
  const I = Interner();

  // Seuls comptent les doutes a l echelle du kilometre: coordonnee
  // manifestement fausse, empruntee a un autre point, ou inversee. Les
  // remarques du type "peut-etre le meme point, a 96 m" sont vraies mais sans
  // effet sur un axe de 567 km.
  const DOUTE = /COORDINATE PROBLEM|placeholder|to be added|same digits|identical to|swap/i;

  const geo = {};
  S.rows.forEach((r) => {
    if (!/^LCCH/.test(r.section || '')) return;
    const la = num(r.latitude), lo = num(r.longitude);
    if (la === null || lo === null) return;
    // Une coordonnee hors du golfe de Guinee est une erreur de saisie, pas une
    // station.
    if (lo < 2.5 || lo > 9.5 || la < 3.5 || la > 7.5) return;
    geo[r.station_id] = {
      la, lo, sec: r.section, name: r.site_name || r.point_name || '',
      doubt: DOUTE.test((r.comment || '') + ' ' + (r.coord_source || '')) ? 1 : 0,
    };
  });

  const lon0 = Math.min.apply(null, Object.values(geo).map((g) => g.lo));
  const LAT_REF = 6.3;
  Object.values(geo).forEach((g) => {
    g.km = +((g.lo - lon0) * 111.32 * Math.cos(LAT_REF * Math.PI / 180)).toFixed(2);
  });

  const kept = [];
  M.rows.forEach((r) => {
    if (r.record_role !== 'primary') return drop.add('Row copied from another report');
    if (!/^LCCH/.test(r.section || '')) return drop.add('SBS section: different alignment, no coastal profile');
    if (/-ALL-/.test(r.station_id || '')) return drop.add('Section summary, not a station');
    if (r.statistic !== 'value') return drop.add('Statistical summary, not a reading');
    if (num(r.value_std) === null) return drop.add('No converted value');
    if (!geo[r.station_id]) return drop.add('Station with no usable coordinates');
    kept.push(r);
  });

  const series = {};
  kept.forEach((r) => {
    const key = r.medium + '|' + r.parameter + '|' + (r.unit_std || '');
    const s = series[key] || (series[key] = {
      medium: r.medium, parameter: r.parameter, unit: r.unit_std || '',
      ng: null, intl: null, pts: [],
    });
    const ln = num(r.ng_limit_in_unit_std), li = num(r.intl_limit_in_unit_std);
    if (ln !== null) { if (s.ng === null) s.ng = ln; else if (s.ng !== ln) s.ngVaries = true; }
    if (li !== null) { if (s.intl === null) s.intl = li; else if (s.intl !== li) s.intlVaries = true; }
    const g = geo[r.station_id];
    s.pts.push([
      g.km, +num(r.value_std).toPrecision(5), I.key('section', r.section),
      r.phase === 'construction monitoring' ? 1 : 0,
      (r.qualifier === '<' || r.qualifier === 'ND') ? 1 : 0,
      I.key('station', r.station_id), I.key('lieu', g.name),
      I.key('periode', r.period_label),
      I.key('imprime', r.value_as_printed + (r.unit_as_printed ? ' ' + r.unit_as_printed : '')),
      g.doubt,
      I.key('source', r.source_id + (r.source_location ? ' ' + r.source_location : '')),
      I.key('statut', r.data_status),
    ]);
  });

  // Une serie de moins de huit points ne montre pas un profil, elle montre
  // quelques points.
  const MIN = 8;
  const listed = Object.entries(series).filter((e) => e[1].pts.length >= MIN);
  const thin = Object.keys(series).length - listed.length;
  listed.forEach((e) => e[1].pts.sort((a, b) => a[0] - b[0]));
  listed.sort((a, b) => a[1].medium.localeCompare(b[1].medium) || b[1].pts.length - a[1].pts.length);

  const bands = {};
  Object.values(geo).forEach((g) => {
    const b = bands[g.sec] || (bands[g.sec] = { from: Infinity, to: -Infinity, n: 0, doubt: 0 });
    b.from = Math.min(b.from, g.km); b.to = Math.max(b.to, g.km); b.n += 1; b.doubt += g.doubt;
  });
  const bandList = Object.entries(bands).map(([sec, b]) => ({
    section: sec, from: +b.from.toFixed(1), to: +b.to.toFixed(1), stations: b.n, doubt: b.doubt,
  })).sort((a, b) => a.from - b.from);

  return {
    built_from: BUILT,
    projection: 'distance vers l est projetee depuis la station la plus a l ouest '
      + '(longitude x 111,32 km x cos ' + LAT_REF + ' deg). Ce n est pas la distance routiere.',
    bands: bandList,
    stations_placees: Object.keys(geo).length,
    stations_avec_doute: Object.values(geo).filter((g) => g.doubt).length,
    series_columns: ['km', 'valeur', 'section', 'suivi', 'nondetect', 'station',
      'lieu', 'periode', 'imprime', 'doute', 'source', 'statut'],
    interned: ['section', 'station', 'lieu', 'periode', 'imprime', 'source', 'statut'],
    dict: I.dict(),
    series: listed.map(([key, s]) => ({
      key, medium: s.medium, parameter: s.parameter, unit: s.unit,
      ng: s.ng, intl: s.intl, ngVaries: !!s.ngVaries, intlVaries: !!s.intlVaries, pts: s.pts,
    })),
    series_trop_minces: thin,
    dropped: drop.list(),
  };
}

// ===========================================================================
// 3. TRIANGLE DE TEXTURE
// ===========================================================================
function buildTexture() {
  const drop = Drops();

  // La profondeur est ecrite dans les notes, pas dans une colonne a elle. Sans
  // elle, les deux horizons de la section 3 se confondent et soixante-quinze
  // analyses disparaissent sans que personne le sache.
  const depthOf = (notes) => {
    const m = /depth\s*([\d.]+)\s*-\s*([\d.]+)\s*m/i.exec(String(notes || ''));
    return m ? m[1] + '-' + m[2] + ' m' : '';
  };

  const rows = prim.filter((r) => {
    if (r.medium !== 'soil' || !/^(Sand|Silt|Clay)$/.test(r.parameter)) return false;
    if (r.statistic !== 'value') { drop.add('Statistical summary (min, max, mean), not an analysis'); return false; }
    if (num(r.value_std) === null) { drop.add('No converted value'); return false; }
    return true;
  });

  const keyOf = (r) => [r.station_id, r.period_label, r.station_as_printed,
    depthOf(r.notes), r.source_id, r.source_location].join('||');

  const samples = {};
  const clash = {};
  rows.forEach((r) => {
    const k = keyOf(r);
    const s = samples[k] || (samples[k] = {
      station: r.station_id, printed: r.station_as_printed, section: r.section,
      period: r.period_label, phase: r.phase, depth: depthOf(r.notes),
      source: r.source_id + (r.source_location ? ' ' + r.source_location : ''),
      status: r.data_status,
    });
    const p = r.parameter.toLowerCase();
    // Deux valeurs pour une meme composante: on ne choisit pas en silence.
    if (s[p] !== undefined) { clash[k] = true; return; }
    s[p] = num(r.value_std);
    s[p + '_p'] = r.value_as_printed;
  });

  const kept = [];
  let rescaled = 0;
  let worstGap = 0;
  Object.entries(samples).forEach(([k, s]) => {
    if (clash[k]) return drop.add('Echantillon ambigu: deux valeurs pour une meme composante');
    if (s.sand === undefined || s.silt === undefined || s.clay === undefined) {
      return drop.add('Incomplete triplet: sand, silt or clay missing');
    }
    const total = s.sand + s.silt + s.clay;
    if (total <= 0) return drop.add('Total nul');
    const gap = Math.abs(total - 100);
    if (gap > 0.5) { rescaled += 1; worstGap = Math.max(worstGap, gap); }
    kept.push({
      section: s.section, station: s.station, printed: s.printed, period: s.period,
      depth: s.depth, phase: s.phase, source: s.source, status: s.status,
      sand: +(s.sand / total * 100).toFixed(2),
      silt: +(s.silt / total * 100).toFixed(2),
      clay: +(s.clay / total * 100).toFixed(2),
      printed_sand: s.sand_p, printed_silt: s.silt_p, printed_clay: s.clay_p,
      total: +total.toFixed(1),
    });
  });

  kept.sort((a, b) => a.section.localeCompare(b.section)
    || a.station.localeCompare(b.station) || String(a.depth).localeCompare(String(b.depth)));

  return {
    built_from: BUILT, samples: kept, rescaled,
    worst_gap: +worstGap.toFixed(1), dropped: drop.list(),
  };
}

// ===========================================================================
const sets = { ratio: buildRatio(), profile: buildProfile(), texture: buildTexture() };

say('source : ' + SRC);
say('lignes dans measurements.csv : ' + M.rows.length + '   primaires : ' + prim.length);
say('');
Object.entries(sets).forEach(([name, data]) => {
  const file = path.join(OUT, name + '.json');
  fs.writeFileSync(file, JSON.stringify(data));
  const kb = Math.round(fs.statSync(file).size / 1024);
  const n = data.rows ? data.rows.length
    : data.series ? data.series.reduce((a, s) => a + s.pts.length, 0)
      : data.samples.length;
  say(pad(name, 10) + pad(n + ' points', 16) + pad(kb + ' Ko', 10)
    + (data.series ? data.series.length + ' series' : ''));
  data.dropped.forEach((d) => say('      ecarte ' + pad(d.n, 7) + d.why));
  say('');
});
say('ecrit dans ' + OUT);
say('');
say('Ce dossier n est PAS servi en statique: il passe par /api/corridor,');
say('derriere l authentification. Ne jamais copier ces fichiers dans client/public/.');
