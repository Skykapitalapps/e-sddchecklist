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

module.exports = { BUCKET, ALLOWED_EXT, MAX_UPLOAD_MB };
