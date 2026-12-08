import dotenv from 'dotenv';
import { parseProxyUrls } from './proxy.js';

dotenv.config();

export const config = {
  server: {
    port: parseInt(process.env.PORT) || 3000,
    env: process.env.NODE_ENV || 'development'
  },

  logging: {
    level: process.env.LOG_LEVEL || 'info',
    file: process.env.LOG_FILE || 'logs/app.log'
  },

  proxy: {
    urls: parseProxyUrls(process.env.PROXY_URLS)
  },
};
