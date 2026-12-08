# Grok Scraper

[![test](https://github.com/miguelareias2001/grok-scraper/actions/workflows/test.yml/badge.svg)](https://github.com/miguelareias2001/grok-scraper/actions/workflows/test.yml)

A web scraper for Grok (xAI) using Crawlee.dev framework with Patchright. This scraper enables programmatic access to Grok's chatbot capabilities through a REST API.

## Features

- **Crawlee.dev Framework**: Built on Crawlee's PlaywrightCrawler for reliable web scraping
- **Patchright Integration**: Uses Patchright (Playwright fork) for enhanced anti-detection
- **Concurrent Crawling**: Configurable concurrency (max 3 concurrent requests)
- **REST API**: Simple HTTP interface for submitting prompts
- **Normalised Output**: Answer as text, HTML and markdown, plus web sources and search queries

## How It Works

### Crawlee Integration

I chose Crawlee's `PlaywrightCrawler` because it handles the messy parts of web scraping - browser management, request queuing, retries, and concurrency control.

The core is in `src/crawler/GrokTemplateCrawler.js`:

```javascript
const crawler = new PlaywrightCrawler({
  launchContext: { launcher: chromium, launchOptions: { headless: false } },
  maxConcurrency: 3,
  maxRequestRetries: 5,
  requestHandler: grokRequestHandler
});

await crawler.addRequests(requests);
await crawler.run(); // Blocks until all complete
```

**Why this approach?**
- Crawlee provides robust request handling and retry logic
- Built-in concurrency control and request deduplication
- Automatic browser management and resource cleanup
- Proven framework used for production scrapers

### Request Handler Flow

The request handler (`src/crawler/requestHandler.js`) does the actual scraping:

1. **Navigation** - Ensure we're on grok.com
2. **Input Detection** - Find the input field using multiple strategies (contenteditable div, role-based textbox, textarea fallback)
3. **Prompt Submission** - Type with human-like random delays (10-40ms per character)
4. **Response Capture** - Intercept the `/conversations/new` API response
5. **Parse Response** - Handle both single JSON and streaming formats
6. **Normalise Data** - Map Grok's internal payload to a stable response shape

**Key Decision: API Response Interception**

I intercept API responses instead of parsing the DOM because:
- UI changes break DOM selectors constantly
- The internal API is more stable
- Cleaner data structure from Grok's internal API
- Faster processing (no DOM traversal)

```javascript
// Intercept /conversations/new API endpoint
const response = await page.waitForResponse('**/conversations/new', { timeout: 60000 });
const responseText = await response.text();
capturedModelResponse = parseModelResponse(responseText, log);
```

### Concurrency

Concurrency happens at two levels:

1. **Crawlee Level**: `maxConcurrency: 3` means 3 browser pages work in parallel
2. **API Level**: Clients can send multiple prompts in a single HTTP request

Each prompt gets a fresh page to avoid state contamination. A single browser instance manages multiple pages efficiently.

### Browser Management Strategy

**Decision**: Non-headless Chrome with anti-detection measures.

**Why?**
- Grok has strong bot detection
- Headless mode is more easily detected
- Single browser instance with multiple pages for efficiency

**Anti-Detection Measures:**
- `--disable-blink-features=AutomationControlled` flag
- Human-like typing with random delays (10-40ms per character)
- Standard Chrome channel (not Chromium)

### Batch vs Individual Writes

The API supports both approaches:

**Individual Writes** (one prompt per HTTP request):
- Simpler error handling (isolated requests)
- Higher latency (sequential processing)
- Used in smoke test for quick validation

**Batch Writes** (multiple prompts per HTTP request):
- Better throughput (fewer HTTP round trips)
- Crawlee still processes them concurrently internally
- Only one browser startup overhead
- Used in load test for stress testing

```javascript
// Batch request example
curl -X POST http://localhost:3000/api/v1/scrape/grok \
  -H "Content-Type: application/json" \
  -d '{
    "prompts": [
      "Explain quantum computing",
      "What is the capital of France?"
    ]
  }'
```

## Installation

```bash
# Install dependencies
npm install

# Configure environment (optional - defaults work for local dev)
cp .env.example .env
```

## Usage

### Starting the Server

```bash
npm start
```

The API will be available at `http://localhost:3000`

### Making Requests

**Batch Request (Multiple Prompts):**
```bash
curl -X POST http://localhost:3000/api/v1/scrape/grok \
  -H "Content-Type: application/json" \
  -d '{
    "prompts": [
      "Explain quantum computing in simple terms",
      "What is the capital of France?"
    ]
  }'
```

**Response (200 OK):**
```json
{
  "success": true,
  "count": 2,
  "results": [
    {
      "text": "Quantum computing uses quantum bits...",
      "sources": [
        {
          "position": 1,
          "url": "https://example.com/source1",
          "label": "Example Source",
          "description": "Source description"
        }
      ],
      "html": "<div>...</div>",
      "markdown": "Quantum computing uses...",
      "searchQueries": ["quantum computing explained"],
      "model": "grok-2"
    }
  ]
}
```

## Testing

### Unit Tests

Offline tests for the retry backoff and proxy configuration (no browser, no network):

```bash
npm test
```

The tests below run against a live server (`npm start`) and send real prompts to Grok.

### Smoke Test

Quick validation with 10 diverse prompts:

```bash
npm run smoke-test
```

Or run directly:
```bash
node tests/smoke-test.js
```

### Load Test

Stress test with 1000 prompts (10 per batch):

```bash
npm run load-test
```

Or run directly:
```bash
node tests/load-test.js
```

The load test saves each response to individual files in `storage/` for easy inspection.

### Concurrency Test

Verify parallel request handling:

```bash
npm run concurrency-test
```

This sends 3 requests simultaneously. If concurrency works properly, all 3 should complete in ~30 seconds total (vs ~90 seconds if sequential).

## API Reference

### POST /api/v1/scrape/:provider

Submit an array of prompts to Grok and receive results.

**Request Body:**

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `prompts` | string[] | Yes | Array of prompts to process (each 1-10,000 chars) |

**Response (200 OK):**

```json
{
  "success": true,
  "count": 2,
  "results": [
    {
      "text": "AI response text here...",
      "sources": [
        {
          "position": 1,
          "url": "https://example.com/source1",
          "label": "Example Source",
          "description": "Source description"
        }
      ],
      "html": "<div>AI response HTML...</div>",
      "markdown": "AI response in markdown format...",
      "searchQueries": ["query"],
      "model": "grok-2"
    }
  ]
}
```

**Error Response (400 Bad Request):**

```json
{
  "success": false,
  "error": "Error message describing validation issue"
}
```

### GET /health

Health check endpoint.

```json
{
  "status": "healthy",
  "timestamp": "2025-01-16T10:00:00.000Z"
}
```

## Error Handling

The system handles errors gracefully:

- Failed prompts return error objects in the results array
- Successful prompts return complete result objects
- Entire request succeeds even if individual prompts fail
- Retryable errors trigger Crawlee's retry mechanism (up to 5 retries)

**Retry strategy:**
- Before each retry the handler waits an exponential backoff with full jitter: a random delay between 0 and `2s × 2^(retry-1)`, capped at 30s (`src/crawler/backoff.js`). Jitter keeps concurrent pages from retrying in lockstep against the same rate limit.
- A failed attempt retires its Crawlee session. With proxies configured, each session is pinned to one proxy, so the retry goes out through a different IP.

**Retryable Errors:**
- "Failed to capture modelResponse"
- "Target page, context or browser has been closed"
- "Failed to capture API response"

**Error Result Format:**
```json
{
  "success": false,
  "prompt": "The original prompt text",
  "error": "Error message describing what went wrong"
}
```

## Configuration

Environment variables (see `.env.example`):

| Variable | Description | Default |
|----------|-------------|---------|
| `PORT` | Server port | `3000` |
| `NODE_ENV` | Environment | `development` |
| `LOG_LEVEL` | Logging level | `info` |
| `LOG_FILE` | Log file path | `logs/app.log` |
| `PROXY_URLS` | Comma-separated proxy URLs (http, https, socks) | none |

**Hardcoded Defaults:**

| Setting | Value | Notes |
|---------|-------|-------|
| `crawler.headless` | `false` | Non-headless for anti-detection |
| `crawler.maxConcurrency` | `3` | Max concurrent requests |
| `crawler.maxRequestRetries` | `5` | Retry attempts |

## Project Structure

```
grok-scraper/
├── src/
│   ├── server.js                   # Express server setup
│   ├── config/
│   │   ├── index.js                # Configuration
│   │   └── proxy.js                # PROXY_URLS parsing
│   ├── crawler/
│   │   ├── GrokTemplateCrawler.js  # Crawlee-based crawler
│   │   ├── backoff.js              # Retry backoff with jitter
│   │   └── requestHandler.js       # Request handler logic
│   ├── scraper/
│   │   └── responseTransformer.js  # Response formatting
│   ├── routes/
│   │   └── scrape.js               # Scrape endpoint
│   ├── middleware/
│   │   └── errorHandler.js         # Error handling
│   └── utils/
│       └── logger.js               # Logging
├── tests/
│   ├── unit/                       # Offline unit tests
│   ├── load-test.js                # Load testing (1000 requests)
│   ├── smoke-test.js               # Smoke test (10 requests)
│   └── concurrency-test.js         # Concurrency verification
├── storage/                        # Test results storage
└── package.json
```

## Performance Characteristics

| Metric | Typical Value | Notes |
|--------|---------------|-------|
| Requests per batch | 1-10 | No hard limit |
| Concurrent requests | 3 | Configurable via maxConcurrency |
| Latency per prompt | 30-90s | Depends on Grok response time |
| Browser mode | Non-headless | Required for anti-detection |

## Architectural Trade-offs

### Crawlee vs Custom Queue

**Chose Crawlee Because:**
- Proven framework with active maintenance
- Built-in retry logic and error handling
- Automatic browser resource management
- Request deduplication and concurrency control

**Trade-offs:**
- Synchronous (blocks until complete)
- Less control than custom implementation
- Framework overhead

### Non-Headless vs Headless Mode

**Chose Non-Headless Because:**
- Less bot detection from Grok
- Better compatibility with anti-bot measures
- Easier debugging during development

**Trade-offs:**
- Requires display/display server
- More resource intensive
- Cannot run in serverless environments

### Proxy Considerations

**Development Approach:**
During development, I used residential proxies to handle rate limiting issues with Grok.com.

**Why Proxies Were Needed:**
- Grok.com tracks IP addresses and aggressively rate limits requests from the same IP
- Residential proxies distribute requests across multiple IPs to avoid detection
- Essential for making high-volume requests during testing

**How to enable them:**
Set `PROXY_URLS` in `.env`. Crawlee's `ProxyConfiguration` rotates through the list and pins each session to one proxy; a failed attempt retires the session so the retry uses another IP. Credentials stay in `.env` and are never written to logs.

## Future Optimizations

This project was built with a **functionality-first approach** - establishing a reliable scraper that can successfully interact with Grok.com. The current implementation is solid and working, but there are several opportunities for further enhancement:

### Potential Improvements

1. **Headless Mode with Enhanced Stealth**
   - Currently runs non-headless to avoid detection
   - Could explore headless mode with advanced stealth plugins (e.g., `playwright-extra`, `puppeteer-extra-plugin-stealth`)
   - Would reduce resource requirements and enable serverless deployment

2. **Browser Fingerprinting Techniques**
   - Implement more sophisticated fingerprinting countermeasures
   - Randomize browser characteristics (user agent, screen resolution, timezone, etc.)
   - Use fingerprinting libraries to appear more like a legitimate user

3. **Optimized Grok.com Interaction**
   - Refine the input detection and submission strategy
   - Reduce wait times where possible
   - Improve error recovery and state management

### Design Philosophy

The current implementation prioritizes reliability, clarity, and maintainability. Establishing a working solution came first; these optimizations are the natural next steps for production deployment.

## Requirements

- Node.js 22+ (unit tests use `node --test` globs)
- Chrome/Chromium browser (for Patchright)

