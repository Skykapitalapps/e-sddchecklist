// Supabase Storage settings, in one place so every route agrees.
//
// The bucket is "Data-room" with a capital D. The routes used to hard-code
// "data-room"; bucket names are case-sensitive, so every upload failed with
// "The related resource does not exist" and the files table stayed empty.
const BUCKET = process.env.SUPABASE_BUCKET || 'Data-room';

// What people actually attach: scans and photos of signed forms, and the
// occasional office document.
const ALLOWED_EXT = ['.pdf', '.docx', '.xlsx', '.png', '.jpg', '.jpeg', '.kmz', '.zip'];

const MAX_UPLOAD_MB = 25;

// The upload routes build every stored path on the server, hand it to the
// browser for the direct upload, and get it back in confirm-upload. Download
// and delete later pass that path to the service-role client, which reaches
// every client's objects -- so confirm-upload may only take back a path of the
// exact shape request-upload issued: the server-built folder, a file name that
// matches namePattern (anchored, no slashes or dots), and an allowed extension.
// Nothing else -- no other folder, no "..", no encoded characters -- gets in.
function isIssuedPath(storedPath, folder, namePattern) {
  if (typeof storedPath !== 'string') return false;
  const prefix = `${folder}/`;
  if (!storedPath.startsWith(prefix)) return false;
  const file = storedPath.slice(prefix.length);
  const ext = ALLOWED_EXT.find(e => file.endsWith(e));
  return Boolean(ext) && namePattern.test(file.slice(0, -ext.length));
}

// A last check before any stored path reaches a service-role storage call.
//
// storage-js pastes the path into the request URL without encoding it, and the
// URL parser then resolves "." and ".." and cuts at "#" or "?" -- so a path such
// as "a/../../bucket/Data-room/empty#" turns a signed-URL request into "empty
// the bucket". confirm-upload already refuses such paths for new rows; this is
// for rows written before it did. Every segment must be plain characters and
// may not start with a dot.
const SAFE_SEGMENT = /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/;
function isSafeStoredPath(p) {
  return typeof p === 'string' && p.length > 0 && p.length <= 512
    && p.split('/').every(seg => SAFE_SEGMENT.test(seg));
}

// The browser uploads straight to storage through a signed URL, which cannot
// carry a size cap -- the 25 MB limit lived only in the browser. confirm-upload
// checks the object that actually arrived: refuses a path with nothing behind
// it, and removes and refuses anything over MAX_UPLOAD_MB. Returns an error
// message, or null when the upload is fine. (scripts/add-session-security.sql
// also sets the bucket's own file_size_limit, which stops it at upload time.)
async function uploadProblem(supabase, storedPath) {
  if (!isSafeStoredPath(storedPath)) return 'That file path is not valid.';
  const bucket = supabase.storage.from(BUCKET);
  const { data, error } = await bucket.info(storedPath);
  if (error || !data) return 'The upload did not arrive. Try again.';
  const size = Number(data.size ?? data.metadata?.size);
  if (Number.isFinite(size) && size > MAX_UPLOAD_MB * 1024 * 1024) {
    await bucket.remove([storedPath]);
    return `Files may be at most ${MAX_UPLOAD_MB} MB.`;
  }
  return null;
}

// Strict positive integer from a request value: "12" or 12, never "12abc".
function toId(v) {
  const s = typeof v === 'number' ? String(v) : (typeof v === 'string' ? v.trim() : '');
  return /^[1-9]\d{0,15}$/.test(s) ? Number(s) : null;
}

module.exports = { BUCKET, ALLOWED_EXT, MAX_UPLOAD_MB, isIssuedPath, isSafeStoredPath, uploadProblem, toId };
