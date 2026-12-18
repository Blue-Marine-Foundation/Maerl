'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { ErrorStateCard, LoadingStateCard } from '@/components/base-states/base-states';
import SuggestionCard from './suggestion-card';
import {
  acceptSuggestions,
  dismissSuggestions,
  fetchPendingSuggestions,
  updateSuggestion,
} from './server-actions';
import type { PendingSuggestion } from './types';

const QUERY_KEY = ['email-import', 'pending'];

function Section({
  title,
  hint,
  count,
  defaultOpen,
  actions,
  children,
}: {
  title: string;
  hint: string;
  count: number;
  defaultOpen: boolean;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <details open={defaultOpen} className='rounded-md border'>
      <summary className='flex cursor-pointer flex-wrap items-center justify-between gap-2 px-4 py-3'>
        <span>
          <span className='text-lg font-semibold'>{title}</span>{' '}
          <span className='text-sm text-muted-foreground'>({count})</span>
          <span className='block text-sm text-muted-foreground'>{hint}</span>
        </span>
      </summary>
      <div className='space-y-3 border-t p-4'>
        {actions}
        {count === 0 ? <p className='text-sm text-muted-foreground'>Nothing here.</p> : children}
      </div>
    </details>
  );
}

export default function EmailImportQueue() {
  const queryClient = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: fetchPendingSuggestions,
  });
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const refresh = () => queryClient.invalidateQueries({ queryKey: QUERY_KEY });
  const onError = (e: Error) => toast.error(e.message);

  const approve = useMutation({
    mutationFn: acceptSuggestions,
    onSuccess: (count, ids) => {
      toast.success(`${count} update${count === 1 ? '' : 's'} created.`);
      setSelected((current) => new Set(Array.from(current).filter((id) => !ids.includes(id))));
      refresh();
    },
    onError,
  });
  const dismiss = useMutation({
    mutationFn: (id: number) => dismissSuggestions([id]),
    onSuccess: refresh,
    onError,
  });
  const save = useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: Parameters<typeof updateSuggestion>[1] }) =>
      updateSuggestion(id, patch),
    onSuccess: refresh,
    onError,
  });
  const busy = approve.isPending || dismiss.isPending || save.isPending;

  if (isLoading) return <LoadingStateCard title='Loading suggestions' />;
  if (error) {
    return <ErrorStateCard title='Could not load suggestions' errorMessage={error.message} description='Refreshing the page can help.' />;
  }

  const suggestions = data ?? [];
  if (suggestions.length === 0) {
    return (
      <p className='rounded-md border bg-card p-6 text-sm text-muted-foreground'>
        Nothing is waiting for review. New figures from emails will appear here.
      </p>
    );
  }

  const inBucket = (bucket: PendingSuggestion['classification']['bucket']) =>
    suggestions.filter((s) => s.classification.bucket === bucket);
  const ready = inBucket('ready');
  const check = inBucket('check');
  const unmatched = inBucket('unmatched');
  const selectedReady = ready.filter((s) => selected.has(s.id));
  const allSelected = ready.length > 0 && selectedReady.length === ready.length;

  const card = (s: PendingSuggestion, extra: Partial<React.ComponentProps<typeof SuggestionCard>> = {}) => (
    <SuggestionCard
      key={s.id}
      suggestion={s}
      busy={busy}
      onSave={(patch) => save.mutateAsync({ id: s.id, patch })}
      onDismiss={() => dismiss.mutate(s.id)}
      {...extra}
    />
  );

  return (
    <div className='space-y-4'>
      <Section
        title='Ready'
        hint='Matched to an indicator with nothing unusual. Tick the rows you want to approve.'
        count={ready.length}
        defaultOpen
        actions={
          ready.length > 0 && (
            <div className='flex items-center justify-between'>
              <label className='flex items-center gap-2 text-sm'>
                <Checkbox
                  checked={allSelected}
                  onCheckedChange={(v) => setSelected(v === true ? new Set(ready.map((s) => s.id)) : new Set())}
                />
                Select all
              </label>
              <Button
                disabled={selectedReady.length === 0 || busy}
                onClick={() => approve.mutate(selectedReady.map((s) => s.id))}
              >
                Approve selected
              </Button>
            </div>
          )
        }
      >
        <ul className='space-y-3'>
          {ready.map((s) =>
            card(s, {
              selected: selected.has(s.id),
              onSelectedChange: (on) =>
                setSelected((current) => {
                  const next = new Set(current);
                  if (on) next.add(s.id);
                  else next.delete(s.id);
                  return next;
                }),
            }),
          )}
        </ul>
      </Section>

      <Section
        title='Needs a look'
        hint='Matched, but something may be wrong. Check the reasons before approving.'
        count={check.length}
        defaultOpen
      >
        <ul className='space-y-3'>{check.map((s) => card(s, { onApprove: () => approve.mutate([s.id]) }))}</ul>
      </Section>

      <Section
        title='Unmatched'
        hint='No indicator chosen. Edit a row to pick a project and indicator.'
        count={unmatched.length}
        defaultOpen={false}
      >
        <ul className='space-y-3'>{unmatched.map((s) => card(s))}</ul>
      </Section>
    </div>
  );
}
