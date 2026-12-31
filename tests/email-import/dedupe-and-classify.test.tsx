import { describe, expect, test } from 'vitest';
import { dedupeKey } from '@/components/email-import/dedupe';
import { classifySuggestion } from '@/components/email-import/classify';

describe('dedupeKey', () => {
  const base = { source_sentence: 'We planted 12 hectares.', value: 12, project_id: 3 };

  test('ignores case and spacing in the sentence', () => {
    expect(dedupeKey({ ...base, source_sentence: '  we PLANTED   12\nhectares. ' })).toBe(dedupeKey(base));
  });

  test('is the same on every call and looks like a sha256 hex string', () => {
    expect(dedupeKey(base)).toBe(dedupeKey({ ...base }));
    expect(dedupeKey(base)).toMatch(/^[0-9a-f]{64}$/);
  });

  test.each([
    ['value', { value: 13 }],
    ['project', { project_id: 4 }],
    ['sentence', { source_sentence: 'We planted 12 acres.' }],
  ])('changes when the %s changes', (_name, change) => {
    expect(dedupeKey({ ...base, ...change })).not.toBe(dedupeKey(base));
  });

  test('a missing project gives a different key from a real one', () => {
    expect(dedupeKey({ ...base, project_id: null })).not.toBe(dedupeKey(base));
  });
});

describe('classifySuggestion', () => {
  const matched = {
    kind: 'Result' as const,
    value: 12,
    qualifier: null,
    output_measurable_id: 5,
    outcome_measurable_id: null,
  };
  const existing = {
    value: 7,
    duplicate: false,
    output_measurable_id: 5,
    outcome_measurable_id: null,
  };

  test('a matched, exact, valued row is ready', () => {
    expect(classifySuggestion(matched, [existing])).toEqual({ bucket: 'ready', reasons: [] });
    expect(classifySuggestion({ ...matched, qualifier: 'Exact' }, [])).toMatchObject({ bucket: 'ready' });
  });

  test('a row with no indicator is unmatched, whatever else is true', () => {
    const row = { ...matched, output_measurable_id: null, qualifier: 'about' };
    expect(classifySuggestion(row, [])).toMatchObject({ bucket: 'unmatched' });
  });

  test('the same value on the same indicator needs a look', () => {
    const result = classifySuggestion(matched, [{ ...existing, value: 12 }]);
    expect(result.bucket).toBe('check');
    expect(result.reasons).toHaveLength(1);
  });

  test('a flagged duplicate, another indicator, or an outcome with the same id does not count', () => {
    expect(classifySuggestion(matched, [{ ...existing, value: 12, duplicate: true }]).bucket).toBe('ready');
    expect(classifySuggestion(matched, [{ ...existing, value: 12, output_measurable_id: 6 }]).bucket).toBe('ready');
    expect(
      classifySuggestion(matched, [{ ...existing, value: 12, output_measurable_id: null, outcome_measurable_id: 5 }]).bucket,
    ).toBe('ready');
  });

  test('an approximate figure needs a look', () => {
    expect(classifySuggestion({ ...matched, qualifier: 'approximately' }, [])).toMatchObject({ bucket: 'check' });
  });

  test.each(['Result', 'Finding'] as const)('a %s without a figure needs a look', (kind) => {
    expect(classifySuggestion({ ...matched, kind, value: null }, [])).toMatchObject({ bucket: 'check' });
  });

  test.each(['Milestone', 'Media'] as const)('a %s without a figure is ready', (kind) => {
    expect(classifySuggestion({ ...matched, kind, value: null }, [])).toMatchObject({ bucket: 'ready' });
  });

  test('lists every reason', () => {
    const result = classifySuggestion({ ...matched, qualifier: 'over' }, [{ ...existing, value: 12 }]);
    expect(result.reasons).toHaveLength(2);
  });
});
