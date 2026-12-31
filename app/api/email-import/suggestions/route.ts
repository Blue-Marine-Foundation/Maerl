import { NextResponse } from 'next/server';
import { rejectUnauthorisedImport } from '@/components/email-import/auth';
import { listIndicators, listProjects } from '@/components/email-import/catalogue';
import { dedupeKey } from '@/components/email-import/dedupe';
import { parseIncomingPayload } from '@/components/email-import/incoming';
import { supabase } from '@/utils/supabase/service-role';

export async function POST(request: Request) {
  const denied = rejectUnauthorisedImport(request);
  if (denied) return denied;

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ errors: ['The body must be valid JSON.'] }, { status: 400 });
  }
  const parsed = parseIncomingPayload(json);
  if (!parsed.ok) return NextResponse.json({ errors: parsed.errors }, { status: 400 });
  const { source, rows } = parsed.payload;

  try {
    // A row keeps its project and indicator only if they exist and an update can use them.
    const knownProjects = new Set((await listProjects(supabase)).map((p) => p.id));
    const projectIds = Array.from(
      new Set(rows.flatMap((r) => (r.project_id && r.indicator && knownProjects.has(r.project_id) ? [r.project_id] : []))),
    );
    const catalogues = new Map(
      await Promise.all(projectIds.map(async (id) => [id, await listIndicators(supabase, id)] as const)),
    );

    const records = rows.map((row) => {
      const projectId = row.project_id !== null && knownProjects.has(row.project_id) ? row.project_id : null;
      const valid =
        projectId !== null &&
        row.indicator !== null &&
        catalogues.get(projectId)?.some((i) => i.level === row.indicator?.level && i.id === row.indicator?.id);
      return {
        dedupe_key: dedupeKey(row),
        kind: row.kind,
        description: row.description,
        value: row.value,
        qualifier: row.qualifier,
        unit: row.unit,
        period: row.period,
        date: row.date,
        source_sentence: row.source_sentence,
        source_author: source.author,
        source_date: source.date,
        source_subject: source.subject,
        source_link: source.link,
        project_id: projectId,
        output_measurable_id: valid && row.indicator?.level === 'output' ? row.indicator.id : null,
        outcome_measurable_id: valid && row.indicator?.level === 'outcome' ? row.indicator.id : null,
      };
    });

    const { data, error } = await supabase
      .from('update_suggestions')
      .upsert(records, { onConflict: 'dedupe_key', ignoreDuplicates: true })
      .select('id');
    if (error) throw error;

    const stored = data?.length ?? 0;
    return NextResponse.json({ received: rows.length, stored, duplicates: rows.length - stored });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to store the rows.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
