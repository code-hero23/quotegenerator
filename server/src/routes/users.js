const express = require('express');
const router = express.Router();
const dbService = require('../services/db');
const { generateToken } = require('../services/authService');
const { authenticateToken, requireAdmin, requireAdminOrBh } = require('../middleware/auth');
const { loginRateLimiter, recordFailedLogin, recordSuccessfulLogin } = require('../middleware/rateLimiter');

// POST /api/users/login - Authenticate user with rate limiting and secure JWT issuance
router.post('/login', loginRateLimiter, async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      recordFailedLogin(req);
      return res.status(400).json({ success: false, error: 'Username and password are required.' });
    }

    const user = await dbService.authenticateUser(username, password);
    if (!user) {
      recordFailedLogin(req);
      console.warn(`[AUTH] Failed login attempt for username="${username}"`);
      return res.status(401).json({ success: false, error: 'Invalid username or password.' });
    }

    recordSuccessfulLogin(req);
    console.log(`[AUTH] Successful login: username="${username}", role="${user.role}", name="${user.name}"`);

    // Generate signed JWT token valid for 7 days
    const token = generateToken({
      id: user.id,
      username: user.username,
      role: user.role,
      name: user.name,
      email: user.email
    }, 604800);

    // Ensure password is never included in response
    delete user.password;

    res.json({
      success: true,
      message: 'Login successful',
      token,
      user
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ success: false, error: 'Authentication service error.' });
  }
});

// GET /api/users - List users (Protected: Admin or Business Head only)
router.get('/', authenticateToken, requireAdminOrBh, async (req, res) => {
  try {
    const callerRole = (req.user.role || '').toLowerCase();
    let queryScope = {};

    if (callerRole === 'admin') {
      // Admin can query any user or filter by role/userId
      const { userId, role } = req.query;
      queryScope = { userId, role };
    } else if (callerRole === 'bh') {
      // Business Head can only view their own team
      queryScope = { userId: req.user.id, role: 'bh' };
    }

    const users = await dbService.getUsers(queryScope);
    // Sanitize: ensure no sensitive password hashes are ever leaked
    const sanitized = users.map(u => {
      const copy = { ...u };
      delete copy.password;
      return copy;
    });

    res.json({ success: true, count: sanitized.length, data: sanitized });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST /api/users - Create new User (Protected: Admin or Business Head only)
router.post('/', authenticateToken, requireAdminOrBh, async (req, res) => {
  try {
    const callerRole = (req.user.role || '').toLowerCase();
    const { username, password, name, contactNumber, email, role, bhId, bhName } = req.body;

    if (!username || !password) {
      return res.status(400).json({ success: false, error: 'Username and password are required.' });
    }

    if (String(password).trim().length < 6) {
      return res.status(400).json({ success: false, error: 'Password must be at least 6 characters long.' });
    }

    // Business Head can only create team architects (fa / la) assigned to themselves
    let targetRole = role || 'fa';
    let assignedBhId = bhId;
    let assignedBhName = bhName;

    if (callerRole === 'bh') {
      if (targetRole === 'admin' || targetRole === 'bh') {
        return res.status(403).json({ success: false, error: 'Business Heads cannot create Administrator or Business Head accounts.' });
      }
      assignedBhId = req.user.id;
      assignedBhName = req.user.name || req.user.username;
    }

    const newUser = await dbService.createUser({
      username,
      password,
      name: name || username,
      contactNumber,
      email,
      role: targetRole,
      bhId: assignedBhId,
      bhName: assignedBhName
    });

    delete newUser.password;

    res.status(201).json({
      success: true,
      message: 'User created successfully',
      data: newUser
    });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message });
  }
});

// PUT /api/users/:id - Update user details (Protected: Admin or updating own profile)
router.put('/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const callerRole = (req.user.role || '').toLowerCase();
    const isSelf = req.user.id === id || req.user.username === id;

    // Only Admin can edit other users
    if (!isSelf && callerRole !== 'admin') {
      return res.status(403).json({ success: false, error: 'Forbidden: You do not have permission to modify this user account.' });
    }

    const { username, password, name, contactNumber, email, role, bhId, bhName } = req.body;

    // Non-admins cannot change user roles or elevate privileges
    let updateRole = role;
    if (callerRole !== 'admin') {
      updateRole = undefined;
    }

    if (password && String(password).trim().length < 6) {
      return res.status(400).json({ success: false, error: 'New password must be at least 6 characters long.' });
    }

    const updatedUser = await dbService.updateUser(id, {
      username,
      password,
      name,
      contactNumber,
      email,
      role: updateRole,
      bhId: callerRole === 'admin' ? bhId : undefined,
      bhName: callerRole === 'admin' ? bhName : undefined
    });

    delete updatedUser.password;

    res.json({
      success: true,
      message: 'User updated successfully',
      data: updatedUser
    });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message });
  }
});

// DELETE /api/users/:id - Delete user (Protected: Admin only)
router.delete('/:id', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;

    if (req.user.id === id || req.user.username === id) {
      return res.status(400).json({ success: false, error: 'Administrators cannot delete their own active account.' });
    }

    const success = await dbService.deleteUser(id);
    if (!success) {
      return res.status(404).json({ success: false, error: 'User not found or cannot be removed.' });
    }

    res.json({ success: true, message: 'User deleted successfully' });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message });
  }
});

module.exports = router;
