import type { SuggestionKind } from './incoming';

export type ClassifiableSuggestion = {
  kind: SuggestionKind;
  value: number | null;
  qualifier: string | null;
  output_measurable_id: number | null;
  outcome_measurable_id: number | null;
};

export type ExistingUpdate = {
  value: number | null;
  duplicate: boolean;
  output_measurable_id: number | null;
  outcome_measurable_id: number | null;
};

export type Classification =
  | { bucket: 'ready'; reasons: [] }
  | { bucket: 'check'; reasons: string[] }
  | { bucket: 'unmatched'; reasons: string[] };

export type Bucket = Classification['bucket'];

const sameMeasurable = (a: ClassifiableSuggestion, b: ExistingUpdate) =>
  a.output_measurable_id !== null
    ? a.output_measurable_id === b.output_measurable_id
    : a.outcome_measurable_id === b.outcome_measurable_id;

export function classifySuggestion(
  suggestion: ClassifiableSuggestion,
  existingUpdates: ExistingUpdate[],
): Classification {
  if (
    suggestion.output_measurable_id === null &&
    suggestion.outcome_measurable_id === null
  ) {
    return { bucket: 'unmatched', reasons: ['No indicator chosen yet.'] };
  }

  const reasons: string[] = [];
  if (
    suggestion.value !== null &&
    existingUpdates.some(
      (u) => !u.duplicate && u.value === suggestion.value && sameMeasurable(suggestion, u),
    )
  ) {
    reasons.push('An update with the same value already exists for this indicator.');
  }
  if (suggestion.qualifier && suggestion.qualifier.trim().toLowerCase() !== 'exact') {
    reasons.push(`The figure is not exact (${suggestion.qualifier}).`);
  }
  if (
    (suggestion.kind === 'Result' || suggestion.kind === 'Finding') &&
    suggestion.value === null
  ) {
    reasons.push(`This ${suggestion.kind.toLowerCase()} has no figure.`);
  }
  return reasons.length
    ? { bucket: 'check', reasons }
    : { bucket: 'ready', reasons: [] };
}
