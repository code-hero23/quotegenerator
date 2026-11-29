const express = require('express');
const router = express.Router();
const dbService = require('../services/db');
const { authenticateToken } = require('../middleware/auth');

// GET /api/clients - Protected: Authenticated users only
router.get('/', authenticateToken, async (req, res) => {
  try {
    const clients = await dbService.getClients();
    res.json({ success: true, count: clients.length, data: clients });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST /api/clients - Protected: Authenticated users only
router.post('/', authenticateToken, async (req, res) => {
  try {
    const client = await dbService.upsertClient(req.body);
    res.status(201).json({ success: true, data: client });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message });
  }
});

module.exports = router;
