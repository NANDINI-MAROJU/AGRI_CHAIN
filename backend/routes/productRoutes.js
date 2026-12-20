const express = require('express');
const { body, param, query } = require('express-validator');
const {
  createProduct,
  listProducts,
  getProduct,
  trackProduct,
  getHistory,
} = require('../controllers/productController');
const { validate } = require('../middleware/validate');
const { protect, authorize } = require('../middleware/auth');
const { CATEGORIES } = require('../utils/constants');

const router = express.Router();

const produceIdParam = param('produceId')
  .trim()
  .toUpperCase()
  .matches(/^AGRI-\d{4}-[A-Z0-9]{4,10}$/)
  .withMessage('Produce id must look like AGRI-2026-ABCD12');

// Public consumer verification (no auth, no private data)
router.get('/track/:produceId', validate([produceIdParam]), trackProduct);

router.get('/:id/history', protect, validate([param('id').notEmpty()]), getHistory);

router.post(
  '/',
  protect,
  authorize('farmer'),
  validate([
    body('name').trim().isLength({ min: 2, max: 120 }).withMessage('Produce name is required'),
    body('category').isIn(CATEGORIES).withMessage('Choose a valid category'),
    body('initialQuantity')
      .isFloat({ gt: 0, max: 10000000 })
      .withMessage('Quantity must be a positive number'),
    body('pricePerKg')
      .optional({ values: 'falsy' })
      .isFloat({ min: 0, max: 100000000 })
      .withMessage('Price per kg must be zero or greater'),
    body('harvestDate').isISO8601().withMessage('Harvest date is required'),
    body('farmLocation').trim().isLength({ min: 2, max: 200 }).withMessage('Farm location is required'),
    body('farmerName').optional({ values: 'falsy' }).trim().isLength({ max: 120 }),
    body('quality').optional({ values: 'falsy' }).trim().isLength({ max: 120 }),
    body('description').optional({ values: 'falsy' }).trim().isLength({ max: 1000 }),
  ]),
  createProduct
);

router.get(
  '/',
  protect,
  validate([
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('category').optional().isIn(CATEGORIES),
  ]),
  listProducts
);

router.get('/:id', protect, validate([param('id').notEmpty()]), getProduct);

module.exports = router;
