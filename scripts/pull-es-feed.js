// Tire le flux E&S (contrat skykapital-es/1) de chaque source active et range
// les chiffres dans es_feed_sites / es_feed_site_months, par espace de travail.
// Contrat complet : docs/ES-FEED.md dans le depot de l'ERP Skykapital.
// Tables : scripts/create-es-feed-tables.sql.
//
// Usage :
//   node scripts/pull-es-feed.js                      -- toutes les sources actives
//   node scripts/pull-es-feed.js --source 3           -- une seule source (es_feed_sources.id)
//   node scripts/pull-es-feed.js --from 2026-01 --to 2026-12
//   node scripts/pull-es-feed.js --dry                -- lit et verifie, n'ecrit rien
//
// Ce script n'imprime JAMAIS une valeur : des comptes (combien de chantiers,
// de mois), c'est tout. Le jeton reste dans la base, jamais a l'ecran.
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const FORMAT = 'skykapital-es/1';

// Les seules cles admises dans hr : une cle inattendue est refusee plutot
// qu'ignoree, parce que c'est par la qu'une donnee personnelle se glisserait.
const HR_KEYS = new Set([
  'headcount', 'transfers_in', 'transfers_out', 'resignations', 'terminations',
  'grievances_raised', 'grievances_closed', 'grievances_open',
]);

// Les cles hse sont des identifiants techniques (incidents, noise_db...). Un
// nom libre est refuse : c'est par un nom de cle invente qu'un texte -- voire
// un nom de personne -- se glisserait dans le flux. Plafond en nombre aussi.
const HSE_KEY = /^[a-z0-9_]{1,64}$/;
const HSE_MAX_KEYS = 200;

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const numOrNull = (v) => v === null || v === undefined || isNum(v);

// Verifie la forme ET le fond : que des nombres, pas de lignes individuelles,
// pas de texte libre. Retourne { ok: true } ou { ok: false, error }.
function validateFeed(feed) {
  const bad = (error) => ({ ok: false, error });
  if (!feed || typeof feed !== 'object') return bad('reponse vide ou non JSON');
  if (feed.format !== FORMAT) return bad(`format "${feed.format}" au lieu de "${FORMAT}"`);
  if (!Array.isArray(feed.sites)) return bad('sites absent');
  if (!Array.isArray(feed.site_months)) return bad('site_months absent');

  const codes = new Set();
  for (const s of feed.sites) {
    if (!s || typeof s.code !== 'string' || !s.code) return bad('un chantier sans code');
    if (codes.has(s.code)) return bad(`code de chantier en double : ${s.code}`);
    codes.add(s.code);
    if (!numOrNull(s.headcount_now)) return bad(`headcount_now non numerique sur ${s.code}`);
  }
  for (const m of feed.site_months) {
    if (!m || typeof m !== 'object') return bad('ligne de mois vide');
    if (!codes.has(m.site)) return bad(`mois pour un chantier inconnu : ${m.site}`);
    if (!MONTH.test(String(m.month))) return bad(`mois illisible : ${m.month}`);
    if (m.hse !== null && m.hse !== undefined) {
      if (typeof m.hse !== 'object' || Array.isArray(m.hse)) return bad(`hse n'est pas un objet (${m.site} ${m.month})`);
      const entrees = Object.entries(m.hse);
      if (entrees.length > HSE_MAX_KEYS) return bad(`hse porte ${entrees.length} cles (${m.site} ${m.month}) : plafond ${HSE_MAX_KEYS}`);
      for (const [k, v] of entrees) {
        if (!HSE_KEY.test(k)) return bad(`cle hse illisible "${String(k).slice(0, 40)}" (${m.site} ${m.month}) : refusee, voir le contrat`);
        if (!numOrNull(v)) return bad(`hse.${k} non numerique (${m.site} ${m.month})`);
      }
    }
    if (m.hr !== null && m.hr !== undefined) {
      if (typeof m.hr !== 'object' || Array.isArray(m.hr)) return bad(`hr n'est pas un objet (${m.site} ${m.month})`);
      for (const [k, v] of Object.entries(m.hr)) {
        if (!HR_KEYS.has(k)) return bad(`cle hr inattendue "${k}" (${m.site} ${m.month}) : refusee, voir le contrat`);
        if (!numOrNull(v)) return bad(`hr.${k} non numerique (${m.site} ${m.month})`);
      }
    }
  }
  return { ok: true };
}

