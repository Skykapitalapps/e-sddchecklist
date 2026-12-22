// ---------------------------------------------------------------------------
// Workspaces: one deployment, many clients.
//
// Every row of tenant data carries a workspace_id. This module is the single
// place that decides which workspace a request may touch, and the single way
// queries get filtered -- the same shape as scope.js, which confines a lender
// to its sections. The two stack: workspace first, then auditor scope.
//
// Getting this wrong leaks one client's grievances to another, so the rules
// here are deliberately blunt:
//   * a normal user is pinned to the workspace on their account; nothing they
//     send can change it
//   * only the platform owner may act in another workspace, and only by asking
//     for it explicitly
// ---------------------------------------------------------------------------
const supabase = require('./db');

// The platform operator, who can see across clients. Same constant the user
// management route uses.
const OWNER = process.env.OWNER_USERNAME || 'rudy.choufani@skykapital.com';
const isOwner = req => req.user?.username === OWNER;

// Who may open the Global ESG Dashboard.
//
// Deliberately NOT isOwner. That predicate also gates platform administration
// and cross-workspace access, so widening it to share one reporting screen
// would hand out the admin panel with it. This is a separate, narrower list:
// the fund's own reporting view, nothing else.
//
// Admin is not enough on its own -- the role is held by client-side staff too.
// Add an account here to grant it; the client mirrors this in
// client/src/owner.js, and that copy only hides the menu item. This one decides.
const DASHBOARD_GUESTS = new Set(
  (process.env.DASHBOARD_GUESTS || 'placide.dougah@skykapital.com')
    .split(',').map(s => s.trim().toLowerCase()).filter(Boolean),
);
const canSeeDashboard = req => isOwner(req)
  || req.user?.role === 'esg_global'
  || DASHBOARD_GUESTS.has(String(req.user?.username || '').toLowerCase());

// Cache of username -> workspace_id, so a token minted before workspaces
// existed does not cost a lookup on every request.
const cache = new Map();
const CACHE_MS = 60_000;

let defaultWorkspaceId = null;
async function firstWorkspaceId() {
  if (defaultWorkspaceId) return defaultWorkspaceId;
  const { data } = await supabase.from('workspaces').select('id').order('id').limit(1);
  defaultWorkspaceId = data?.[0]?.id ?? null;
  return defaultWorkspaceId;
}

// Every workspace with its active flag, cached briefly. Empty before the
// workspaces migration has run, which keeps the pre-workspace behaviour.
let wsCache = { at: 0, rows: null };
async function workspaceRows() {
  if (wsCache.rows && wsCache.at > Date.now() - CACHE_MS) return wsCache.rows;
  const { data, error } = await supabase.from('workspaces').select('id, slug, is_active').order('id');
  // Une erreur passagere ne s ecrit jamais dans le cache : servie 60 s, elle
  // ferait repondre "rien de branche" a l espace hitech lui-meme. On ressert
  // la derniere liste connue tant qu il y en a une.
  if (error) return wsCache.rows || [];
  const rows = data || [];
  wsCache = { at: Date.now(), rows };
  return rows;
}
const forgetWorkspaces = () => { wsCache = { at: 0, rows: null }; };

// Le slug de l espace EFFECTIF de la requete -- pilotage du proprietaire
// compris. Pour les routes dont les donnees n appartiennent qu a UN client
// (les chiffres Hitech du tableau de bord, le corridor) : elles comparent ce
// slug et repondent vide partout ailleurs.
async function workspaceSlug(req) {
  const id = await resolveWorkspace(req);
  if (!id) return null;
  const ws = (await workspaceRows()).find(r => r.id === id);
  return (ws && ws.slug) || null;
}

