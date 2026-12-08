import { PlaywrightCrawler, Configuration } from 'crawlee';
import { grokRequestHandler } from './requestHandler.js';
import { chromium } from 'patchright';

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

    const crawler = new PlaywrightCrawler({
        launchContext: {
            launcher: chromium,
            launchOptions: {
                headless: false,
                channel: 'chrome',
                args: ['--disable-blink-features=AutomationControlled'],
                ignoreHTTPSErrors: true,
            }
        },

        maxConcurrency: 3,
        maxRequestRetries: 5,

        requestHandler: async ({ page, request, pushData, log }) => {
            const { prompt, index } = request.userData;

            log.info(`Processing prompt: ${prompt.substring(0, 50)}...`);

            const result = await grokRequestHandler({ page, prompt, log, pushData });

            resultMap.set(index, result);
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
