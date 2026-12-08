import { PlaywrightCrawler, Configuration, ProxyConfiguration } from 'crawlee';
import { grokRequestHandler } from './requestHandler.js';
import { backoffDelayMs } from './backoff.js';
import { chromium } from 'patchright';
import { config as appConfig } from '../config/index.js';

/**
 * Simplified Grok crawler following Crawlee.dev template pattern
 * Based on: https://crawlee.dev/js/docs/examples/playwright-crawler
 *
 * Processes an array of prompts sequentially and returns all results.
 *
 * @param {string[]} prompts - Array of prompt strings to process
 * @returns {Promise<Array>} Array of results for each prompt
 */
export async function scrapePrompts(prompts) {
    const resultMap = new Map();

    const config = new Configuration({
        persistCookiesPerSession: true,
    });

    config.set('requestHandlerTimeoutMillis', 180000);

    // Each session is pinned to one proxy, so retiring a session rotates the IP
    const proxyConfiguration = appConfig.proxy.urls.length > 0
        ? new ProxyConfiguration({ proxyUrls: appConfig.proxy.urls })
        : undefined;

    const crawler = new PlaywrightCrawler({
        launchContext: {
            launcher: chromium,
            launchOptions: {
                headless: false,
                channel: 'chrome',
                args: ['--disable-blink-features=AutomationControlled'],
            }
        },

        proxyConfiguration,
        maxConcurrency: 3,
        maxRequestRetries: 5,

        requestHandler: async ({ page, request, session, pushData, log }) => {
            const { prompt, index } = request.userData;

            if (request.retryCount > 0) {
                const delay = backoffDelayMs(request.retryCount);
                log.info(`Retry ${request.retryCount}: waiting ${delay}ms before trying again`);
                await page.waitForTimeout(delay);
            }

            log.info(`Processing prompt: ${prompt.substring(0, 50)}...`);

            try {
                const result = await grokRequestHandler({ page, prompt, log, pushData });
                resultMap.set(index, result);
            } catch (error) {
                // A retryable failure is usually a rate limit or a block on this IP
                session?.retire();
                throw error;
            }
        },

        failedRequestHandler: ({ request, log }) => {
            const { prompt, index } = request.userData;
            log.error(`Request failed: ${prompt.substring(0, 50)}...`);

            resultMap.set(index, {
                success: false,
                prompt,
                error: 'Processing failed'
            });
        }
    }, config);

    const requests = prompts.map((prompt, index) => ({
        url: 'https://grok.com',
        uniqueKey: `prompt-${index}-${Date.now()}`,
        userData: { prompt, index }
    }));

    await crawler.addRequests(requests);

    await crawler.run();

    return Array.from(resultMap.entries())
        .sort((a, b) => a[0] - b[0])
        .map(entry => entry[1]);
}
