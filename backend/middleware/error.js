const ApiError = require('../utils/ApiError');
const { config } = require('../config/env');

function notFound(req, _res, next) {
  next(ApiError.notFound(`Route ${req.method} ${req.originalUrl} does not exist`, 'ROUTE_NOT_FOUND'));
}

// eslint-disable-next-line no-unused-vars
function errorHandler(error, req, res, _next) {
  let statusCode = error.statusCode || 500;
  let message = error.message || 'Internal server error';
  let code = error.code || 'INTERNAL_ERROR';
  let details = error.details;

  // Mongoose validation
  if (error.name === 'ValidationError' && error.errors) {
    statusCode = 422;
    code = 'VALIDATION_ERROR';
    message = 'Database validation failed';
    details = Object.values(error.errors).map((item) => ({
      field: item.path,
      message: item.message,
    }));
  }

  // Invalid ObjectId
  if (error.name === 'CastError') {
    statusCode = 400;
    code = 'INVALID_ID';
    message = `Invalid value for ${error.path}`;
  }

  // Duplicate key
  if (error.code === 11000 || error.code === 11001) {
    statusCode = 409;
    code = 'DUPLICATE_KEY';
    const field = Object.keys(error.keyValue || error.keyPattern || {})[0] || 'field';
    message =
      field === 'produceId'
        ? 'This produce id already exists. Please try again.'
        : field === 'email'
          ? 'An account with this email already exists.'
          : `A record with this ${field} already exists.`;
    details = error.keyValue ? [{ field, message }] : undefined;
  }

  if (error.name === 'JsonWebTokenError') {
    statusCode = 401;
    code = 'INVALID_TOKEN';
    message = 'Invalid authentication token';
  }

  if (error.type === 'entity.parse.failed') {
    statusCode = 400;
    code = 'INVALID_JSON';
    message = 'Request body contains invalid JSON';
  }

  if (statusCode >= 500 && config.env !== 'test') {
    console.error(`[error] ${req.method} ${req.originalUrl} ->`, error);
  }

  const body = {
    success: false,
    message,
    code,
    ...(details ? { details } : {}),
    ...(config.env === 'development' && statusCode >= 500 ? { stack: error.stack } : {}),
  };

  res.status(statusCode).json(body);
}

module.exports = { notFound, errorHandler };
