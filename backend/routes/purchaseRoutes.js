const express = require('express');
const { body, param, query } = require('express-validator');
const { createPurchase, getPurchase } = require('../controllers/purchaseController');
const { validate } = require('../middleware/validate');
const { PAYMENT_METHODS } = require('../utils/constants');

const router = express.Router();

/**
 * Public demo checkout. No account or JWT is required: a consumer can scan a
 * QR label, place an order and receive a blockchain-backed confirmation.
 * Buyer contact details are stored off-chain and are never returned publicly.
 */
router.post(
  '/',
  validate([
    body('produceId')
      .trim()
      .toUpperCase()
      .matches(/^AGRI-\d{4}-[A-Z0-9]{4,10}$/)
      .withMessage('Enter a valid produce id'),
    body('quantityKg').isFloat({ gt: 0, max: 10000000 }).withMessage('Purchase quantity must be greater than zero'),
    body('buyerName').trim().isLength({ min: 2, max: 120 }).withMessage('Buyer name is required'),
    body('buyerPhone').optional({ values: 'falsy' }).trim().isLength({ max: 30 }),
    body('buyerEmail').optional({ values: 'falsy' }).isEmail().normalizeEmail().withMessage('Enter a valid email'),
    body('deliveryAddress').optional({ values: 'falsy' }).trim().isLength({ max: 300 }),
    body('paymentMethod').optional({ values: 'falsy' }).isIn(PAYMENT_METHODS).withMessage('Choose a valid payment method'),
  ]),
  createPurchase
);

router.get(
  '/:orderNumber',
  validate([
    param('orderNumber').trim().toUpperCase().notEmpty().withMessage('Order number is required'),
    query('produceId').optional().toUpperCase(),
  ]),
  getPurchase
);

module.exports = router;
