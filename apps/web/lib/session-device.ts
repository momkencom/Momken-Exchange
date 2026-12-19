export interface ParsedSessionDevice {
  browser: string;
  os: string;
  label: string;
  deviceKind: 'mobile' | 'tablet' | 'desktop';
}

export function parseSessionDevice(userAgent?: string | null): ParsedSessionDevice {
  const ua = (userAgent ?? '').trim();
  if (!ua) {
    return {
      browser: 'Unknown Browser',
      os: 'Unknown OS',
      label: 'Unknown Browser',
      deviceKind: 'desktop',
    };
  }

  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
  else if (/Brave/i.test(ua)) browser = 'Brave';
  else if (/Firefox\/|FxiOS/i.test(ua)) browser = 'Firefox';
  else if (/Chrome\/|CriOS/i.test(ua)) browser = 'Chrome';
  else if (/Safari\//i.test(ua) && !/Chrome|Chromium/i.test(ua)) browser = 'Safari';
  else if (/curl|python|postman|insomnia|node/i.test(ua)) browser = 'API Client';

  let os = 'Unknown OS';
  let deviceKind: ParsedSessionDevice['deviceKind'] = 'desktop';

  if (/iPad/i.test(ua)) {
    os = 'iPadOS';
    deviceKind = 'tablet';
  } else if (/iPhone|iPod/i.test(ua)) {
    os = 'iOS';
    deviceKind = 'mobile';
  } else if (/Android/i.test(ua)) {
    os = 'Android';
    deviceKind = /Mobile/i.test(ua) ? 'mobile' : 'tablet';
  } else if (/Windows NT/i.test(ua)) {
    os = 'Windows';
  } else if (/Mac OS X|Macintosh/i.test(ua)) {
    os = 'macOS';
  } else if (/CrOS/i.test(ua)) {
    os = 'ChromeOS';
  } else if (/Linux|X11/i.test(ua)) {
    os = 'Linux';
  }

  const label = os === 'Unknown OS' ? browser : `${browser} on ${os}`;
  return { browser, os, label, deviceKind };
}
