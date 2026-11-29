const { verifyToken } = require('../services/authService');

/**
 * Middleware: Verify Bearer JWT Token
 * Rejects unauthenticated requests with 401 Unauthorized
 */
function authenticateToken(req, res, next) {
  // 1. Check Authorization header
  let token = null;
  const authHeader = req.headers['authorization'] || req.headers['Authorization'];

  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.substring(7).trim();
  } else if (req.query && req.query.token) {
    // Fallback query token for browser view/download links
    token = String(req.query.token).trim();
  }

  if (!token) {
    return res.status(401).json({
      success: false,
      error: 'Access denied: Authentication token required.'
    });
  }

  const decoded = verifyToken(token);
  if (!decoded) {
    return res.status(401).json({
      success: false,
      error: 'Invalid or expired authentication session. Please sign in again.'
    });
  }

  // Attach verified user to request
  req.user = decoded;
  next();
}

/**
 * Middleware: Require specific role(s)
 * Rejects unauthorized users with 403 Forbidden
 */
function requireRole(allowedRoles = []) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required.'
      });
    }

    const userRole = (req.user.role || '').toLowerCase();
    const hasRole = allowedRoles.map(r => r.toLowerCase()).includes(userRole);

    if (!hasRole) {
      return res.status(403).json({
        success: false,
        error: 'Forbidden: Insufficient administrative privileges.'
      });
    }

    next();
  };
}

const requireAdmin = requireRole(['admin']);
const requireAdminOrBh = requireRole(['admin', 'bh']);

module.exports = {
  authenticateToken,
  requireRole,
  requireAdmin,
  requireAdminOrBh
};
