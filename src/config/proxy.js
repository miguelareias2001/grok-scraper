/**
 * Parse the PROXY_URLS env var: a comma-separated list of proxy URLs,
 * e.g. "http://user:pass@host-1:8000,http://user:pass@host-2:8000".
 *
 * @param {string|undefined} raw - The raw env value
 * @returns {string[]} Proxy URLs; empty when no proxy is configured
 * @throws {Error} When an entry is not an http(s) or socks URL
 */
export function parseProxyUrls(raw) {
  if (!raw) return [];

  return raw
    .split(',')
    .map(entry => entry.trim())
    .filter(Boolean)
    .map(entry => {
      let url;
      try {
        url = new URL(entry);
      } catch {
        throw new Error(`PROXY_URLS has an entry that is not a URL (entry ${redact(entry)})`);
      }
      if (!['http:', 'https:', 'socks5:', 'socks4:'].includes(url.protocol)) {
        throw new Error(`PROXY_URLS supports http, https and socks URLs, got ${url.protocol}`);
      }
      return entry;
    });
}

// Never echo proxy credentials into logs or error messages
function redact(entry) {
  return entry.replace(/\/\/[^@/]*@/, '//***@');
}
