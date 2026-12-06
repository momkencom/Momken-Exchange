import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildUtcWorkWeek,
  formatUtcFullDateTime,
  formatUtcShortDateTime,
  formatUtcTime,
} from './date-format';

test('formatUtcShortDateTime formats deterministically in UTC across locales', () => {
  assert.equal(formatUtcShortDateTime('2026-12-05T15:18:00Z', 'en'), 'Dec 5, 03:18 PM');
  assert.equal(formatUtcShortDateTime('2026-12-05T15:18:00Z', 'ar'), 'ديسمبر 5, 03:18 م');
  assert.equal(formatUtcShortDateTime('2026-12-05T00:05:00Z', 'en'), 'Dec 5, 12:05 AM');
});

test('formatUtcTime and formatUtcFullDateTime produce stable UTC strings', () => {
  assert.equal(formatUtcTime('2026-12-07T09:30:00Z'), '09:30 AM UTC');
  assert.equal(formatUtcFullDateTime('2026-12-07T14:00:00Z'), 'Dec 7, 2026 · 02:00 PM UTC');
});

test('buildUtcWorkWeek returns Monday through Friday in UTC', () => {
  const week = buildUtcWorkWeek('2026-12-09T14:00:00Z');
  assert.equal(week.length, 5);
  assert.deepEqual(
    week.map((d) => `${d.label}:${d.isoDate}`),
    [
      'Mon:2026-12-07',
      'Tue:2026-12-08',
      'Wed:2026-12-09',
      'Thu:2026-12-10',
      'Fri:2026-12-11',
    ]
  );
});