// Transforme un flux valide en lignes pretes pour l'upsert, estampillees de
// l'espace de travail : c'est ICI que le cloisonnement par client se joue.
function mapFeed(feed, workspaceId, pulledAt) {
  const sites = feed.sites.map((s) => ({
    workspace_id: workspaceId,
    code: s.code,
    name: s.name ?? null,
    project: s.project ?? null,
    section: s.section ?? null,
    state: s.state ?? null,
    segment: s.segment ?? null,
    active: typeof s.active === 'boolean' ? s.active : null,
    headcount_now: isNum(s.headcount_now) ? s.headcount_now : null,
    pulled_at: pulledAt,
  }));
  const months = feed.site_months.map((m) => ({
    workspace_id: workspaceId,
    site_code: m.site,
    month: m.month,
    weeks_expected: isNum(m.weeks_expected) ? m.weeks_expected : null,
    weeks_approved_hse: isNum(m.weeks_approved_hse) ? m.weeks_approved_hse : null,
    weeks_approved_hr: isNum(m.weeks_approved_hr) ? m.weeks_approved_hr : null,
    hse: m.hse ?? null,
    hr: m.hr ?? null,
    pulled_at: pulledAt,
  }));
  return { sites, months };
}

module.exports = { validateFeed, mapFeed, FORMAT };

// Lit le corps en entier mais refuse au-dela du plafond.
async function lireBorne(res, plafond) {
  const annonce = Number(res.headers.get('content-length') || 0);
  if (annonce > plafond) return null;
  if (!res.body || typeof res.body[Symbol.asyncIterator] !== 'function') {
    const t = await res.text();
    return t.length > plafond ? null : t;
  }
  const morceaux = [];
  let total = 0;
  for await (const part of res.body) {
    total += part.length;
    if (total > plafond) { try { await res.body.cancel(); } catch { /* deja ferme */ } return null; }
    morceaux.push(part);
  }
  return Buffer.concat(morceaux).toString('utf8');
}

// ---------------------------------------------------------------------------

