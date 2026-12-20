const express = require('express');
const { body, param } = require('express-validator');
const {
  listUsers,
  getUser,
  updateUser,
  updateProfile,
  updateStatus,
} = require('../controllers/userController');
const { validate } = require('../middleware/validate');
const { protect, authorize } = require('../middleware/auth');
const { ALL_ROLES } = require('../utils/constants');

const router = express.Router();

const profileFields = [
  body('name').optional().trim().isLength({ min: 2, max: 80 }),
  body('phone').optional({ values: 'falsy' }).trim().isLength({ max: 20 }),
  body('address').optional({ values: 'falsy' }).trim().isLength({ max: 250 }),
  body('organization').optional({ values: 'falsy' }).trim().isLength({ max: 120 }),
  body('walletAddress')
    .optional({ values: 'falsy' })
    .isEthereumAddress()
    .withMessage('Enter a valid Ethereum wallet address'),
];

router.use(protect);

router.get('/', authorize('admin'), listUsers);
router.get('/:id', validate([param('id').isMongoId().withMessage('Invalid user id')]), getUser);

router.put(
  '/profile',
  validate(profileFields),
  updateProfile
);

router.put(
  '/:id',
  validate([
    param('id').isMongoId().withMessage('Invalid user id'),
    body('email').optional().isEmail().normalizeEmail(),
    body('role').optional().isIn(ALL_ROLES),
    body('status').optional().isIn(['active', 'inactive', 'suspended']),
    ...profileFields,
  ]),
  updateUser
);

router.patch(
  '/:id/status',
  authorize('admin'),
  validate([
    param('id').isMongoId().withMessage('Invalid user id'),
    body('status').isIn(['active', 'inactive', 'suspended']).withMessage('Invalid status'),
  ]),
  updateStatus
);

module.exports = router;