// The workspace this request belongs to. Resolved once and hung on req.
async function resolveWorkspace(req) {
  if (req._workspaceId !== undefined) return req._workspaceId;

  // The first workspace is looked up on EVERY request, not only when the token
  // carries none. applyWorkspace compares the caller's id against it to decide
  // whether rows that predate the migration -- workspace_id NULL -- are let
  // through, and that comparison is synchronous. Resolving it only for
  // token-less callers left defaultWorkspaceId null in any process that never
  // served one, so the comparison fell to the strict branch and filtered every
  // pre-migration row out. The whole environment module is pre-migration, so it
  // emptied or filled itself depending on which request happened to warm the
  // process first. One cached lookup per process buys determinism.
  await firstWorkspaceId();

  let id = Number(req.user?.workspace_id) || null;

  if (!id && req.user?.username) {
    const hit = cache.get(req.user.username);
    if (hit && hit.at > Date.now() - CACHE_MS) {
      id = hit.id;
    } else {
      const { data } = await supabase.from('users')
        .select('workspace_id').eq('username', req.user.username).single();
      id = Number(data?.workspace_id) || null;
      cache.set(req.user.username, { id, at: Date.now() });
    }
  }

  // An account with no workspace. While there is only one client that can only
  // mean an account from before workspaces existed, and it belongs to the first
  // one. Once there are several, filing it under the first client would hand a
  // new account meant for client B the register of client A, so it gets no
  // workspace at all and is refused (withWorkspace) until the operator assigns
  // one. The operator still lands in the first workspace as before.
  if (!id) {
    const rows = await workspaceRows();
    if (rows.length > 1 && !isOwner(req)) {
      req._workspaceId = null;
      req._unassigned = true;
      return null;
    }
    id = await firstWorkspaceId();
  }

  // The owner pilots other clients from the admin panel. Only the owner, and
  // only when asked for by header -- never inferred from a body or a query.
  if (isOwner(req)) {
    const asked = Number(req.get('x-workspace-id'));
    if (Number.isInteger(asked) && asked > 0) id = asked;
  }

  req._workspaceId = id;
  return id;
}

// Express middleware: resolve the workspace before any route reads it.
async function withWorkspace(req, res, next) {
  try {
    await resolveWorkspace(req);
    if (req._unassigned) {
      return res.status(403).json({ error: 'This account is not assigned to a workspace yet. Contact the platform administrator.' });
    }
    // A deactivated client is shut out on every request, not only at login:
    // a token issued before the switch used to keep working for 8 hours. The
    // operator can still open it from the admin panel.
    if (req._workspaceId && !isOwner(req)) {
      const ws = (await workspaceRows()).find(r => r.id === req._workspaceId);
      if (ws && ws.is_active === false) {
        return res.status(403).json({ error: 'This workspace has been deactivated. Contact the platform administrator.' });
      }
    }
    next();
  } catch (err) {
    console.error('workspace resolution failed:', err);
    res.status(500).json({ error: 'An internal error occurred' });
  }
}

// Narrow a PostgREST query to the caller's workspace. Rows that predate the
// migration have a null workspace_id and belong to the first workspace, so
// they are let through there and nowhere else.
function applyWorkspace(query, req) {
  const id = req._workspaceId;
  if (!id) return query;
  return id === defaultWorkspaceId
    ? query.or(`workspace_id.eq.${id},workspace_id.is.null`)
    : query.eq('workspace_id', id);
}

// Stamp a row being written so it cannot land in the wrong client.
//
// When there is no workspace -- before the migration has been run -- the
// column does not exist yet, and adding it to the payload makes every insert
// fail. Leave the row exactly as the route built it until workspaces are real.
function stamp(payload, req) {
  const id = req._workspaceId;
  return id ? { ...payload, workspace_id: id } : payload;
}

// A scoped UPDATE may never carry workspace_id.
//
// stamp() decides which client a NEW row belongs to. An update must not be able
// to decide it again: PATCH /api/grievances/:id copied the whole request body
// into the update, so a client's own admin could set workspace_id and push a
// grievance -- with its complainant's name -- into another client's register,
// where their own account could then read it. The route now allow-lists its
// fields, but this is the half that cannot be forgotten: a route added later
// inherits the refusal instead of inheriting the bug.
//
// The one place that legitimately moves an account between workspaces,
// admin.js's workspace transfer, writes through the raw client, not this one.
const stripWorkspace = (payload) => {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return payload;
  if (!('workspace_id' in payload)) return payload;
  const { workspace_id, ...rest } = payload;
  return rest;
};

// Is this row one the caller is allowed to touch? Used on direct id access,
// where a filter is not enough.
function inWorkspace(row, req) {
  const id = req._workspaceId;
  if (!id) return true;
  const rowWs = row?.workspace_id ?? null;
  return rowWs === id || (rowWs === null && id === defaultWorkspaceId);
}

