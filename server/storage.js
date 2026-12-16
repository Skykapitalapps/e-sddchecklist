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

module.exports = { BUCKET, ALLOWED_EXT, MAX_UPLOAD_MB, isIssuedPath };
