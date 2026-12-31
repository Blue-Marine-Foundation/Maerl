import { createHash } from 'node:crypto';

type DedupeInput = {
  source_sentence: string;
  value: number | null;
  project_id: number | null;
};

/** Same sentence, value and project always map to the same key. */
export function dedupeKey(row: DedupeInput): string {
  const sentence = row.source_sentence.toLowerCase().replace(/\s+/g, ' ').trim();
  return createHash('sha256')
    .update(JSON.stringify([sentence, row.value, row.project_id]))
    .digest('hex');
}
