BEGIN;

-- Rows queued by the email import. Only the service role inserts; only Super
-- Admins read, edit and accept them.
CREATE TABLE public.update_suggestions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'dismissed')),
  dedupe_key text NOT NULL UNIQUE,
  kind text NOT NULL CHECK (kind IN ('Result', 'Finding', 'Milestone', 'Media')),
  description text NOT NULL,
  value double precision CHECK (value IS NULL OR (value >= 0 AND value < 'Infinity'::double precision)),
  qualifier text,
  unit text,
  period text,
  date date NOT NULL,
  source_sentence text NOT NULL,
  source_author text,
  source_date date,
  source_subject text,
  source_link text,
  project_id bigint REFERENCES public.projects(id),
  output_measurable_id bigint REFERENCES public.output_measurables(id),
  outcome_measurable_id bigint REFERENCES public.outcome_measurables(id),
  reviewed_by uuid,
  reviewed_at timestamptz,
  update_id bigint REFERENCES public.updates(id),
  CONSTRAINT update_suggestions_one_measurable
    CHECK (num_nonnulls(output_measurable_id, outcome_measurable_id) <= 1),
  CONSTRAINT update_suggestions_measurable_needs_project
    CHECK (project_id IS NOT NULL OR num_nonnulls(output_measurable_id, outcome_measurable_id) = 0),
  CONSTRAINT update_suggestions_reviewed_iff_not_pending
    CHECK ((status = 'pending') = (reviewed_at IS NULL)),
  CONSTRAINT update_suggestions_update_iff_accepted
    CHECK ((status = 'accepted') = (update_id IS NOT NULL))
);
CREATE INDEX update_suggestions_pending_idx ON public.update_suggestions(created_at) WHERE status = 'pending';

ALTER TABLE public.update_suggestions ENABLE ROW LEVEL SECURITY;
CREATE POLICY update_suggestions_super_admin_select ON public.update_suggestions
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'Super Admin'));
CREATE POLICY update_suggestions_super_admin_update ON public.update_suggestions
  FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'Super Admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'Super Admin'));
GRANT SELECT, UPDATE ON public.update_suggestions TO authenticated;

-- Accepts pending suggestions as Updates in one transaction. Runs with the
-- caller's rights, so Update RLS and the review trigger still apply. Rows that
-- are no longer pending are skipped, which makes a repeat call a no-op.
-- public stays on search_path because a legacy trigger on public.updates
-- references unqualified table names, as in 20261126141000.
CREATE FUNCTION public.accept_update_suggestions(suggestion_ids bigint[]) RETURNS bigint
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  suggestion public.update_suggestions;
  new_update_id bigint;
  accepted bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'Super Admin') THEN
    RAISE EXCEPTION 'Only Super Admins may accept suggestions' USING ERRCODE = '42501';
  END IF;

  FOR suggestion IN
    SELECT * FROM public.update_suggestions
    WHERE id = ANY(suggestion_ids) AND status = 'pending'
    ORDER BY id FOR UPDATE
  LOOP
    IF num_nonnulls(suggestion.output_measurable_id, suggestion.outcome_measurable_id) = 0 THEN
      RAISE EXCEPTION 'Choose an indicator for every suggestion before accepting' USING ERRCODE = '23514';
    END IF;

    INSERT INTO public.updates (type, description, value, link, source, date, year, posted_by,
                                project_id, output_measurable_id, outcome_measurable_id)
    VALUES (CASE WHEN suggestion.value IS NOT NULL THEN 'Impact' ELSE 'Progress' END,
            suggestion.description, suggestion.value, suggestion.source_link, 'Email',
            suggestion.date, extract(year FROM suggestion.date)::integer, auth.uid(),
            suggestion.project_id, suggestion.output_measurable_id, suggestion.outcome_measurable_id)
    RETURNING id INTO new_update_id;

    -- The review trigger resets approval on insert; an admin review-only edit keeps it.
    IF suggestion.value IS NOT NULL THEN
      UPDATE public.updates
      SET admin_reviewed = true, valid = true, verified = (suggestion.source_link IS NOT NULL)
      WHERE id = new_update_id;
    END IF;

    UPDATE public.update_suggestions
    SET status = 'accepted', update_id = new_update_id, reviewed_by = auth.uid(), reviewed_at = now()
    WHERE id = suggestion.id;
    accepted := accepted + 1;
  END LOOP;
  RETURN accepted;
END $$;
REVOKE ALL ON FUNCTION public.accept_update_suggestions(bigint[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.accept_update_suggestions(bigint[]) TO authenticated;

COMMIT;
