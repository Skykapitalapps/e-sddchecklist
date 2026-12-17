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

module.exports = { createLimiter, clientIp, perUserLimit };
