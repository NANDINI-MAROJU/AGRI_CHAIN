const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { config } = require('../config/env');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');

function signToken(user) {
  return jwt.sign(
    { sub: String(user._id), role: user.role, name: user.name },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn, issuer: 'agrichain' }
  );
}

const protect = asyncHandler(async (req, _res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : null;

  if (!token) {
    throw ApiError.unauthorized('Please sign in to continue');
  }

  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret, { issuer: 'agrichain' });
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      throw ApiError.unauthorized('Your session has expired. Please sign in again.', 'TOKEN_EXPIRED');
    }
    throw ApiError.unauthorized('Invalid authentication token', 'INVALID_TOKEN');
  }

  const user = await User.findById(payload.sub);
  if (!user) {
    throw ApiError.unauthorized('The account for this session no longer exists', 'USER_NOT_FOUND');
  }
  if (user.status !== 'active') {
    throw ApiError.forbidden(
      `This account is ${user.status}. Please contact the administrator.`,
      'ACCOUNT_DISABLED'
    );
  }

  req.user = user;
  req.token = token;
  return next();
});

function authorize(...roles) {
  return (req, _res, next) => {
    if (!req.user) return next(ApiError.unauthorized());
    if (roles.length && !roles.includes(req.user.role)) {
      return next(
        ApiError.forbidden(
          `This action requires one of the following roles: ${roles.join(', ')}. Your role is ${req.user.role}.`,
          'ROLE_FORBIDDEN'
        )
      );
    }
    return next();
  };
}

const isAdmin = authorize('admin');

module.exports = { protect, authorize, isAdmin, signToken };
