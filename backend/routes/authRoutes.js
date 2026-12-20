const express = require('express');
const { body } = require('express-validator');
const { register, login, profile } = require('../controllers/authController');
const { validate } = require('../middleware/validate');
const { protect } = require('../middleware/auth');
const { loginLimiter, registerLimiter } = require('../middleware/rateLimit');
const { SELF_REGISTER_ROLES } = require('../utils/constants');

const router = express.Router();

router.post(
  '/register',
  registerLimiter,
  validate([
    body('name').trim().isLength({ min: 2, max: 80 }).withMessage('Name must be 2-80 characters'),
    body('email').trim().isEmail().withMessage('Enter a valid email address').normalizeEmail(),
    body('password')
      .isLength({ min: 8, max: 72 })
      .withMessage('Password must be 8-72 characters'),
    body('role')
      .isIn(SELF_REGISTER_ROLES)
      .withMessage('Choose a valid role'),
    body('phone').optional({ values: 'falsy' }).trim().isLength({ max: 20 }),
    body('address').optional({ values: 'falsy' }).trim().isLength({ max: 250 }),
    body('organization').optional({ values: 'falsy' }).trim().isLength({ max: 120 }),
    body('walletAddress')
      .optional({ values: 'falsy' })
      .isEthereumAddress()
      .withMessage('Enter a valid Ethereum wallet address'),
  ]),
  register
);

router.post(
  '/login',
  loginLimiter,
  validate([
    body('email').trim().isEmail().withMessage('Enter a valid email address').normalizeEmail(),
    body('password').notEmpty().withMessage('Password is required'),
  ]),
  login
);

router.get('/profile', protect, profile);

module.exports = router;