async function pullOne(supabase, source, opts) {
  const base = String(source.base_url || '').replace(/\/+$/, '');
  const params = new URLSearchParams();
  if (opts.from) params.set('from', opts.from);
  if (opts.to) params.set('to', opts.to);
  // params.size n'existe qu'a partir de Node 19.8 : toString() marche partout.
  const qs = params.toString();
  const url = base + '/api/es-feed' + (qs ? '?' + qs : '');

  const note = async (text) => {
    if (opts.dry) return;
    await supabase.from('es_feed_sources')
      .update({ last_status: text, last_pulled_at: new Date().toISOString() })
      .eq('id', source.id);
  };

  // Le jeton part dans l'en-tete Authorization : jamais en clair sur le
  // reseau. http n'est tolere que vers la machine elle-meme (essais locaux).
  const enLocal = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(base);
  if (!/^https:\/\//i.test(base) && !enLocal) {
    await note('base_url refusee : https obligatoire');
    console.error(`[${source.label}] base_url refusee : https obligatoire (le jeton partirait en clair)`);
    return false;
  }

  let res;
  try {
    // 60 s de plafond : une source en panne ne bloque pas la tournee.
    res = await fetch(url, {
      headers: { Authorization: 'Bearer ' + source.token },
      redirect: 'manual',
      signal: AbortSignal.timeout(60000),
    });
  } catch (e) {
    await note('injoignable : ' + e.message);
    console.error(`[${source.label}] injoignable : ${e.message}`);
    return false;
  }
  if (!res.ok) {
    const porte = [301, 302, 303, 307, 308].includes(res.status)
      ? " -- redirection recue : la route est sans doute derriere la porte de connexion de l'ERP (exemption /api/es-feed a ajouter dans src/proxy.ts, voir docs/ES-FEED.md, section Activation)"
      : '';
    await note('HTTP ' + res.status);
    console.error(`[${source.label}] HTTP ${res.status}${porte}`);
    return false;
  }
  // Lecture bornee : res.json() avalerait n'importe quelle taille en memoire.
  const texte = await lireBorne(res, 8 * 1024 * 1024);
  if (texte === null) {
    await note('reponse trop grosse : refusee');
    console.error(`[${source.label}] reponse au-dela de 8 Mo : refusee`);
    return false;
  }
  let feed = null;
  try { feed = JSON.parse(texte); } catch { /* reste null : refuse plus bas */ }
  if (!feed) {
    const ct = res.headers.get('content-type') || '';
    const porte = ct.includes('text/html')
      ? " (page HTML recue : porte de connexion ? voir docs/ES-FEED.md, section Activation)"
      : '';
    await note('reponse vide ou non JSON');
    console.error(`[${source.label}] reponse vide ou non JSON${porte}`);
    return false;
  }
  const check = validateFeed(feed);
  if (!check.ok) {
    await note('flux refuse : ' + check.error);
    console.error(`[${source.label}] flux refuse : ${check.error}`);
    return false;
  }

  const { sites, months } = mapFeed(feed, source.workspace_id, new Date().toISOString());
  if (opts.dry) {
    console.log(`[${source.label}] (essai) flux valide : ${sites.length} chantiers, ${months.length} lignes de mois, fenetre ${feed.window?.from}..${feed.window?.to}`);
    return true;
  }
  for (let i = 0; i < sites.length; i += 500) {
    const { error } = await supabase.from('es_feed_sites')
      .upsert(sites.slice(i, i + 500), { onConflict: 'workspace_id,code' });
    if (error) { await note('ecriture chantiers : ' + error.message); console.error(`[${source.label}] ecriture chantiers : ${error.message}`); return false; }
  }
  for (let i = 0; i < months.length; i += 500) {
    const { error } = await supabase.from('es_feed_site_months')
      .upsert(months.slice(i, i + 500), { onConflict: 'workspace_id,site_code,month' });
    if (error) { await note('ecriture mois : ' + error.message); console.error(`[${source.label}] ecriture mois : ${error.message}`); return false; }
  }
  await note(`ok : ${sites.length} chantiers, ${months.length} mois`);
  console.log(`[${source.label}] ok : ${sites.length} chantiers, ${months.length} lignes de mois`);
  return true;
}

async function main() {
  const args = process.argv.slice(2);
  const flag = (name) => { const i = args.indexOf(name); return i === -1 ? null : (args[i + 1] || null); };
  const opts = { dry: args.includes('--dry'), from: flag('--from'), to: flag('--to'), source: flag('--source') };
  if ((opts.from && !MONTH.test(opts.from)) || (opts.to && !MONTH.test(opts.to))) {
    console.error('--from et --to attendent YYYY-MM'); process.exit(1);
  }

  const { createClient } = require('@supabase/supabase-js');
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    console.error('SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY doivent etre dans .env'); process.exit(1);
  }
  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

  let q = supabase.from('es_feed_sources').select('*').eq('active', true).order('id');
  if (opts.source) q = q.eq('id', Number(opts.source));
  const { data: sources, error } = await q;
  if (error) { console.error('Lecture des sources impossible :', error.message); process.exit(1); }
  if (!sources?.length) {
    console.log('Aucune source active. Ajouter une ligne dans es_feed_sources (voir scripts/create-es-feed-tables.sql).');
    return;
  }
  let ok = true;
  for (const s of sources) {
    try {
      ok = (await pullOne(supabase, s, opts)) && ok;
    } catch (e) {
      console.error(`[${s.label}] erreur imprevue : ${e.message}`);
      ok = false;
    }
  }
  process.exit(ok ? 0 : 1);
}

if (require.main === module) {
  main().catch((e) => { console.error(e.message); process.exit(1); });
}
