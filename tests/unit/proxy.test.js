import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseProxyUrls } from '../../src/config/proxy.js';

test('no PROXY_URLS means no proxy', () => {
  assert.deepEqual(parseProxyUrls(undefined), []);
  assert.deepEqual(parseProxyUrls(''), []);
});

test('splits, trims and drops empty entries', () => {
  assert.deepEqual(
    parseProxyUrls(' http://u:p@a:8000 , ,socks5://b:1080,'),
    ['http://u:p@a:8000', 'socks5://b:1080']
  );
});

test('rejects unsupported protocols', () => {
  assert.throws(() => parseProxyUrls('ftp://a:21'), /supports http, https and socks/);
});

test('error for a malformed entry hides credentials', () => {
  assert.throws(
    () => parseProxyUrls('not a url//user:secret@host'),
    error => !error.message.includes('secret')
  );
});
