import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import {
  buildEmlFromMessage,
  escapeCsvCell,
  expandCalendarOccurrencesForWeek,
  generateDomainBindZone,
  generateDomainDnsCsv,
  generateIcsEvent,
  generateVCard,
  generateVCardBundle,
  parseIcsEvents,
  parseVCards,
  sanitizeEmailHtml,
} from './client';
import type { CalendarEventView, ContactView, DomainRecordSummary, EmailMessageView } from '../../types/src/index';

describe('sanitizeEmailHtml', () => {
  it('strips scripts, iframes, event handlers, and javascript URLs while preserving formatting', () => {
    const dirty = [
      '<p onclick="alert(1)">Hello <strong>team</strong></p>',
      '<script>alert("xss")</script>',
      '<iframe src="https://evil.test"></iframe>',
      '<a href="javascript:alert(1)">Bad link</a>',
      '<a href="https://example.com/docs" onmouseover="x()">Safe link</a>',
      '<img src=x onerror=alert(1)>',
    ].join('\n');

    const clean = sanitizeEmailHtml(dirty);
    assert.equal(/<script/i.test(clean), false);
    assert.equal(/<iframe/i.test(clean), false);
    assert.equal(/onclick|onmouseover|onerror/i.test(clean), false);
    assert.equal(/javascript:/i.test(clean), false);
    assert.match(clean, /<strong>team<\/strong>/);
    assert.match(clean, /<a href="https:\/\/example\.com\/docs" target="_blank" rel="noopener noreferrer">Safe link<\/a>/);
  });

  it('preserves safe inline raster data-URI images while stripping SVG data URIs', () => {
    const html = [
      '<p>Chart:</p>',
      '<img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=" alt="Chart">',
      '<img src="data:image/svg+xml;base64,PHN2Zz48c2NyaXB0PmFsZXJ0KDEpPC9zY3JpcHQ+PC9zdmc+" alt="Evil SVG">',
    ].join('\n');

    const clean = sanitizeEmailHtml(html);
    assert.match(clean, /data:image\/png;base64,/);
    assert.equal(clean.includes('data:image/svg+xml'), false);
  });
});

describe('buildEmlFromMessage', () => {
  it('exports RFC 5322 multipart/alternative .eml with sanitized HTML', () => {
    const msg: EmailMessageView = {
      id: 'msg-eml-1',
      organizationId: 'org-1',
      mailboxId: 'mbx-1',
      folder: 'INBOX',
      threadId: 'thr-1',
      internetMessageId: '<eml-1@meridian.test>',
      direction: 'INBOUND',
      fromAddress: 'alice@meridian.test',
      fromName: 'Alice Ops',
      to: [{ address: 'bob@meridian.test', name: 'Bob' }],
      cc: [],
      subject: 'Flight Readiness Update',
      snippet: 'Ready for dispatch',
      bodyText: 'Ready for dispatch.',
      bodyHtml: '<p>Ready for <b>dispatch</b>.<script>bad()</script></p>',
      importance: 'NORMAL',
      isRead: true,
      isFlagged: false,
      categories: [],
      hasAttachments: false,
      attachments: [],
      spfResult: 'pass',
      dkimResult: 'pass',
      dmarcResult: 'pass',
      spamScore: 0,
      receivedAt: '2026-12-18T10:00:00.000Z',
    };

    const eml = buildEmlFromMessage(msg);
    assert.match(eml, /^From: "Alice Ops" <alice@meridian\.test>/m);
    assert.match(eml, /^Message-ID: <eml-1@meridian\.test>/m);
    assert.match(eml, /multipart\/alternative/);
    assert.match(eml, /<b>dispatch<\/b>/);
    assert.equal(eml.includes('<script>'), false);
  });
});

describe('parseIcsEvents round-trip', () => {
  it('parses exported ICS VEVENT cleanly including recurrence and attendees', () => {
    const evt: CalendarEventView = {
      id: 'evt-1',
      organizationId: 'org-1',
      title: 'Weekly Sync, Ops',
      description: 'Line 1\nLine 2',
      location: 'Room A',
      startAt: '2026-12-20T09:00:00.000Z',
      endAt: '2026-12-20T10:00:00.000Z',
      organizerEmail: 'lead@meridian.test',
      showAs: 'BUSY',
      recurrence: 'WEEKLY',
      attendees: [{ email: 'ops@meridian.test', displayName: 'Ops', responseStatus: 'ACCEPTED' }],
    };

    const ics = generateIcsEvent(evt);
    const parsed = parseIcsEvents(ics);
    assert.equal(parsed.length, 1);
    assert.equal(parsed[0].title, 'Weekly Sync, Ops');
    assert.equal(parsed[0].location, 'Room A');
    assert.equal(parsed[0].recurrence, 'WEEKLY');
    assert.deepEqual(parsed[0].attendeeEmails, ['ops@meridian.test']);
  });
});

