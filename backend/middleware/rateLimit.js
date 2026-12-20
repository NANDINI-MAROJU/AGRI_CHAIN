const rateLimit = require('express-rate-limit');

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 40,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  // Only failed attempts count towards the limit. Successful sign-ins (which
  // happen repeatedly during demos, tests and role switching) are ignored.
  skipSuccessfulRequests: true,
  message: {
    success: false,
    message: 'Too many login attempts. Please wait 15 minutes and try again.',
    code: 'RATE_LIMITED',
  },
});

const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 80,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many accounts created from this IP. Please try again later.',
    code: 'RATE_LIMITED',
  },
});

module.exports = { loginLimiter, registerLimiter };
