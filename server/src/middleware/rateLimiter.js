/**
 * In-memory sliding-window rate limiter for brute-force login protection
 * Max 5 failed attempts per IP per 15 minutes
 */
const failedAttempts = new Map();
const MAX_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000; // 15 minutes

// Periodic cleanup of stale tracking entries every 10 minutes
setInterval(() => {
  const now = Date.now();
  for (const [ip, data] of failedAttempts.entries()) {
    if (now - data.firstAttempt > WINDOW_MS && now - data.lastAttempt > WINDOW_MS) {
      failedAttempts.delete(ip);
    }
  }
}, 10 * 60 * 1000).unref();

function getClientIp(req) {
  return req.headers['x-forwarded-for']?.split(',')[0]?.trim() ||
    req.socket?.remoteAddress ||
    req.ip ||
    '127.0.0.1';
}

function loginRateLimiter(req, res, next) {
  const ip = getClientIp(req);
  const now = Date.now();
  const record = failedAttempts.get(ip);

  if (record) {
    // Check if the current tracking window has expired
    if (now - record.firstAttempt > WINDOW_MS) {
      failedAttempts.delete(ip);
    } else if (record.count >= MAX_ATTEMPTS) {
      const waitMinutes = Math.ceil((WINDOW_MS - (now - record.firstAttempt)) / 60000);
      return res.status(429).json({
        success: false,
        error: `Too many failed login attempts. Account temporarily locked for security. Please try again in ${waitMinutes} minute(s).`
      });
    }
  }

  next();
}

function recordFailedLogin(req) {
  const ip = getClientIp(req);
  const now = Date.now();
  const record = failedAttempts.get(ip);

  if (!record || now - record.firstAttempt > WINDOW_MS) {
    failedAttempts.set(ip, { count: 1, firstAttempt: now, lastAttempt: now });
  } else {
    record.count += 1;
    record.lastAttempt = now;
  }
}

function recordSuccessfulLogin(req) {
  const ip = getClientIp(req);
  failedAttempts.delete(ip);
}

module.exports = {
  loginRateLimiter,
  recordFailedLogin,
  recordSuccessfulLogin
};