// Tables that hold one client's data. Anything not listed here is shared
// across the platform (workspaces, sector templates, the seed marker) and is
// left alone.
const TENANT_TABLES = new Set([
  'grv_projects', 'grv_sub_sections', 'grievances', 'grievances_deleted', 'construction_progress',
  'esg_registers', 'esg_checklist_items', 'esg_categories', 'esg_parties',
  'esg_calendar', 'esg_reporting_schedules', 'files', 'map_features', 'feature_comments',
  'sections', 'deliverables', 'campaigns', 'messages',
  'env_parameters', 'env_samples',
  // The community engagement log. It was missing, so every client read, edited
  // and deleted every other client's activities. Its workspace_id column comes
  // from scripts/add-session-security.sql (which also creates the table).
  'esg_activities',
  // Les chiffres recus de l ERP d un client (scripts/create-es-feed-tables.sql).
  // Ranges ici AVANT la premiere route qui les lira : le filtrage par espace
  // doit etre le defaut, pas un souvenir. Le script d importation, lui, passe
  // par son propre client brut et etiquette chaque ligne lui-meme.
  'es_feed_sources', 'es_feed_sites', 'es_feed_site_months',
]);

// A Supabase client bound to one workspace.
//
// The point is that filtering is the DEFAULT rather than something each of a
// hundred call sites has to remember. Reads and writes on a tenant table are
// narrowed to the caller's workspace, and inserts are stamped with it. A route
// that wants to reach across clients has to say so explicitly by using the
// raw client, which is easy to spot in review.
function scopedDb(req) {
  return {
    from(table) {
      const q = supabase.from(table);
      if (!TENANT_TABLES.has(table)) return q;

      const narrow = builder => applyWorkspace(builder, req);
      return {
        select: (...a) => narrow(q.select(...a)),
        update: (payload, ...a) => narrow(q.update(stripWorkspace(payload), ...a)),
        delete: (...a) => narrow(q.delete(...a)),
        insert: (payload, ...a) => q.insert(
          Array.isArray(payload) ? payload.map(p => stamp(p, req)) : stamp(payload, req), ...a),
        upsert: (payload, ...a) => q.upsert(
          Array.isArray(payload) ? payload.map(p => stamp(p, req)) : stamp(payload, req), ...a),
      };
    },
  };
}

// ---------------------------------------------------------------------------
// Ids that point at another tenant table.
//
// scopedDb filters the table a route queries, but not the rows that a PostgREST
// embed pulls in through a foreign key: `select('*, grv_projects(name)')` on a
// scoped grievance still returns the project's name whatever workspace the
// project is in, because the service-role key ignores RLS. So a body that set
// project_id to another client's id, followed by a read, showed that client's
// project and section names. Every write that stores such an id checks it
// here first: it must name a row the caller's own workspace can see.
// ---------------------------------------------------------------------------

// true when id is empty (nothing referenced) or names a row of `table` in the
// caller's workspace; false for anything else, including a non-integer.
async function ownsRow(req, table, id) {
  if (id === null || id === undefined || id === '') return true;
  const n = Number(id);
  if (!Number.isSafeInteger(n) || n <= 0) return false;
  const { data, error } = await scopedDb(req).from(table).select('id').eq('id', n).maybeSingle();
  if (error) throw error;
  return !!data;
}

// Checks several references at once. `refs` maps a body field to its table,
// e.g. { project_id: 'grv_projects', sub_section_id: 'grv_sub_sections' }.
// Returns the first field whose value is not the caller's, or null when all
// are. Fields absent from the body are skipped, so a PATCH that leaves them
// alone passes.
async function foreignRef(req, body, refs) {
  for (const [field, table] of Object.entries(refs)) {
    if (!body || !(field in body)) continue;
    if (!(await ownsRow(req, table, body[field]))) return field;
  }
  return null;
}

module.exports = {
  OWNER, isOwner, canSeeDashboard, DASHBOARD_GUESTS, withWorkspace, resolveWorkspace, workspaceSlug,
  applyWorkspace, stamp, inWorkspace, firstWorkspaceId, forgetWorkspaces,
  scopedDb, TENANT_TABLES, ownsRow, foreignRef,
};
