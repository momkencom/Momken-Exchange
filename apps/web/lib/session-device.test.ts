import assert from 'node:assert/strict';
import test from 'node:test';
import { parseSessionDevice } from './session-device';

test('parseSessionDevice identifies desktop browsers and OS cleanly', () => {
  const macChrome = parseSessionDevice(
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36'
  );
  assert.equal(macChrome.browser, 'Chrome');
  assert.equal(macChrome.os, 'macOS');
  assert.equal(macChrome.deviceKind, 'desktop');
  assert.equal(macChrome.label, 'Chrome on macOS');

  const winEdge = parseSessionDevice(
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36 Edg/128.0.0.0'
  );
  assert.equal(winEdge.browser, 'Edge');
  assert.equal(winEdge.os, 'Windows');
  assert.equal(winEdge.deviceKind, 'desktop');
});

test('parseSessionDevice identifies mobile and tablet user agents', () => {
  const iphone = parseSessionDevice(
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
  );
  assert.equal(iphone.browser, 'Safari');
  assert.equal(iphone.os, 'iOS');
  assert.equal(iphone.deviceKind, 'mobile');

  const ipad = parseSessionDevice(
    'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
  );
  assert.equal(ipad.os, 'iPadOS');
  assert.equal(ipad.deviceKind, 'tablet');

  const empty = parseSessionDevice('');
  assert.equal(empty.browser, 'Unknown Browser');
  assert.equal(empty.deviceKind, 'desktop');
});
