#!/usr/bin/env node

import { startServer } from './server.js';
import { logger } from './utils/logger.js';

startServer().catch((error) => {
  logger.error(`Fatal error: ${error.message}`);
  process.exit(1);
});
