const express = require('express');
const { body, param } = require('express-validator');
const {
  status,
  history,
  verify,
  retryRegistration,
  recordEventRetry,
} = require('../controllers/blockchainController');
const { validate } = require('../middleware/validate');
const { protect, authorize } = require('../middleware/auth');

const router = express.Router();

const produceId = (location = 'body') =>
  (location === 'body' ? body : param)('produceId')
    .trim()
    .toUpperCase()
    .matches(/^AGRI-\d{4}-[A-Z0-9]{4,10}$/)
    .withMessage('Enter a valid produce id');

router.get('/status', status);

// Public consumer verification
router.get(
  '/verify/:produceId',
  validate([
    param('produceId')
      .trim()
      .toUpperCase()
      .matches(/^AGRI-\d{4}-[A-Z0-9]{4,10}$/)
      .withMessage('Enter a valid produce id'),
  ]),
  verify
);

router.get(
  '/history/:produceId',
  protect,
  validate([
    param('produceId')
      .trim()
      .toUpperCase()
      .matches(/^AGRI-\d{4}-[A-Z0-9]{4,10}$/)
      .withMessage('Enter a valid produce id'),
  ]),
  history
);

router.post(
  '/register',
  protect,
  authorize('farmer', 'admin'),
  validate([produceId('body')]),
  retryRegistration
);

router.post(
  '/record-event',
  protect,
  authorize('admin'),
  validate([
    produceId('body'),
    body('eventId').optional({ values: 'falsy' }).isMongoId(),
  ]),
  recordEventRetry
);

module.exports = router;
