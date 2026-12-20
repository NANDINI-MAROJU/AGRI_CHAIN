const express = require('express');
const { listEvents, getEvent } = require('../controllers/eventController');
const { protect, authorize } = require('../middleware/auth');

const router = express.Router();
router.use(protect, authorize('admin'));

router.get('/', listEvents);
router.get('/:id', getEvent);

module.exports = router;
