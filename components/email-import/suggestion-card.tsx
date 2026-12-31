'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import SuggestionEditor from './suggestion-editor';
import type { PendingSuggestion, SuggestionPatch } from './types';

export default function SuggestionCard({
  suggestion,
  selected,
  onSelectedChange,
  onSave,
  onDismiss,
  onApprove,
  busy,
}: {
  suggestion: PendingSuggestion;
  /** Omit to hide the tick box. */
  selected?: boolean;
  onSelectedChange?: (selected: boolean) => void;
  onSave: (patch: SuggestionPatch) => Promise<void>;
  onDismiss: () => void;
  /** Present on rows that need a look; approves just this row. */
  onApprove?: () => void;
  busy: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const s = suggestion;
  const attribution = [s.source_author, s.source_date, s.source_subject].filter(Boolean).join(' · ');

  return (
    <li className='space-y-2 rounded-md border bg-card p-4'>
      <div className='flex items-start gap-3'>
        {onSelectedChange && (
          <Checkbox
            aria-label={`Select ${s.description}`}
            checked={selected}
            onCheckedChange={(v) => onSelectedChange(v === true)}
            className='mt-1'
          />
        )}
        <div className='min-w-0 flex-1 space-y-1'>
          <p className='text-sm text-muted-foreground'>
            {s.project?.name ?? 'No project'}
            {s.indicator && ` · ${s.indicator.code} ${s.indicator.description}`}
          </p>
          <p className='font-medium'>{s.description}</p>
          <p className='text-sm'>
            {s.value !== null ? (
              <span className='font-semibold tabular-nums'>
                {s.value.toLocaleString('en-GB')} {s.unit ?? s.indicator?.unit ?? ''}
              </span>
            ) : (
              <span className='text-muted-foreground'>No figure</span>
            )}
            {' · '}
            {s.date}
          </p>
          <blockquote className='border-l-2 pl-3 text-sm italic text-muted-foreground'>
            {s.source_sentence}
          </blockquote>
          <p className='text-xs text-muted-foreground'>
            {attribution}
            {s.source_link && (
              <>
                {attribution && ' · '}
                <a href={s.source_link} target='_blank' rel='noopener noreferrer' className='underline'>
                  Evidence link
                </a>
              </>
            )}
          </p>
          {s.classification.bucket !== 'ready' && s.classification.reasons.length > 0 && (
            <ul className='list-disc pl-5 text-sm text-amber-700 dark:text-amber-400'>
              {s.classification.reasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          )}
        </div>
        <div className='flex shrink-0 gap-2'>
          {onApprove && (
            <Button size='sm' onClick={onApprove} disabled={busy}>
              Approve
            </Button>
          )}
          <Button size='sm' variant='outline' onClick={() => setEditing((e) => !e)}>
            Edit
          </Button>
          <Button size='sm' variant='ghost' onClick={onDismiss} disabled={busy}>
            Dismiss
          </Button>
        </div>
      </div>
      {editing && (
        <SuggestionEditor
          suggestion={s}
          saving={busy}
          onCancel={() => setEditing(false)}
          onSave={async (patch) => {
            await onSave(patch);
            setEditing(false);
          }}
        />
      )}
    </li>
  );
}
