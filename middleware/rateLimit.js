// Minimal in-memory fixed-window rate limiter, enough to stop credential
// stuffing / brute force on the auth endpoints of a single-instance API.
export const rateLimit = ({
  windowMs,
  max,
  message,
  keyGenerator,
  // When true, only failed responses count, so a legitimate client that keeps
  // re-authenticating successfully is never locked out.
  skipSuccessfulRequests = false,
}) => {
  const hits = new Map();

  return (req, res, next) => {
    const now = Date.now();
    const key = keyGenerator ? keyGenerator(req) : req.ip;
    const entry = hits.get(key);

    if (!entry || now > entry.resetAt) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
    } else {
      entry.count += 1;
      if (entry.count > max) {
        res.set("Retry-After", Math.ceil((entry.resetAt - now) / 1000));
        return res.status(429).json({ error: message || "Too many requests" });
      }
    }

    if (skipSuccessfulRequests) {
      res.on("finish", () => {
        const current = hits.get(key);
        if (current && res.statusCode < 400) {
          current.count = Math.max(0, current.count - 1);
        }
      });
    }

    // Opportunistic cleanup so the map cannot grow without bound.
    if (hits.size > 10000) {
      for (const [k, v] of hits) if (now > v.resetAt) hits.delete(k);
    }

    next();
  };
};
