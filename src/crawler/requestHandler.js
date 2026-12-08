import { logger } from '../utils/logger.js';
import { toApiResponse } from '../scraper/responseTransformer.js';
import TurndownService from 'turndown';

const turndownService = new TurndownService({
  headingStyle: 'atx',
  codeBlockStyle: 'fenced'
});

/**
 * Crawlee request handler for Grok scraping
 * Handles navigation, prompt submission, response capture, and data extraction
 *
 * This function is called by the template crawler for each prompt.
 *
 * @param {Object} context - Request handler context
 * @param {Object} context.page - The Playwright page object
 * @param {string} context.prompt - The prompt to process
 * @param {Function} context.pushData - Function to save data to Crawlee Dataset
 * @param {Object} context.log - Crawlee logger
 * @returns {Promise<Object>} The scraping result
 */
export async function grokRequestHandler({ page, prompt, log, pushData }) {
  log.info(`Processing request: ${prompt.substring(0, 50)}...`);

  let responsePromise = null;
  let capturedModelResponse = null;

  try {
    const currentUrl = page.url();
    if (!currentUrl.includes('grok.com')) {
      await page.goto('https://grok.com', { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForTimeout(2000);
    }

    responsePromise = page.waitForResponse('**/conversations/new', { timeout: 60000 });

    await page.waitForTimeout(3000);
    const input = await findInputField(page);
    if (!input) {
      throw new Error('Could not find input field');
    }

    await input.click({ force: true });
    await page.waitForTimeout(500);

    for (const char of prompt) {
      await page.keyboard.type(char, { delay: Math.random() * 30 + 10 });
    }

    await page.waitForTimeout(500);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(5000);

    const response = await responsePromise;
    if (!response) {
      throw new Error('Failed to capture API response');
    }

    const responseText = await response.text();
    capturedModelResponse = parseModelResponse(responseText, log);

    if (!capturedModelResponse) {
      throw new Error('Failed to capture modelResponse');
    }

    const extracted = await extractPageContent(page, capturedModelResponse);
    const result = toApiResponse(capturedModelResponse, extracted);

    await pushData({
      ...result,
      _meta: {
        completedAt: new Date().toISOString()
      }
    });

    log.info('Request completed successfully');
    return result;

  } catch (error) {
    log.error(`Request failed: ${error.message}`);

    const retryableErrors = [
      'Failed to capture modelResponse',
      'Target page, context or browser has been closed',
      'Failed to capture API response'
    ];

    if (retryableErrors.some(msg => error.message.includes(msg))) {
      throw error;
    }
    return {
      success: false,
      prompt,
      error: error.message
    };
  }
}

/**
 * Find input field using multiple selectors
 * Grok's UI has shipped several input variants, so try each in turn
 *
 * @param {Object} page - Playwright page object
 * @returns {Locator|null} The input field locator or null if not found
 */
async function findInputField(page) {
  try {
    const div = page.locator('div[contenteditable="true"]').first();
    if (await div.isVisible({ timeout: 10000 })) {
      return div;
    }
  } catch (e) {
  }

  try {
    const patterns = [
      'Ask Grok anything',
      'Pergunte ao Grok qualquer coisa',
      'anything',
      'Grok'
    ];

    for (const pattern of patterns) {
      try {
        const textbox = page.getByRole('textbox', { name: pattern }).first();
        if (await textbox.isVisible({ timeout: 2000 })) {
          return textbox;
        }
      } catch (e) {
      }
    }
  } catch (e) {
  }

  try {
    const ta = page.locator('textarea').first();
    if (await ta.isVisible({ timeout: 5000 })) {
      return ta;
    }
  } catch (e) {
  }

  return null;
}

/**
 * Parse modelResponse from API response (handles streaming)
 * The endpoint answers either with one JSON document or a stream of them
 *
 * @param {string} responseText - The response text from the API
 * @param {Object} log - Crawlee logger
 * @returns {Object|null} The parsed modelResponse or null if not found
 */
function parseModelResponse(responseText, log) {
  log.debug(`Response text length: ${responseText.length}`);

  try {
    const jsonResponse = JSON.parse(responseText);
    log.debug(`Parsed JSON, keys: ${Object.keys(jsonResponse).join(', ')}`);

    if (jsonResponse.result?.response?.modelResponse) {
      log.debug('modelResponse captured successfully from result.response.modelResponse');
      return jsonResponse.result.response.modelResponse;
    } else if (jsonResponse.response?.modelResponse) {
      log.debug('modelResponse captured successfully from response.modelResponse');
      return jsonResponse.response.modelResponse;
    } else if (jsonResponse.modelResponse) {
      log.debug('modelResponse captured successfully from modelResponse');
      return jsonResponse.modelResponse;
    } else {
      log.warn('modelResponse not found in response structure');
      log.debug(`Full response structure: ${JSON.stringify(jsonResponse).substring(0, 500)}`);
    }
    return null;
  } catch (e) {
    log.debug(`Single JSON parse failed, trying streaming response parsing: ${e.message}`);

    let jsonBuffer = '';
    let braceDepth = 0;
    let inString = false;
    let escapeNext = false;
    let capturedResponse = null;

    for (const char of responseText) {
      if (escapeNext) {
        jsonBuffer += char;
        escapeNext = false;
        continue;
      }

      if (char === '\\') {
        jsonBuffer += char;
        escapeNext = true;
        continue;
      }

      if (char === '"') {
        inString = !inString;
        jsonBuffer += char;
        continue;
      }

      if (!inString) {
        if (char === '{') {
          braceDepth++;
          jsonBuffer += char;
        } else if (char === '}') {
          braceDepth--;
          jsonBuffer += char;

          if (braceDepth === 0) {
            try {
              const jsonObj = JSON.parse(jsonBuffer);
              log.debug(`Parsed streaming JSON, keys: ${Object.keys(jsonObj).join(', ')}`);

              if (jsonObj.result?.response?.modelResponse) {
                capturedResponse = jsonObj.result.response.modelResponse;
                log.debug('modelResponse captured from streaming response.result.response.modelResponse');
              } else if (jsonObj.response?.modelResponse) {
                capturedResponse = jsonObj.response.modelResponse;
                log.debug('modelResponse captured from streaming response.response.modelResponse');
              } else if (jsonObj.modelResponse) {
                capturedResponse = jsonObj.modelResponse;
                log.debug('modelResponse captured from streaming response.modelResponse');
              }
            } catch (parseErr) {
              log.debug(`Failed to parse JSON chunk: ${parseErr.message}`);
            }
            jsonBuffer = '';
          }
        } else if (braceDepth > 0) {
          jsonBuffer += char;
        }
      } else {
        jsonBuffer += char;
      }
    }

    if (capturedResponse) {
      return capturedResponse;
    }

    log.error(`Failed to parse modelResponse from streaming response`);
    log.debug(`Response text (first 500 chars): ${responseText.substring(0, 500)}`);
    return null;
  }
}

/**
 * Extract the answer as HTML and markdown, from the API payload or the DOM
 *
 * @param {Object} page - Playwright page object
 * @param {Object} modelResponse - The modelResponse object
 * @returns {Object} { html, markdown }
 */
async function extractPageContent(page, modelResponse) {
  const html = await extractHtml(page, modelResponse);
  const markdown = await extractMarkdown(page, modelResponse, html);
  return { html, markdown };
}

/**
 * Extract HTML content from the modelResponse or DOM
 *
 * @param {Object} page - Playwright page object
 * @param {Object} modelResponse - The modelResponse object
 * @returns {string} HTML content
 */
async function extractHtml(page, modelResponse) {
  logger.info('Extracting HTML...');

  if (modelResponse?.message) {
    const html = modelResponse.message;
    logger.info(`Extracted ${html.length} characters of HTML from modelResponse`);
    return html;
  }

  const html = await page.evaluate(() => {
    const bubbles = document.querySelectorAll('.message-bubble');
    if (bubbles.length === 0) return '';
    return bubbles[bubbles.length - 1].innerHTML;
  });

  logger.info(`Extracted ${html.length} characters of HTML from DOM fallback`);
  return html;
}

/**
 * Extract markdown from the modelResponse or convert from HTML
 *
 * @param {Object} page - Playwright page object
 * @param {Object} modelResponse - The modelResponse object
 * @param {string} html - HTML content (for fallback conversion)
 * @returns {string} Markdown content
 */
async function extractMarkdown(page, modelResponse, html) {
  logger.info('Extracting markdown...');

  if (modelResponse?.message) {
    const markdown = modelResponse.message;
    logger.info(`Extracted ${markdown.length} characters of markdown from modelResponse`);
    return markdown;
  }

  if (!html) return '';

  const markdown = turndownService.turndown(html);
  logger.info(`Converted to ${markdown.length} characters of markdown from DOM fallback`);
  return markdown;
}
