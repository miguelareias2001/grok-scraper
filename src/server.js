import express from 'express';
import { config } from './config/index.js';
import { logger } from './utils/logger.js';
import { errorHandler } from './middleware/errorHandler.js';
import scrapeRoutes from './routes/scrape.js';

const app = express();

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use((req, res, next) => {
  logger.info(`${req.method} ${req.path}`);
  next();
});

app.use('/api/v1/scrape', scrapeRoutes);

app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString()
  });
});

app.get('/', (req, res) => {
  res.json({
    name: 'Grok Scraper API',
    version: '1.0.0',
    endpoints: {
      scrape: 'POST /api/v1/scrape/grok',
      health: 'GET /health'
    }
  });
});

app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: 'Endpoint not found'
  });
});

app.use(errorHandler);

export async function startServer() {
  try {
    logger.info('Initializing Grok Scraper...');

    const server = app.listen(config.server.port, () => {
      logger.info(`Grok Scraper running on http://localhost:${config.server.port}`);
      logger.info(`Environment: ${config.server.env}`);
      logger.info(`Endpoints:`);
      logger.info(`  POST http://localhost:${config.server.port}/api/v1/scrape/grok`);
      logger.info(`  GET  http://localhost:${config.server.port}/health`);
    });

    const shutdown = async (signal) => {
      logger.info(`Received ${signal}, shutting down...`);
      server.close(() => {
        logger.info('Server closed');
        process.exit(0);
      });
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));

  } catch (error) {
    logger.error(`Failed to start server: ${error.message}`);
    process.exit(1);
  }
}
