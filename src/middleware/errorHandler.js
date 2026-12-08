import { logger } from '../utils/logger.js';

export function errorHandler(err, req, res, next) {
  logger.error(`Error: ${err.message}`, { stack: err.stack });

  res.status(err.status || 500).json({
    success: false,
    error: err.message || 'Internal server error',
    type: err.type || 'UNKNOWN'
  });
}
