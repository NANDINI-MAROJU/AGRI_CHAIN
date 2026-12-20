const { validationResult } = require('express-validator');
const ApiError = require('../utils/ApiError');

function handleValidation(req, _res, next) {
  const result = validationResult(req);
  if (result.isEmpty()) return next();
  const details = result.array().map((error) => ({
    field: error.path || error.param,
    message: error.msg,
  }));
  return next(ApiError.unprocessable('Please correct the highlighted fields', 'VALIDATION_ERROR', details));
}

/** Appends the validation result handler to a list of express-validator checks. */
function validate(checks) {
  return [...checks, handleValidation];
}

module.exports = { validate, handleValidation };
