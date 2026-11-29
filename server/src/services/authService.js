const crypto = require('crypto');

// Secret for HMAC-SHA256 JWT signing (can be overridden via environment variable)
const JWT_SECRET = process.env.JWT_SECRET || 'cookscape_jwt_secret_key_2026_x89f_quotegenerator_secure_token';

/**
 * Standard RFC 7519 Base64URL encoding/decoding without external dependencies
 */
function base64UrlEncode(str) {
  return Buffer.from(str)
    .toString('base64url');
}

function base64UrlDecode(str) {
  return Buffer.from(str, 'base64url').toString('utf8');
}

/**
 * Generates a signed HMAC-SHA256 JWT
 * @param {Object} payload - User claims { id, username, role, name, email }
 * @param {number} [expiresInSeconds=604800] - 7 days by default
 * @returns {string} - JWT string "header.payload.signature"
 */
function generateToken(payload, expiresInSeconds = 604800) {
  const header = { alg: 'HS256', typ: 'JWT' };
  const now = Math.floor(Date.now() / 1000);
  const fullPayload = {
    ...payload,
    iat: now,
    exp: now + expiresInSeconds
  };

  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(JSON.stringify(fullPayload));

  const signature = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${encodedHeader}.${encodedPayload}`)
    .digest('base64url');

  return `${encodedHeader}.${encodedPayload}.${signature}`;
}

/**
 * Verifies a JWT token signature and expiration
 * @param {string} token
 * @returns {Object|null} - Decoded payload or null if invalid/expired
 */
function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;

  const parts = token.trim().split('.');
  if (parts.length !== 3) return null;

  const [encodedHeader, encodedPayload, signature] = parts;

  // Recompute expected signature
  const expectedSignature = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${encodedHeader}.${encodedPayload}`)
    .digest('base64url');

  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expectedSignature);

  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null; // Signature mismatch (tampered token)
  }

  try {
    const payload = JSON.parse(base64UrlDecode(encodedPayload));
    const now = Math.floor(Date.now() / 1000);

    if (payload.exp && payload.exp < now) {
      return null; // Expired token
    }

    return payload;
  } catch (err) {
    return null;
  }
}

/**
 * Hashes a password using PBKDF2-HMAC-SHA256 with a unique random 16-byte salt
 * @param {string} password
 * @returns {string} - "pbkdf2$salt$hash"
 */
function hashPassword(password) {
  if (!password) throw new Error('Password is required for hashing.');
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(String(password).trim(), salt, 10000, 32, 'sha256').toString('hex');
  return `pbkdf2$${salt}$${hash}`;
}

/**
 * Constant-time verification of password against stored hash (or legacy plaintext)
 * @param {string} password - Provided password
 * @param {string} storedPassword - Stored password from DB
 * @returns {boolean}
 */
function verifyPassword(password, storedPassword) {
  if (!password || !storedPassword) return false;
  const cleanProvided = String(password).trim();
  const cleanStored = String(storedPassword).trim();

  // 1. PBKDF2 hashed password check
  if (cleanStored.startsWith('pbkdf2$')) {
    const parts = cleanStored.split('$');
    if (parts.length !== 3) return false;
    const [, salt, expectedHash] = parts;

    const computedHash = crypto.pbkdf2Sync(cleanProvided, salt, 10000, 32, 'sha256').toString('hex');
    const bufA = Buffer.from(expectedHash, 'hex');
    const bufB = Buffer.from(computedHash, 'hex');

    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  }

  // 2. Constant-time check for legacy un-hashed password (prior to migration)
  const bufProvided = Buffer.from(cleanProvided);
  const bufStored = Buffer.from(cleanStored);

  if (bufProvided.length !== bufStored.length) return false;
  return crypto.timingSafeEqual(bufProvided, bufStored);
}

module.exports = {
  generateToken,
  verifyToken,
  hashPassword,
  verifyPassword
};
