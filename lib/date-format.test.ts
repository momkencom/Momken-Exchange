import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildUtcWorkWeek,
  formatUtcFullDateTime,
  formatUtcShortDateTime,
  formatUtcTime,
} from './date-format';
import { UI_COPY } from './i18n';

test('formatUtcShortDateTime formats deterministically in UTC across locales', () => {
  assert.equal(formatUtcShortDateTime('2026-12-05T15:18:00Z', 'en'), 'Dec 5, 03:18 PM');
  assert.equal(formatUtcShortDateTime('2026-12-05T15:18:00Z', 'ar'), 'ديسمبر 5, 03:18 م');
  assert.equal(formatUtcShortDateTime('2026-12-05T00:05:00Z', 'en'), 'Dec 5, 12:05 AM');
});

test('formatUtcTime and formatUtcFullDateTime produce stable UTC strings in English and Arabic', () => {
  assert.equal(formatUtcTime('2026-12-07T09:30:00Z'), '09:30 AM UTC');
  assert.equal(formatUtcTime('2026-12-07T09:30:00Z', 'ar'), '09:30 ص ت.ع');
  assert.equal(formatUtcFullDateTime('2026-12-07T14:00:00Z'), 'Dec 7, 2026 · 02:00 PM UTC');
  assert.equal(formatUtcFullDateTime('2026-12-07T14:00:00Z', 'ar'), 'ديسمبر 7, 2026 · 02:00 م ت.ع');
});

test('buildUtcWorkWeek returns Monday through Friday in UTC across locales', () => {
  const weekEn = buildUtcWorkWeek('2026-12-09T14:00:00Z', 'en');
  assert.equal(weekEn.length, 5);
  assert.deepEqual(
    weekEn.map((d) => `${d.label}:${d.isoDate}`),
    [
      'Mon:2026-12-07',
      'Tue:2026-12-08',
      'Wed:2026-12-09',
      'Thu:2026-12-10',
      'Fri:2026-12-11',
    ]
  );

  const weekAr = buildUtcWorkWeek('2026-12-09T14:00:00Z', 'ar');
  assert.deepEqual(
    weekAr.map((d) => `${d.label}:${d.monthLabel}`),
    [
      'الإثنين:ديسمبر',
      'الثلاثاء:ديسمبر',
      'الأربعاء:ديسمبر',
      'الخميس:ديسمبر',
      'الجمعة:ديسمبر',
    ]
  );
});

test('UI_COPY provides complete non-empty Arabic translations matching all English keys', () => {
  const enKeys = Object.keys(UI_COPY.en) as Array<keyof typeof UI_COPY.en>;
  const arKeys = Object.keys(UI_COPY.ar) as Array<keyof typeof UI_COPY.ar>;
  assert.deepEqual(arKeys.sort(), enKeys.sort());
  for (const key of enKeys) {
    assert.ok(UI_COPY.en[key].trim().length > 0, `Empty en key: ${key}`);
    assert.ok(UI_COPY.ar[key].trim().length > 0, `Empty ar key: ${key}`);
  }
});
