-- Fixture users: ...01 Admin, ...03 Super Admin.
-- Each block runs in one transaction that is rolled back.
BEGIN;
-- Production has a legacy trigger on public.updates that references unqualified
-- "updates" and has no search_path of its own. Accepting must work with it active.
CREATE FUNCTION public.legacy_unqualified_updates_trigger() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE total bigint;
BEGIN
  SELECT count(*) INTO total FROM updates WHERE project_id = NEW.project_id;
  RETURN NEW;
END;
$$;
CREATE TRIGGER legacy_unqualified_updates_after_write
  AFTER INSERT OR UPDATE ON public.updates
  FOR EACH ROW EXECUTE FUNCTION public.legacy_unqualified_updates_trigger();
GRANT EXECUTE ON FUNCTION public.legacy_unqualified_updates_trigger() TO authenticated;

INSERT INTO public.update_suggestions (dedupe_key, kind, description, value, date, source_sentence, source_link, project_id, outcome_measurable_id)
VALUES ('a', 'Result', 'Two MPAs designated', 2, '2026-09-01', 'Two MPAs were designated.', 'https://example.org/note', 1, 1),
       ('b', 'Milestone', 'Consultation opened', NULL, '2026-09-02', 'A consultation opened.', NULL, 1, 1),
       ('c', 'Result', 'Unmatched row', 5, '2026-09-03', 'Five of something.', NULL, NULL, NULL);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', true);
DO $$
DECLARE made public.updates; n bigint;
BEGIN
  n := public.accept_update_suggestions((SELECT array_agg(id) FROM public.update_suggestions WHERE dedupe_key IN ('a', 'b')));
  ASSERT n = 2, 'Both pending rows with a measurable are accepted';

  SELECT u.* INTO made FROM public.updates u JOIN public.update_suggestions s ON s.update_id = u.id WHERE s.dedupe_key = 'a';
  ASSERT made.type = 'Impact' AND made.value = 2, 'A valued row becomes an Impact update';
  ASSERT made.admin_reviewed AND made.valid, 'The Impact update is reviewed and valid';
  ASSERT made.verified, 'A row with a link is verified';
  ASSERT made.source = 'Email' AND made.year = 2026 AND made.posted_by = '00000000-0000-0000-0000-000000000003', 'Source, year and author are set';

  SELECT u.* INTO made FROM public.updates u JOIN public.update_suggestions s ON s.update_id = u.id WHERE s.dedupe_key = 'b';
  ASSERT made.type = 'Progress' AND made.value IS NULL, 'A value-less row becomes a Progress update';

  ASSERT public.accept_update_suggestions((SELECT array_agg(id) FROM public.update_suggestions WHERE dedupe_key IN ('a', 'b'))) = 0, 'A repeat call accepts nothing';
  ASSERT (SELECT count(*) FROM public.updates) = 2, 'A repeat call creates no updates';
END $$;
ROLLBACK;

BEGIN;
INSERT INTO public.update_suggestions (dedupe_key, kind, description, value, date, source_sentence, project_id, outcome_measurable_id)
VALUES ('ok', 'Result', 'Fine row', 1, '2026-09-01', 'One.', 1, 1);
INSERT INTO public.update_suggestions (dedupe_key, kind, description, value, date, source_sentence)
VALUES ('none', 'Result', 'No indicator', 5, '2026-09-03', 'Five.');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', true);
DO $$
BEGIN
  BEGIN
    PERFORM public.accept_update_suggestions((SELECT array_agg(id) FROM public.update_suggestions));
    RAISE EXCEPTION 'expected a check violation';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  ASSERT (SELECT count(*) FROM public.updates) = 0, 'Nothing is created when one row has no indicator';
  ASSERT (SELECT status FROM public.update_suggestions WHERE dedupe_key = 'ok') = 'pending', 'The good row stays pending';
END $$;
ROLLBACK;

BEGIN;
INSERT INTO public.update_suggestions (dedupe_key, kind, description, value, date, source_sentence, project_id, outcome_measurable_id)
VALUES ('x', 'Result', 'Fine row', 1, '2026-09-01', 'One.', 1, 1);
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
DO $$
BEGIN
  ASSERT (SELECT count(*) FROM public.update_suggestions) = 0, 'An Admin cannot read suggestions';
  BEGIN
    PERFORM public.accept_update_suggestions((SELECT array_agg(id) FROM public.update_suggestions));
    RAISE EXCEPTION 'expected insufficient privilege';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
ROLLBACK;
