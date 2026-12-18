'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { fetchIndicatorOptions, fetchProjectOptions } from './server-actions';
import { isCalendarDate, parseValue, type IndicatorRef } from './incoming';
import type { PendingSuggestion, SuggestionPatch } from './types';

const selectClass =
  'h-10 w-full rounded-md border border-input bg-background px-3 text-sm';
const refKey = (r: IndicatorRef) => `${r.level}:${r.id}`;

export default function SuggestionEditor({
  suggestion,
  onSave,
  onCancel,
  saving,
}: {
  suggestion: PendingSuggestion;
  onSave: (patch: SuggestionPatch) => void;
  onCancel: () => void;
  saving: boolean;
}) {
  const [description, setDescription] = useState(suggestion.description);
  const [value, setValue] = useState(suggestion.value?.toString() ?? '');
  const [date, setDate] = useState(suggestion.date);
  const [projectId, setProjectId] = useState(suggestion.project_id);
  const [indicator, setIndicator] = useState<IndicatorRef | null>(
    suggestion.output_measurable_id
      ? { level: 'output', id: suggestion.output_measurable_id }
      : suggestion.outcome_measurable_id
        ? { level: 'outcome', id: suggestion.outcome_measurable_id }
        : null,
  );
  const [error, setError] = useState<string | null>(null);

  const projects = useQuery({
    queryKey: ['email-import', 'projects'],
    queryFn: fetchProjectOptions,
    staleTime: 5 * 60_000,
  });
  const indicators = useQuery({
    queryKey: ['email-import', 'indicators', projectId],
    queryFn: () => fetchIndicatorOptions(projectId!),
    enabled: projectId !== null,
    staleTime: 5 * 60_000,
  });

  function save() {
    const parsedValue = value.trim() === '' ? null : parseValue(value);
    if (!description.trim()) return setError('Add a description.');
    if (parsedValue === undefined) return setError('Enter a number of zero or more, or leave the value empty.');
    if (!isCalendarDate(date)) return setError('Enter a real date.');
    setError(null);
    onSave({
      description,
      value: parsedValue,
      date,
      project_id: projectId,
      indicator: projectId === null ? null : indicator,
    });
  }

  const id = `suggestion-${suggestion.id}`;
  return (
    <div className='grid gap-3 rounded-md border bg-muted/30 p-3 sm:grid-cols-2'>
      <div className='space-y-1 sm:col-span-2'>
        <Label htmlFor={`${id}-description`}>Description</Label>
        <Input id={`${id}-description`} value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>
      <div className='space-y-1'>
        <Label htmlFor={`${id}-value`}>Value</Label>
        <Input id={`${id}-value`} inputMode='decimal' value={value} onChange={(e) => setValue(e.target.value)} />
      </div>
      <div className='space-y-1'>
        <Label htmlFor={`${id}-date`}>Date</Label>
        <Input id={`${id}-date`} type='date' value={date} onChange={(e) => setDate(e.target.value)} />
      </div>
      <div className='space-y-1'>
        <Label htmlFor={`${id}-project`}>Project</Label>
        <select
          id={`${id}-project`}
          className={selectClass}
          value={projectId ?? ''}
          onChange={(e) => {
            setProjectId(e.target.value ? Number(e.target.value) : null);
            setIndicator(null);
          }}
        >
          <option value=''>No project</option>
          {projects.data?.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>
      <div className='space-y-1'>
        <Label htmlFor={`${id}-indicator`}>Indicator</Label>
        <select
          id={`${id}-indicator`}
          className={selectClass}
          disabled={projectId === null}
          value={indicator ? refKey(indicator) : ''}
          onChange={(e) => {
            const [level, rawId] = e.target.value.split(':');
            setIndicator(e.target.value ? { level: level as IndicatorRef['level'], id: Number(rawId) } : null);
          }}
        >
          <option value=''>No indicator</option>
          {indicators.data?.map((i) => (
            <option key={refKey(i)} value={refKey(i)}>
              {i.code} {i.description}
            </option>
          ))}
        </select>
      </div>
      {error && (
        <p role='alert' className='text-sm text-destructive sm:col-span-2'>
          {error}
        </p>
      )}
      <div className='flex gap-2 sm:col-span-2'>
        <Button size='sm' onClick={save} disabled={saving}>
          Save changes
        </Button>
        <Button size='sm' variant='ghost' onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
