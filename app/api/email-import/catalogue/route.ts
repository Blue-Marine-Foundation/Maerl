import { NextResponse } from 'next/server';
import { rejectUnauthorisedImport } from '@/components/email-import/auth';
import { listIndicators, listProjects } from '@/components/email-import/catalogue';
import { supabase } from '@/utils/supabase/service-role';

export async function GET(request: Request) {
  const denied = rejectUnauthorisedImport(request);
  if (denied) return denied;

  const raw = new URL(request.url).searchParams.get('project_id');
  try {
    if (raw === null) {
      return NextResponse.json({ projects: await listProjects(supabase) });
    }
    const projectId = Number(raw);
    if (!Number.isInteger(projectId) || projectId <= 0) {
      return NextResponse.json({ error: 'project_id must be a positive whole number.' }, { status: 400 });
    }
    return NextResponse.json({ indicators: await listIndicators(supabase, projectId) });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to load the catalogue.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
