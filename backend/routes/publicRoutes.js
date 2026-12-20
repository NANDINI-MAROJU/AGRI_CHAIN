const express = require('express');
const { stats, featured, health } = require('../controllers/publicController');

const router = express.Router();

router.get('/stats', stats);
router.get('/featured', featured);
router.get('/health', health);

module.exports = router;
