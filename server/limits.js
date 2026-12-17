// ---------------------------------------------------------------------------
// Small in-memory rate limiters.
//
// Kept per server instance, so on Vercel each instance counts on its own and a
// cold start resets the count: a brake on abuse, not an exact meter. Every
// limiter is keyed per caller (an IP, a username), never per workspace, so one
// member's burst can only ever lock out that member -- not their colleagues.
// ---------------------------------------------------------------------------

function createLimiter({ windowMs, max, maxKeys = 10_000 }) {
  const entries = new Map(); // key -> { count, start }

  function current(key) {
    const now = Date.now();
    let e = entries.get(key);
    if (!e || now - e.start > windowMs) {
      e = { count: 0, start: now };
      entries.set(key, e);
    }
    // Bound the memory a flood of distinct keys can take.
    if (entries.size > maxKeys) {
      for (const [k, v] of entries) {
        if (now - v.start > windowMs) entries.delete(k);
      }
      if (entries.size > maxKeys) entries.clear();
    }
    return e;
  }

  return {
    // Count one event; false when the key is over its limit.
    hit(key) {
      const e = current(String(key));
      e.count++;
      return e.count <= max;
    },
    // Over the limit already, without counting this call.
    blocked(key) {
      const e = entries.get(String(key));
      return !!e && Date.now() - e.start <= windowMs && e.count >= max;
    },
    reset(key) { entries.delete(String(key)); },
  };
}

// The caller's address. On Vercel x-real-ip / x-forwarded-for are set by the
// platform; locally they are absent and req.ip is used.
function clientIp(req) {
  return String(req.headers['x-real-ip']
    || req.headers['x-forwarded-for']?.split(',')[0]
    || req.ip || 'unknown').trim();
}

// Express middleware: `max` requests per `windowMs` for each signed-in user
// (falling back to the IP), answering 429 past it.
function perUserLimit({ windowMs, max, message }) {
  const limiter = createLimiter({ windowMs, max });
  return function (req, res, next) {
    const key = req.user?.username || clientIp(req);
    if (!limiter.hit(key)) {
      return res.status(429).json({ error: message || 'Too many requests. Try again later.' });
    }
    next();
  };
}

// ---------------------------------------------------------------------------
// A limiter shared by every server instance, for the counts that guard
// passwords (login, change-password). An attacker spread over many Vercel
// instances, or one who waits for a cold start, gets no extra guesses.
//
// The counter lives in the rate_limits table, behind three SQL functions
// (scripts/add-security-log-and-limits.sql). Keys are stored as SHA-256
// hashes, so the table holds no e-mail address or IP. Until the script has
// been run -- or if the database cannot be reached -- it falls back to the
// in-memory limiter above, so login never depends on it.
// ---------------------------------------------------------------------------
const crypto = require('crypto');
let sharedState = 'unknown'; // 'unknown' | 'on' | 'off'

function sharedLimiter({ name, windowMs, max }) {
  const local = createLimiter({ windowMs, max });
  const seconds = Math.ceil(windowMs / 1000);
  const keyOf = (key) => crypto.createHash('sha256').update(`${name}:${key}`).digest('hex');

  async function rpc(fn, args) {
    if (sharedState === 'off') return null;
    try {
      const supabase = require('./db');
      const { data, error } = await supabase.rpc(fn, args);
      if (error) {
        // The functions do not exist yet: stop asking until the next deploy.
        if (/does not exist|could not find the function|PGRST202/i.test(`${error.code} ${error.message}`)) {
          if (sharedState !== 'off') {
            console.warn('limits: rate-limit functions missing; run scripts/add-security-log-and-limits.sql. Using per-instance limits.');
          }
          sharedState = 'off';
        } else {
          console.error(`limits: ${fn} failed:`, error.message);
        }
        return null;
      }
      sharedState = 'on';
      return data;
    } catch (err) {
      console.error(`limits: ${fn} failed:`, err && err.message);
      return null;
    }
  }

  return {
    // Count one event; false when the key is over its limit.
    async hit(key) {
      const n = await rpc('hit_rate_limit', { p_key: keyOf(key), p_window_seconds: seconds });
      if (typeof n === 'number') return n <= max;
      return local.hit(key);
    },
    // Over the limit already, without counting this call.
    async blocked(key) {
      const n = await rpc('peek_rate_limit', { p_key: keyOf(key) });
      if (typeof n === 'number') return n >= max;
      return local.blocked(key);
    },
    async reset(key) {
      local.reset(key);
      await rpc('reset_rate_limit', { p_key: keyOf(key) });
    },
  };
}

module.exports = { createLimiter, sharedLimiter, clientIp, perUserLimit };
