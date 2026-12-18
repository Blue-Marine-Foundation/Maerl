import type { Classification } from './classify';
import type { IndicatorRef, SuggestionKind } from './incoming';

export type PendingSuggestion = {
  id: number;
  kind: SuggestionKind;
  description: string;
  value: number | null;
  qualifier: string | null;
  unit: string | null;
  period: string | null;
  date: string;
  source_sentence: string;
  source_author: string | null;
  source_date: string | null;
  source_subject: string | null;
  source_link: string | null;
  project_id: number | null;
  output_measurable_id: number | null;
  outcome_measurable_id: number | null;
  project: { id: number; name: string } | null;
  indicator: { code: string; description: string; unit: string | null } | null;
  classification: Classification;
};

/** What an admin may change on a pending suggestion. */
export type SuggestionPatch = {
  value?: number | null;
  date?: string;
  description?: string;
  project_id?: number | null;
  /** Meaningful only with a project; omitted or null clears the indicator. */
  indicator?: IndicatorRef | null;
};
