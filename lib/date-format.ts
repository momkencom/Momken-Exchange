export type DateLocale = 'en' | 'ar';

const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'] as const;
const WEEKDAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const WEEKDAYS_AR = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'] as const;

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export function formatUtcTime(iso: string, locale: DateLocale = 'en'): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const hours24 = d.getUTCHours();
  const minutes = pad2(d.getUTCMinutes());
  const period = locale === 'ar' ? (hours24 >= 12 ? 'م' : 'ص') : hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  const tzSuffix = locale === 'ar' ? 'ت.ع' : 'UTC';
  return `${pad2(hours12)}:${minutes} ${period} ${tzSuffix}`;
}

export function formatUtcShortDateTime(iso: string, locale: DateLocale = 'en'): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const month = locale === 'ar' ? MONTHS_AR[d.getUTCMonth()] : MONTHS_EN[d.getUTCMonth()];
  const day = d.getUTCDate();
  const hours24 = d.getUTCHours();
  const minutes = pad2(d.getUTCMinutes());
  const period = locale === 'ar' ? (hours24 >= 12 ? 'م' : 'ص') : hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${month} ${day}, ${pad2(hours12)}:${minutes} ${period}`;
}

export function formatUtcFullDateTime(iso: string, locale: DateLocale = 'en'): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const month = locale === 'ar' ? MONTHS_AR[d.getUTCMonth()] : MONTHS_EN[d.getUTCMonth()];
  const day = d.getUTCDate();
  const year = d.getUTCFullYear();
  return `${month} ${day}, ${year} · ${formatUtcTime(iso, locale)}`;
}

export function buildUtcWorkWeek(
  anchorIso?: string,
  locale: DateLocale = 'en'
): Array<{
  isoDate: string;
  label: string;
  dayNum: number;
  monthLabel: string;
}> {
  const anchor = anchorIso ? new Date(anchorIso) : new Date('2026-12-07T09:00:00Z');
  const safeAnchor = Number.isNaN(anchor.getTime()) ? new Date('2026-12-07T09:00:00Z') : anchor;
  const dayOfWeek = safeAnchor.getUTCDay();
  const mondayOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const startUtcMs = Date.UTC(
    safeAnchor.getUTCFullYear(),
    safeAnchor.getUTCMonth(),
    safeAnchor.getUTCDate() + mondayOffset
  );

  return Array.from({ length: 5 }, (_, idx) => {
    const d = new Date(startUtcMs + idx * 86_400_000);
    return {
      isoDate: d.toISOString().slice(0, 10),
      label: locale === 'ar' ? WEEKDAYS_AR[d.getUTCDay()] : WEEKDAYS_EN[d.getUTCDay()],
      dayNum: d.getUTCDate(),
      monthLabel: locale === 'ar' ? MONTHS_AR[d.getUTCMonth()] : MONTHS_EN[d.getUTCMonth()],
    };
  });
}
