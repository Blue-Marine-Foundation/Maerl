'use server';

import { createClient } from '@/utils/supabase/server';
import { classifySuggestion, type ExistingUpdate } from './classify';
import {
  listIndicators,
  listProjects,
  type CatalogueIndicator,
  type CatalogueProject,
} from './catalogue';
import { isCalendarDate, parseValue } from './incoming';
import type { PendingSuggestion, SuggestionPatch } from './types';

const SELECT = `*,
  projects(id, name),
  output_measurables(code, description, unit),
  outcome_measurables(code, description, impact_indicators(indicator_unit))`;

const one = <T,>(v: T | T[] | null | undefined): T | null =>
  (Array.isArray(v) ? v[0] : v) ?? null;

export async function fetchPendingSuggestions(): Promise<PendingSuggestion[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('update_suggestions')
    .select(SELECT)
    .eq('status', 'pending')
    .order('created_at')
    .order('id');
  if (error) throw error;
  const suggestions = data ?? [];

  const outputIds = suggestions.flatMap((s) => (s.output_measurable_id ? [s.output_measurable_id] : []));
  const outcomeIds = suggestions.flatMap((s) => (s.outcome_measurable_id ? [s.outcome_measurable_id] : []));
  let existing: ExistingUpdate[] = [];
  if (outputIds.length || outcomeIds.length) {
    const { data: updates, error: updatesError } = await supabase
      .from('updates')
      .select('value, duplicate, output_measurable_id, outcome_measurable_id')
      .or(
        [
          outputIds.length ? `output_measurable_id.in.(${outputIds.join(',')})` : null,
          outcomeIds.length ? `outcome_measurable_id.in.(${outcomeIds.join(',')})` : null,
        ]
          .filter(Boolean)
          .join(','),
      );
    if (updatesError) throw updatesError;
    existing = updates ?? [];
  }

  return suggestions.map(({ projects, output_measurables, outcome_measurables, ...s }) => {
    const output = one(output_measurables);
    const outcome = one(outcome_measurables);
    const indicator = output
      ? { code: output.code, description: output.description, unit: output.unit ?? null }
      : outcome
        ? {
            code: outcome.code,
            description: outcome.description,
            unit: one(outcome.impact_indicators)?.indicator_unit ?? null,
          }
        : null;
    return {
      ...s,
      project: one(projects),
      indicator,
      classification: classifySuggestion(s, existing),
    };
  });
}

export async function fetchProjectOptions(): Promise<CatalogueProject[]> {
  return listProjects(await createClient());
}

export async function fetchIndicatorOptions(projectId: number): Promise<CatalogueIndicator[]> {
  return listIndicators(await createClient(), projectId);
}

/** Returns how many suggestions became Updates. */
export async function acceptSuggestions(ids: number[]): Promise<number> {
  if (!ids.length) return 0;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('accept_update_suggestions', {
    suggestion_ids: ids,
  });
  if (error) throw new Error(error.message);
  return Number(data);
}

export async function dismissSuggestions(ids: number[]): Promise<void> {
  if (!ids.length) return;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Unauthorized');
  const { error } = await supabase
    .from('update_suggestions')
    .update({ status: 'dismissed', reviewed_by: user.id, reviewed_at: new Date().toISOString() })
    .in('id', ids)
    .eq('status', 'pending');
  if (error) throw new Error(error.message);
}

export async function updateSuggestion(id: number, patch: SuggestionPatch): Promise<void> {
  const changes: Record<string, unknown> = {};
  if (patch.description !== undefined) {
    if (!patch.description.trim()) throw new Error('Add a description.');
    changes.description = patch.description.trim();
  }
  if (patch.date !== undefined) {
    if (!isCalendarDate(patch.date)) throw new Error('Enter a real date.');
    changes.date = patch.date;
  }
  if (patch.value !== undefined) {
    const value = parseValue(patch.value);
    if (value === undefined) throw new Error('Enter a number of zero or more.');
    changes.value = value;
  }
  if (patch.project_id !== undefined || patch.indicator !== undefined) {
    // The project and indicator change together so they can never disagree.
    if (patch.project_id && patch.indicator) {
      const { level, id: indicatorId } = patch.indicator;
      const allowed = await listIndicators(await createClient(), patch.project_id);
      if (!allowed.some((i) => i.level === level && i.id === indicatorId)) {
        throw new Error('That indicator does not belong to this project.');
      }
    }
    changes.project_id = patch.project_id ?? null;
    changes.output_measurable_id =
      patch.project_id && patch.indicator?.level === 'output' ? patch.indicator.id : null;
    changes.outcome_measurable_id =
      patch.project_id && patch.indicator?.level === 'outcome' ? patch.indicator.id : null;
  }
  if (!Object.keys(changes).length) return;

  const supabase = await createClient();
  const { error } = await supabase
    .from('update_suggestions')
    .update(changes)
    .eq('id', id)
    .eq('status', 'pending');
  if (error) throw new Error(error.message);
}
