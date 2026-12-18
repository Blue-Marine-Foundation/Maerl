import { describe, expect, test } from 'vitest';
import { parseIncomingPayload } from '@/components/email-import/incoming';

const now = new Date('2026-12-18T10:00:00Z');
const row = {
  kind: 'Result',
  description: 'Seagrass planted',
  value: 12,
  source_sentence: 'We planted 12 hectares of seagrass.',
};
const body = (rows: unknown[], source: unknown = { date: '2026-12-01' }) => ({ source, rows });

function errorsFor(json: unknown) {
  const result = parseIncomingPayload(json, now);
  if (result.ok) throw new Error('expected rejection');
  return result.errors.join(' | ');
}

describe('parseIncomingPayload', () => {
  test('accepts a good body and keeps the optional fields', () => {
    const result = parseIncomingPayload(
      body(
        [{ ...row, qualifier: 'exact', unit: 'ha', period: 'Q3', project_id: 4, indicator: { level: 'output', id: 9 }, date: '2026-11-30' }],
        { author: 'A. Person', date: '2026-12-01', subject: 'Update', link: 'https://example.org/a' },
      ),
      now,
    );
    expect(result).toMatchObject({
      ok: true,
      payload: {
        source: { author: 'A. Person', link: 'https://example.org/a' },
        rows: [{ kind: 'Result', value: 12, unit: 'ha', project_id: 4, indicator: { level: 'output', id: 9 }, date: '2026-11-30' }],
      },
    });
  });

  test('reads numeric strings with thousands separators', () => {
    const result = parseIncomingPayload(body([{ ...row, value: '1,777' }]), now);
    expect(result.ok && result.payload.rows[0].value).toBe(1777);
  });

  test('a missing value means no figure', () => {
    const { value: _omit, ...noValue } = row;
    const result = parseIncomingPayload(body([noValue]), now);
    expect(result.ok && result.payload.rows[0].value).toBeNull();
  });

  test('a row date falls back to the email date, then to today', () => {
    const fromEmail = parseIncomingPayload(body([row]), now);
    expect(fromEmail.ok && fromEmail.payload.rows[0].date).toBe('2026-12-01');
    const today = parseIncomingPayload(body([row], {}), now);
    expect(today.ok && today.payload.rows[0].date).toBe('2026-12-18');
  });

  test.each([
    ['an empty list of rows', body([]), /rows/],
    ['a missing rows list', { source: {} }, /rows/],
    ['more than 200 rows', body(Array.from({ length: 201 }, () => row)), /at most 200/],
    ['a date that does not exist', body([{ ...row, date: '2026-02-30' }]), /date/],
    ['a date in the wrong format', body([{ ...row, date: '18/12/2026' }]), /date/],
    ['a bad email date', body([row], { date: 'yesterday' }), /source\.date/],
    ['a negative value', body([{ ...row, value: -1 }]), /value/],
    ['a non-finite value', body([{ ...row, value: Infinity }]), /value/],
    ['a text value that is not a number', body([{ ...row, value: 'many' }]), /value/],
    ['an unknown kind', body([{ ...row, kind: 'Rumour' }]), /kind/],
    ['a missing source sentence', body([{ ...row, source_sentence: '  ' }]), /source_sentence/],
    ['a bad indicator', body([{ ...row, indicator: { level: 'goal', id: 1 } }]), /indicator/],
    ['an evidence link that is not a web address', body([row], { link: 'javascript:alert(1)' }), /source\.link/],
    ['a body that is not an object', 'hello', /object/],
  ])('rejects %s', (_name, json, message) => {
    expect(errorsFor(json)).toMatch(message);
  });

  test('reports every bad row, not only the first', () => {
    const errors = errorsFor(body([{ ...row, value: -1 }, row, { ...row, kind: 'x' }]));
    expect(errors).toMatch(/rows\[0\]/);
    expect(errors).toMatch(/rows\[2\]/);
  });
});
