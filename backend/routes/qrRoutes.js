const express = require('express');
const { param } = require('express-validator');
const { getQr } = require('../controllers/qrController');
const { validate } = require('../middleware/validate');

const router = express.Router();

router.get(
  '/:produceId',
  validate([
    param('produceId')
      .trim()
      .toUpperCase()
      .matches(/^AGRI-\d{4}-[A-Z0-9]{4,10}$/)
      .withMessage('Enter a valid produce id'),
  ]),
  getQr
);

module.exports = router;