describe('vCard serialize & parse round-trip', () => {
  it('serializes and parses single and bundled vCards cleanly', () => {
    const contacts: ContactView[] = [
      {
        id: 'c1',
        organizationId: 'org-1',
        displayName: 'Tariq Hassan',
        email: 'tariq@partner.test',
        phone: '+971-50-555-0101',
        department: 'Dispatch',
        jobTitle: 'Flight Manager',
        company: 'SkyLink',
        isDirectoryUser: false,
      },
      {
        id: 'c2',
        organizationId: 'org-1',
        displayName: 'Elena Rostova',
        email: 'elena@meridian.test',
        phone: '+1-415-555-0199',
        department: 'Engineering',
        jobTitle: 'Director',
        company: 'Meridian',
        isDirectoryUser: true,
      },
    ];

    const single = generateVCard(contacts[0]);
    assert.match(single, /BEGIN:VCARD/);
    const bundle = generateVCardBundle(contacts);
    const parsed = parseVCards(bundle);
    assert.equal(parsed.length, 2);
    assert.equal(parsed[0].displayName, 'Tariq Hassan');
    assert.equal(parsed[0].email, 'tariq@partner.test');
    assert.equal(parsed[0].company, 'SkyLink');
    assert.equal(parsed[1].email, 'elena@meridian.test');
  });
});

describe('domain DNS exporters', () => {
  it('exports valid BIND zone and CSV DNS records', () => {
    const dom: DomainRecordSummary = {
      id: 'd1',
      organizationId: 'org-1',
      domainName: 'meridian.test',
      isDefault: true,
      status: 'VERIFIED',
      mxTarget: 'mx1.meridian.test',
      spfRecord: 'v=spf1 mx -all',
      dkimSelector: 'vg2026',
      dkimPublicKeyPreview: 'v=DKIM1; k=rsa; p=MIIBIjAN',
      dmarcPolicy: 'v=DMARC1; p=reject',
    };

    const zone = generateDomainBindZone(dom);
    assert.match(zone, /\$ORIGIN meridian\.test\./);
    assert.match(zone, /IN MX 10 mx1\.meridian\.test\./);
    assert.match(zone, /vg2026\._domainkey\.meridian\.test\./);

    const csv = generateDomainDnsCsv(dom);
    assert.match(csv, /"Type","Host","Priority","TTL","Value"/);
    assert.match(csv, /"MX","meridian\.test","10","3600","mx1\.meridian\.test"/);
  });
});

describe('escapeCsvCell formula neutralization', () => {
  it('prefixes formula-injection triggers with a leading single quote', () => {
    assert.equal(escapeCsvCell('=SUM(A1:A5)'), '"\'=SUM(A1:A5)"');
    assert.equal(escapeCsvCell('+1-800-555'), '"\'+1-800-555"');
    assert.equal(escapeCsvCell('-cmd'), '"\'-cmd"');
    assert.equal(escapeCsvCell('@evil'), '"\'@evil"');
    assert.equal(escapeCsvCell('\tindented'), '"\'\tindented"');
    assert.equal(escapeCsvCell('Normal "quoted" text'), '"Normal ""quoted"" text"');
  });
});

describe('expandCalendarOccurrencesForWeek', () => {
  it('expands DAILY and WEEKLY recurring events across shifted week windows', () => {
    const events: CalendarEventView[] = [
      {
        id: 'evt-daily',
        organizationId: 'org-1',
        title: 'Daily Standup',
        location: 'Ops',
        startAt: '2026-12-07T09:00:00.000Z',
        endAt: '2026-12-07T09:30:00.000Z',
        organizerEmail: 'lead@meridian.test',
        showAs: 'BUSY',
        recurrence: 'DAILY',
        attendees: [],
      },
      {
        id: 'evt-weekly',
        organizationId: 'org-1',
        title: 'Weekly Review',
        location: 'Boardroom',
        startAt: '2026-12-08T14:00:00.000Z',
        endAt: '2026-12-08T15:00:00.000Z',
        organizerEmail: 'lead@meridian.test',
        showAs: 'BUSY',
        recurrence: 'WEEKLY',
        attendees: [],
      },
    ];

    const nextWeekOccurrences = expandCalendarOccurrencesForWeek(events, '2026-12-14T00:00:00.000Z');
    const dailyOccs = nextWeekOccurrences.filter((o) => o.sourceEventId === 'evt-daily');
    const weeklyOccs = nextWeekOccurrences.filter((o) => o.sourceEventId === 'evt-weekly');

    assert.equal(dailyOccs.length, 7);
    assert.equal(weeklyOccs.length, 1);
    assert.equal(weeklyOccs[0].isRecurringInstance, true);
    assert.equal(weeklyOccs[0].startAt, '2026-12-15T14:00:00.000Z');
  });
});
