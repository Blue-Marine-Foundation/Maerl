import type { SupabaseClient } from '@supabase/supabase-js';
import type { IndicatorRef } from './incoming';

export type CatalogueProject = {
  id: number;
  name: string;
  country: string | null;
  status: string | null;
};

export type CatalogueIndicator = IndicatorRef & {
  code: string;
  description: string;
  impact_indicator: string | null;
  unit: string | null;
};

export async function listProjects(client: SupabaseClient): Promise<CatalogueProject[]> {
  const { data, error } = await client
    .from('projects')
    .select('id, name, project_country, project_status')
    .order('name');
  if (error) throw error;
  return (data ?? []).map((p) => ({
    id: p.id,
    name: p.name,
    country: p.project_country,
    status: p.project_status,
  }));
}

/** Indicators an update can be filed against: live outputs and mapped outcomes. */
export async function listIndicators(
  client: SupabaseClient,
  projectId: number,
): Promise<CatalogueIndicator[]> {
  const [outputs, outcomes] = await Promise.all([
    client
      .from('output_measurables')
      .select('id, code, description, unit, impact_indicators(indicator_code)')
      .eq('project_id', projectId)
      .not('archived', 'is', true)
      .order('code'),
    client
      .from('outcome_measurables')
      .select('id, code, description, impact_indicators!inner(indicator_code, indicator_unit)')
      .eq('project_id', projectId)
      .not('impact_indicator_id', 'is', null)
      .order('code'),
  ]);
  if (outputs.error) throw outputs.error;
  if (outcomes.error) throw outcomes.error;

  // The embedded relation is a single object; supabase-js types it loosely.
  const impact = <T,>(v: unknown) => (Array.isArray(v) ? v[0] : v) as T | null;
  return [
    ...(outputs.data ?? []).map((o) => ({
      level: 'output' as const,
      id: o.id,
      code: o.code,
      description: o.description,
      impact_indicator: impact<{ indicator_code: string }>(o.impact_indicators)?.indicator_code ?? null,
      unit: o.unit ?? null,
    })),
    ...(outcomes.data ?? []).map((o) => {
      const ii = impact<{ indicator_code: string; indicator_unit: string }>(o.impact_indicators);
      return {
        level: 'outcome' as const,
        id: o.id,
        code: o.code,
        description: o.description,
        impact_indicator: ii?.indicator_code ?? null,
        unit: ii?.indicator_unit ?? null,
      };
    }),
  ];
}
