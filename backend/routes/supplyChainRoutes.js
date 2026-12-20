const express = require('express');
const { body, param, query } = require('express-validator');
const {
  recordCollection,
  recordTransportDispatch,
  recordTransportDelivery,
  recordWarehouse,
  recordDistribution,
  recordRetail,
  listTransports,
  getTransport,
  listWarehouseRecords,
} = require('../controllers/supplyChainController');
const { validate } = require('../middleware/validate');
const { protect, authorize } = require('../middleware/auth');

const router = express.Router();

const produceId = () =>
  body('produceId')
    .trim()
    .toUpperCase()
    .matches(/^AGRI-\d{4}-[A-Z0-9]{4,10}$/)
    .withMessage('Enter a valid produce id');

const optionalDate = (field) =>
  body(field).optional({ values: 'falsy' }).isISO8601().withMessage(`${field} must be a valid date`);

router.use(protect);

/* -------------------------------------------------------------------------- */
/* Stage transitions                                                          */
/* -------------------------------------------------------------------------- */

router.post(
  '/collection',
  authorize('collection', 'admin'),
  validate([
    produceId(),
    body('receivedQuantity')
      .isFloat({ gt: 0 })
      .withMessage('Received quantity must be greater than zero'),
    body('pricePerKg').optional({ values: 'falsy' }).isFloat({ min: 0 }).withMessage('Price per kg must be zero or greater'),
    body('location').trim().isLength({ min: 2, max: 200 }).withMessage('Collection location is required'),
    body('quality').optional({ values: 'falsy' }).trim().isLength({ max: 120 }),
    optionalDate('collectionDate'),
    body('remarks').optional({ values: 'falsy' }).trim().isLength({ max: 1000 }),
  ]),
  recordCollection
);

router.post(
  '/transport',
  authorize('transporter', 'admin'),
  validate([
    produceId(),
    body('vehicleNumber').trim().isLength({ min: 2, max: 30 }).withMessage('Vehicle number is required'),
    body('destination').trim().isLength({ min: 2, max: 200 }).withMessage('Destination is required'),
    body('source').optional({ values: 'falsy' }).trim().isLength({ max: 200 }),
    body('quantityLoaded').optional({ values: 'falsy' }).isFloat({ gt: 0 }),
    body('pricePerKg').optional({ values: 'falsy' }).isFloat({ min: 0 }).withMessage('Price per kg must be zero or greater'),
    optionalDate('dispatchDate'),
    optionalDate('expectedDeliveryDate'),
    body('driverName').optional({ values: 'falsy' }).trim().isLength({ max: 80 }),
    body('driverPhone').optional({ values: 'falsy' }).trim().isLength({ max: 20 }),
    body('currentLocation').optional({ values: 'falsy' }).trim().isLength({ max: 200 }),
    body('remarks').optional({ values: 'falsy' }).trim().isLength({ max: 1000 }),
  ]),
  recordTransportDispatch
);

router.post(
  '/transport/deliver',
  authorize('transporter', 'admin'),
  validate([
    produceId(),
    body('deliveredQuantity').optional({ values: 'falsy' }).isFloat({ gt: 0 }),
    body('pricePerKg').optional({ values: 'falsy' }).isFloat({ min: 0 }).withMessage('Price per kg must be zero or greater'),
    optionalDate('deliveredAt'),
    body('location').optional({ values: 'falsy' }).trim().isLength({ max: 200 }),
    body('remarks').optional({ values: 'falsy' }).trim().isLength({ max: 1000 }),
  ]),
  recordTransportDelivery
);

router.post(
  '/warehouse',
  authorize('warehouse', 'admin'),
  validate([
    produceId(),
    body('warehouseName').trim().isLength({ min: 2, max: 120 }).withMessage('Warehouse name is required'),
    body('location').trim().isLength({ min: 2, max: 200 }).withMessage('Warehouse location is required'),
    body('receivedQuantity').optional({ values: 'falsy' }).isFloat({ gt: 0 }),
    body('pricePerKg').optional({ values: 'falsy' }).isFloat({ min: 0 }).withMessage('Price per kg must be zero or greater'),
    optionalDate('storageDate'),
    body('temperature').optional({ values: 'falsy' }).isFloat({ min: -50, max: 60 }),
    body('humidity').optional({ values: 'falsy' }).isFloat({ min: 0, max: 100 }),
    body('qualityStatus').optional().isIn(['Excellent', 'Good', 'Fair', 'Damaged']),
    body('storageConditions').optional({ values: 'falsy' }).trim().isLength({ max: 300 }),
    body('remarks').optional({ values: 'falsy' }).trim().isLength({ max: 1000 }),
  ]),
  recordWarehouse
);

router.post(
  '/distribution',
  authorize('distributor', 'admin'),
  validate([
    produceId(),
    body('receivedQuantity').optional({ values: 'falsy' }).isFloat({ gt: 0 }),
    body('distributionQuantity')
      .isFloat({ gt: 0 })
      .withMessage('Distribution quantity must be greater than zero'),
    body('pricePerKg').optional({ values: 'falsy' }).isFloat({ min: 0 }).withMessage('Price per kg must be zero or greater'),
    body('destination').trim().isLength({ min: 2, max: 200 }).withMessage('Destination is required'),
    body('distributorName').optional({ values: 'falsy' }).trim().isLength({ max: 120 }),
    optionalDate('dispatchDate'),
    body('vehicleNumber').optional({ values: 'falsy' }).trim().isLength({ max: 30 }),
    body('remarks').optional({ values: 'falsy' }).trim().isLength({ max: 1000 }),
  ]),
  recordDistribution
);

router.post(
  '/retail',
  authorize('retailer', 'admin'),
  validate([
    produceId(),
    body('receivedQuantity').optional({ values: 'falsy' }).isFloat({ gt: 0 }),
    body('pricePerKg').optional({ values: 'falsy' }).isFloat({ min: 0 }).withMessage('Price per kg must be zero or greater'),
    body('shopName').trim().isLength({ min: 2, max: 120 }).withMessage('Shop name is required'),
    body('location').trim().isLength({ min: 2, max: 200 }).withMessage('Shop location is required'),
    optionalDate('receivedDate'),
    body('availableForConsumers').optional().isBoolean().toBoolean(),
    body('remarks').optional({ values: 'falsy' }).trim().isLength({ max: 1000 }),
  ]),
  recordRetail
);

/* -------------------------------------------------------------------------- */
/* Read helpers                                                               */
/* -------------------------------------------------------------------------- */

router.get(
  '/transports',
  validate([
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
  ]),
  listTransports
);
router.get('/transports/:produceId', validate([param('produceId').notEmpty()]), getTransport);
router.get(
  '/warehouses',
  validate([
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
  ]),
  listWarehouseRecords
);

module.exports = router;
