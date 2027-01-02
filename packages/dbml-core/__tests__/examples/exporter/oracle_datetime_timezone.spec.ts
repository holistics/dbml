import { DateTime } from 'luxon';
import { afterEach, describe, expect, test, vi } from 'vitest';
import exporter from '../../../src/export';

// Each spec file runs in its own process, so changing TZ here does not affect other files
const TIMEZONES = [
  { timezone: 'UTC', offset: '+00:00' },
  { timezone: 'America/New_York', offset: '-05:00' },
  { timezone: 'America/Sao_Paulo', offset: '-03:00' },
  { timezone: 'Asia/Bangkok', offset: '+07:00' },
];

const withoutTimezone = (value: string) => `TO_TIMESTAMP('${value}', 'YYYY-MM-DD HH24:MI:SS.FF3')`;
const withTimezone = (value: string) => `TO_TIMESTAMP_TZ('${value}', 'YYYY-MM-DD HH24:MI:SS.FF3 TZH:TZM')`;

const CASES = [
  ['2024-01-15', withoutTimezone('2024-01-15 00:00:00.000')],
  ['2024-01-15 10:30:00', withoutTimezone('2024-01-15 10:30:00.000')],
  ['2024-01-15T10:30:00', withoutTimezone('2024-01-15 10:30:00.000')],
  ['2024-01-15 10:30:00.123', withoutTimezone('2024-01-15 10:30:00.123')],
  // Daylight saving time in New York
  ['2024-07-01 12:00:00', withoutTimezone('2024-07-01 12:00:00.000')],
  // Clocks in Sao Paulo skipped midnight on this day
  ['2018-11-04', withoutTimezone('2018-11-04 00:00:00.000')],
  ['2024-01-15T10:30:00Z', withTimezone('2024-01-15 10:30:00.000 +00:00')],
  ['2024-01-15T10:30:00-05:00', withTimezone('2024-01-15 10:30:00.000 -05:00')],
  ['2024-01-15 10:30:00.123+07:00', withTimezone('2024-01-15 10:30:00.123 +07:00')],
];

describe('@dbml/core - oracle exporter datetime records', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  test.each(TIMEZONES)('does not depend on the machine timezone ($timezone)', ({ timezone, offset }) => {
    vi.stubEnv('TZ', timezone);
    // Make sure the timezone is really applied, otherwise this test proves nothing
    expect(DateTime.fromISO('2024-01-15T00:00:00').toFormat('ZZ')).toBe(offset);

    const rows = CASES.map(([value]) => `  '${value}'`).join('\n');
    const res = exporter.export(`Table events {\n  at timestamp\n}\n\nRecords events(at) {\n${rows}\n}`, 'oracle');

    const exported = [...res.matchAll(/VALUES \((.*)\)$/gm)].map((match) => match[1]);
    expect(exported).toEqual(CASES.map(([, expected]) => expected));
  });
});
