const buckets = new Map();

setInterval(() => {
  const now = Date.now();
  for (const [k, v] of buckets.entries()) {
    if (v.resetAt <= now) buckets.delete(k);
  }
}, 5 * 60 * 1000).unref();

function createRateLimiter({ windowMs = 60 * 1000, max = 60, keyPrefix = 'global', message = 'Rate limit exceeded. Please try again shortly.' } = {}) {
  return (req, res, next) => {
    const ip = req.ip || req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'local';
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();
    let entry = buckets.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      buckets.set(key, entry);
    }
    entry.count += 1;
    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, max - entry.count)));

    if (entry.count > max) {
      res.setHeader('Retry-After', String(Math.max(1, Math.ceil((entry.resetAt - now) / 1000))));
      return res.status(429).json({ status: 0, message });
    }
    return next();
  };
}

const authLimiter = createRateLimiter({ windowMs: 5 * 60 * 1000, max: 60, keyPrefix: 'auth', message: 'Too many authentication attempts.' });
const aiLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 25, keyPrefix: 'ai', message: 'AI query rate limit exceeded.' });
const uploadLimiter = createRateLimiter({ windowMs: 5 * 60 * 1000, max: 40, keyPrefix: 'upload', message: 'Upload rate limit exceeded.' });
const webhookLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 120, keyPrefix: 'webhook', message: 'Webhook rate limit exceeded.' });

module.exports = { createRateLimiter, authLimiter, aiLimiter, uploadLimiter, webhookLimiter };
